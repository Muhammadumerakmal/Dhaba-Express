"""Create PostgreSQL logical backups and restore them into an isolated empty database."""

import hashlib
import json
import logging
import os
import re
import subprocess
from datetime import datetime, timedelta, timezone
from pathlib import Path
from shutil import which
from tempfile import TemporaryDirectory
from uuid import UUID, uuid4

import psycopg
from psycopg import sql

from dhaba.backend import models as models  # Register ORM tables for scheduled CLI runs.
from dhaba.backend.core.config import settings
from dhaba.backend.core.database import Base
from dhaba.backend.core.db_url import database_url, require_direct

logger = logging.getLogger(__name__)
_RESTORE_LOCK = 218723
_LIBPQ_OPTIONS = {
    "sslmode": "PGSSLMODE", "sslrootcert": "PGSSLROOTCERT",
    "sslcert": "PGSSLCERT", "sslkey": "PGSSLKEY", "channel_binding": "PGCHANNELBINDING",
    "connect_timeout": "PGCONNECT_TIMEOUT",
}


class BackupError(RuntimeError):
    """An operational backup failure with a message safe to return to admins."""


def _directory() -> Path:
    if os.environ.get("VERCEL") == "1" or os.environ.get("VERCEL_ENV"):
        raise BackupError("The Vercel backup worker and durable storage are not configured.")
    if not settings.BACKUP_DIRECTORY:
        raise BackupError("Backup storage is not configured.")
    directory = Path(settings.BACKUP_DIRECTORY)
    if not directory.is_absolute() or not directory.is_dir() or directory.is_symlink():
        raise BackupError("Configure an existing private backup directory.")
    if os.name != "nt" and directory.stat().st_mode & 0o077:
        raise BackupError("Backup storage must be accessible only to its owner.")
    return directory.resolve()


def _connection_info(raw_url: str, *, direct: bool = True):
    try:
        url = database_url(raw_url)
        if direct:
            require_direct(url)
    except ValueError as exc:
        raise BackupError(str(exc)) from None
    if url.drivername != "postgresql+psycopg" or not url.host or not url.database or not url.username:
        raise BackupError("Configure an explicit PostgreSQL host, database and account.")
    if set(url.query) - _LIBPQ_OPTIONS.keys():
        raise BackupError("Backup connection parameters include unsupported options.")
    if any(os.environ.get(name) for name in ("PGHOSTADDR", "PGSERVICE", "PGOPTIONS")):
        raise BackupError("Use explicit backup connection settings without libpq routing or session overrides.")
    connection_defaults = {key: os.environ[name] for key, name in _LIBPQ_OPTIONS.items() if os.environ.get(name)}
    options = {
        "host": url.host, "port": url.port or 5432, "dbname": url.database,
        "user": url.username, "connect_timeout": 10, **connection_defaults, **url.query,
    }
    if url.password is not None:
        options["password"] = url.password
    return options


def _run(tool: str, args: list[str], options: dict | None = None) -> None:
    binary = which(tool)
    if not binary:
        raise BackupError(f"{tool} is unavailable on the backup host.")
    # Ignore inherited libpq options so a caller cannot redirect the target using PGHOSTADDR,
    # PGSERVICE, PGOPTIONS or PGPASSFILE. Explicitly configured connection settings win.
    env = {name: value for name, value in os.environ.items() if not name.upper().startswith("PG")}
    if options:
        names = {"host": "PGHOST", "port": "PGPORT", "dbname": "PGDATABASE",
                 "user": "PGUSER", "password": "PGPASSWORD",
                 **_LIBPQ_OPTIONS}
        env.update({names[key]: str(value) for key, value in options.items()})
    try:
        result = subprocess.run([binary, *args], env=env, check=False,
                                stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, timeout=settings.BACKUP_TIMEOUT_SECONDS)
    except subprocess.TimeoutExpired as exc:
        raise BackupError(f"{tool} timed out.") from exc
    except OSError as exc:
        raise BackupError(f"{tool} could not be started.") from exc
    if result.returncode:
        raise BackupError(f"{tool} failed with exit status {result.returncode}.")


