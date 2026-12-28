"""Scheduled backup and isolated restore entrypoint for recovery operators."""

import argparse
import logging
import sys
from datetime import datetime, timezone
from time import sleep
from uuid import UUID

import psycopg

from dhaba.backend.services.backup import (
    BackupError, create_backup, list_backups, prune_expired_backups, restore_backup,
)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    subcommands = parser.add_subparsers(dest="operation")
    subcommands.add_parser("create", help="Create a PostgreSQL backup (default)")
    subcommands.add_parser("schedule", help="Keep a daily archive on a persistent backup host")
    restore = subcommands.add_parser("restore", help="Restore to the configured empty *_restore_test database")
    restore.add_argument("backup_id", type=UUID)
    restore.add_argument("--confirm-database", required=True)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    if args.operation == "schedule":
        return schedule()
    operation = "restore" if args.operation == "restore" else "backup"
    try:
        result = restore_backup(args.backup_id, args.confirm_database) if operation == "restore" else create_backup()
    except BackupError as exc:
        logging.error("PostgreSQL %s failed. %s", operation, exc)
        return 1
    except (OSError, psycopg.Error) as exc:
        logging.error("PostgreSQL %s failed with %s", operation, type(exc).__name__)
        return 1
    if operation == "restore":
        logging.info("PostgreSQL restore verified record counts. Backup ID %s, database %s", result["id"], result["database"])
    else:
        logging.info("PostgreSQL backup completed. Backup ID %s, bytes %s", result["id"], result["size_bytes"])
        try:
            removed = prune_expired_backups(UUID(result["id"]))
        except (BackupError, OSError):
            logging.error("PostgreSQL backup retention failed. Backup ID %s", result["id"])
            return 1
        if removed:
            logging.info("PostgreSQL backup retention removed %s expired archives.", removed)
    return 0


def schedule() -> int:
    """Run a single scheduler replica on a host with persistent private archives."""
    while True:
        try:
            today = datetime.now(timezone.utc).date()
            saved = next((item for item in list_backups() if datetime.fromisoformat(item["created_at"]).date() == today), None)
            if saved is None:
                saved = create_backup()
                logging.info("Daily PostgreSQL archive created. Backup ID %s", saved["id"])
            removed = prune_expired_backups(UUID(saved["id"]))
            if removed:
                logging.info("Expired PostgreSQL archives removed: %s", removed)
        except (BackupError, psycopg.Error, OSError) as exc:
            logging.error("Daily PostgreSQL backup failed: %s", type(exc).__name__)
        # Recheck after downtime or failure. Persisted manifests supply the last successful day.
        sleep(900)


if __name__ == "__main__":
    sys.exit(main())