def _digest(path: Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def _counts(conn, tables=None) -> dict[str, int]:
    return {
        name: conn.execute(sql.SQL("SELECT count(*) FROM {}.{}").format(
            sql.Identifier("public"), sql.Identifier(name),
        )).fetchone()[0]
        for name in sorted(Base.metadata.tables if tables is None else tables)
    }


def create_backup() -> dict:
    directory = _directory()
    source = settings.BACKUP_DATABASE_URL
    options = _connection_info(source.get_secret_value() if source else settings.DATABASE_URL)
    backup_id = uuid4()
    with TemporaryDirectory(prefix=".dump-", dir=directory) as temp:
        archive = Path(temp) / "archive.dump"
        with psycopg.connect(**options) as conn:
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
            snapshot = conn.execute("SELECT pg_export_snapshot()").fetchone()[0]
            _run("pg_dump", ["--format=custom", "--no-password", "--snapshot", snapshot,
                             "--file", str(archive)], options)
            counts = _counts(conn)
        _run("pg_restore", ["--list", str(archive)])
        manifest = {
            "id": str(backup_id), "created_at": datetime.now(timezone.utc).isoformat(),
            "size_bytes": archive.stat().st_size, "sha256": _digest(archive),
            "database": options["dbname"], "record_counts": counts,
        }
        metadata = Path(temp) / "manifest.json"
        metadata.write_text(json.dumps(manifest), encoding="utf-8")
        archive.replace(directory / f"{backup_id}.dump")
        metadata.replace(directory / f"{backup_id}.json")
    return manifest


def _read_manifest(directory: Path, backup_id: UUID) -> dict:
    path = directory / f"{backup_id}.json"
    if path.is_symlink() or not path.is_file():
        raise BackupError("Backup record was not found.")
    try:
        metadata = json.loads(path.read_text(encoding="utf-8"))
        created_at = datetime.fromisoformat(metadata["created_at"])
        counts = metadata["record_counts"]
        if (metadata["id"] != str(backup_id) or created_at.utcoffset() is None
                or type(metadata["size_bytes"]) is not int or metadata["size_bytes"] <= 0
                or not isinstance(metadata["database"], str) or not metadata["database"]
                or not re.fullmatch(r"[0-9a-f]{64}", metadata["sha256"])
                or not isinstance(counts, dict) or not counts
                or any(type(count) is not int or count < 0 for count in counts.values())):
            raise ValueError("Invalid backup metadata")
        metadata["created_at"] = created_at.astimezone(timezone.utc).isoformat()
        return metadata
    except (OSError, ValueError, KeyError, TypeError, OverflowError) as exc:
        raise BackupError("Backup metadata is invalid.") from exc


def _archive_path(directory: Path, backup_id: UUID, size_bytes: int) -> Path:
    archive = directory / f"{backup_id}.dump"
    if archive.is_symlink() or not archive.is_file() or archive.stat().st_size != size_bytes:
        raise BackupError("Backup archive integrity check failed.")
    return archive


def list_backups() -> list[dict]:
    directory = _directory()
    backups = []
    for file in directory.glob("*.json"):
        try:
            backup_id = UUID(file.stem)
            info = _read_manifest(directory, backup_id)
            _archive_path(directory, backup_id, info["size_bytes"])
            backups.append({key: info[key] for key in ("id", "created_at", "size_bytes")})
        except (ValueError, BackupError, OSError):
            logger.warning("Incomplete or invalid backup entry was skipped")
    return sorted(backups, key=lambda backup: backup["created_at"], reverse=True)


def prune_expired_backups(verified_backup_id: UUID) -> int:
    """Apply the backup host's retention policy after verifying a newly written archive."""
    if settings.BACKUP_RETENTION_DAYS is None:
        return 0
    directory = _directory()
    newest = _read_manifest(directory, verified_backup_id)
    archive = _archive_path(directory, verified_backup_id, newest["size_bytes"])
    if _digest(archive) != newest["sha256"]:
        raise BackupError("New backup archive integrity check failed. Retention was not applied.")
    _run("pg_restore", ["--list", str(archive)])
    cutoff = datetime.fromisoformat(newest["created_at"]) - timedelta(days=settings.BACKUP_RETENTION_DAYS)
    removed = 0
    for entry in directory.glob("*.json"):
        try:
            backup_id = UUID(entry.stem)
            if entry.name != f"{backup_id}.json":
                continue
            metadata = _read_manifest(directory, backup_id)
        except (ValueError, BackupError):
            continue
        if metadata["database"] != newest["database"] or datetime.fromisoformat(metadata["created_at"]) >= cutoff:
            continue
        expired = directory / f"{backup_id}.dump"
        if expired.is_symlink():
            continue
        expired.unlink(missing_ok=True)
        entry.unlink(missing_ok=True)
        removed += 1
    return removed


def restore_backup(backup_id: UUID, confirmation: str) -> dict:
    directory = _directory()
    target = settings.BACKUP_RESTORE_DATABASE_URL
    if target is None:
        raise BackupError("Isolated restore target is not configured.")
    options = _connection_info(target.get_secret_value())
    source = _connection_info(settings.DATABASE_URL, direct=False)
    metadata = _read_manifest(directory, backup_id)
    name = options["dbname"]
    if (not re.fullmatch(r"[a-z][a-z0-9_]{0,62}", name) or not name.endswith("_restore_test")
            or name in {source["dbname"], metadata["database"]}):
        raise BackupError("Restore requires a different database ending in _restore_test.")
    if confirmation != name:
        raise BackupError("Restore confirmation must match the configured destination database name.")
    archive = _archive_path(directory, backup_id, metadata["size_bytes"])
    if _digest(archive) != metadata["sha256"]:
        raise BackupError("Backup archive integrity check failed.")
    _run("pg_restore", ["--list", str(archive)])
    with psycopg.connect(**options, autocommit=True) as conn:
        if not conn.execute("SELECT pg_try_advisory_lock(%s)", (_RESTORE_LOCK,)).fetchone()[0]:
            raise BackupError("Another restore is already running.")
        # Reject existing user schemas and application objects before allowing the archive to run.
        has_data = conn.execute("""
            SELECT EXISTS (
                SELECT 1 FROM pg_namespace
                WHERE nspname NOT IN ('public', 'information_schema') AND nspname !~ '^pg_'
                UNION ALL
                SELECT 1 FROM pg_class WHERE relnamespace = 'public'::regnamespace
                UNION ALL
                SELECT 1 FROM pg_proc WHERE pronamespace = 'public'::regnamespace
                UNION ALL
                SELECT 1 FROM pg_type WHERE typnamespace = 'public'::regnamespace
                UNION ALL
                SELECT 1 FROM pg_extension WHERE extname <> 'plpgsql'
            )
        """).fetchone()[0]
        if has_data:
            raise BackupError("Restore destination is not empty.")
        _run("pg_restore", ["--no-password", "--exit-on-error", "--single-transaction",
                            "--no-owner", "--no-privileges", "--dbname", name, str(archive)], options)
        # Older archives contain the table set recorded at backup time.
        counts = _counts(conn, metadata["record_counts"])
    if counts != metadata["record_counts"]:
        raise BackupError("Restored record counts could not be verified.")
    return {"id": str(backup_id), "database": name, "record_counts": counts}
