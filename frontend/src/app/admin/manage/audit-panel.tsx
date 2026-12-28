import { useCallback, useRef, useState, type FormEvent } from "react";
import { AppIcon, EmptyState, LoadingBlock } from "@/components/ui";
import { api, type AuditEntry } from "@/lib/api";
import { formatDate, roleLabel, statusLabel, titleCase } from "@/lib/format";
import { Feedback, usePanel } from "./panel";
import styles from "./audit-panel.module.css";

const PAGE_SIZE = 15;
const INITIAL_FILTERS = { query: "", target: "", offset: 0 };
const RECORD_TYPES: Record<string, string> = {
  orders: "Orders",
  payments: "Payments",
  users: "Accounts",
  operational_tasks: "Staff assignments",
  categories: "Menu categories",
  foods: "Menu items and recipes",
  customizations: "Customizations",
  ingredients: "Ingredients",
  delivery_zones: "Delivery zones",
  reviews: "Reviews",
  support_tickets: "Support tickets",
  notifications: "Notifications",
  tax_configuration: "Tax settings",
  backups: "Backups",
};
const clock = new Intl.DateTimeFormat(undefined, { timeStyle: "short" });

export function AuditPanel() {
  const [query, setQuery] = useState("");
  const [target, setTarget] = useState("");
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const results = useRef<HTMLDivElement>(null);
  const load = useCallback(() => api.auditEntries({ ...filters, limit: PAGE_SIZE + 1 }), [filters]);
  const panel = usePanel(load);
  const entries = panel.data?.slice(0, PAGE_SIZE) ?? [];
  const hasNext = (panel.data?.length ?? 0) > PAGE_SIZE;
  const filtered = Boolean(filters.query || filters.target);
  const days = new Map<string, AuditEntry[]>();
  for (const entry of entries) {
    const day = formatDate(entry.created_at);
    const group = days.get(day);
    if (group) group.push(entry);
    else days.set(day, [entry]);
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    panel.reset();
    setFilters({ query: query.trim(), target, offset: 0 });
  }

  function clear() {
    setQuery("");
    setTarget("");
    if (filtered || filters.offset) {
      panel.reset();
      setFilters(INITIAL_FILTERS);
    }
  }

  function goTo(offset: number) {
    panel.reset();
    setFilters({ ...filters, offset });
    results.current?.scrollIntoView({ block: "start" });
    results.current?.focus({ preventScroll: true });
  }

  return (
    <section className={styles.audit} aria-label="Audit activity">
      <form className={`panel ${styles.filters}`} role="search" aria-label="Filter audit history" onSubmit={search}>
        <label className={`label ${styles.search}`}>
          Search activity
          <span className={`search-box ${styles.searchBox}`}>
            <AppIcon name="search" className="search-icon" />
            <input type="search" placeholder="Action, username, or ID" maxLength={100}
              value={query} onChange={(event) => setQuery(event.target.value)} />
          </span>
        </label>
        <label className="label">
          Record type
          <select value={target} onChange={(event) => setTarget(event.target.value)}>
            <option value="">All records</option>
            {Object.entries(RECORD_TYPES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className={styles.actions}>
          <button className="btn btn-primary" type="submit">Apply filters</button>
          {(query || target || filtered) && <button className="btn btn-secondary" type="button" onClick={clear}>Clear filters</button>}
        </div>
      </form>

      <div ref={results} tabIndex={-1} className={styles.results}>
        <Feedback {...panel} />
        {!panel.error && !panel.data && <LoadingBlock label="Loading audit activity…" />}
        {panel.data && (entries.length ? <>
          <div className={styles.resultBar}>
            <p role="status">Showing {filters.offset + 1}–{filters.offset + entries.length}{filtered ? " matching events" : " events"}</p>
            <span><AppIcon name="clock" /> Newest first</span>
          </div>
          {[...days].map(([day, events]) => (
            <section key={day} className={styles.day} aria-label={day}>
              <h2><AppIcon name="calendar" /> {day}</h2>
              <ul className={styles.feed}>
                {events.map((event) => <AuditEvent key={event.id} entry={event} />)}
              </ul>
            </section>
          ))}
        </> : <div className="panel">
          <EmptyState icon="receipt" title={filtered ? "No matching events" : "No audit events on this page"}>
            {filtered && <p>Try a different search or record type.</p>}
          </EmptyState>
        </div>)}

        {(filters.offset > 0 || hasNext) && <nav aria-label="Audit history pages" className={styles.pager}>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!filters.offset || (!panel.data && !panel.error)}
            onClick={() => goTo(filters.offset - PAGE_SIZE)}>Previous</button>
          <span>Page {filters.offset / PAGE_SIZE + 1}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={!hasNext}
            onClick={() => goTo(filters.offset + PAGE_SIZE)}>Next</button>
        </nav>}
      </div>
    </section>
  );
}

function AuditEvent({ entry }: { entry: AuditEntry }) {
  const { action, actor_username, created_at, details, target_id, target_table, user_id } = entry;
  const order = target_table === "orders";
  const payment = target_table === "payments";
  const security = action.startsWith("credentials_") || target_table === "backups";
  const record = RECORD_TYPES[target_table] ?? titleCase(target_table);
  const time = new Date(created_at);
  const change = action === "order_status_updated" && typeof details?.before === "string" && typeof details.status === "string"
    ? { from: statusLabel(details.before), to: statusLabel(details.status) }
    : null;

  return (
    <li className={styles.event}>
      <details>
        <summary className={styles.summary}>
          <span className={styles.eventName}>
            <span className={styles.eventIcon} data-tone={security ? "security" : payment ? "payment" : undefined}>
              <AppIcon name={security ? "lock" : payment ? "cash" : target_table === "users" ? "profile" : "receipt"} />
            </span>
            <span>
              <strong>{titleCase(action)}</strong>
              {change && <span className={styles.transition}>
                {change.from} <span aria-hidden="true">→</span><span className="sr-only"> to </span> <b>{change.to}</b>
              </span>}
            </span>
          </span>
          <span className={styles.actor}>
            <span className={styles.label}>Actor</span>
            {actor_username || <code>#{user_id.slice(0, 8)}</code>}
          </span>
          <span className={styles.record}>
            <span className={styles.label}>{order ? "Order" : record}</span>
            <code>#{target_id.slice(0, 8)}</code>
          </span>
          <span className={styles.when}>
            <time dateTime={created_at}>{Number.isNaN(time.valueOf()) ? created_at : clock.format(time)}</time>
            <span className={styles.chevron} aria-hidden="true" />
            <span className="sr-only">Event details</span>
          </span>
        </summary>
        <div className={styles.detail}>
          <dl className={styles.references}>
            <Reference label="Actor ID" value={user_id} />
            <Reference label="Record ID" value={target_id} />
          </dl>
          {details && Object.keys(details).length > 0 && <dl className={styles.fields}>
            {Object.entries(details).map(([key, value]) => <div key={key}>
              <dt>{titleCase(key)}</dt>
              <dd>{formatDetail(action, key, value)}</dd>
            </div>)}
          </dl>}
        </div>
      </details>
    </li>
  );
}

function Reference({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setStatus("Copied");
    } catch {
      setStatus("Select the ID to copy it");
    }
  }
  return <div>
    <dt>{label}</dt>
    <dd>
      <code>{value}</code>
      <button type="button" className="btn btn-secondary btn-sm" aria-label={`Copy ${label.toLowerCase()}`}
        onClick={() => void copy()}>{status === "Copied" ? "Copied" : "Copy"}</button>
    </dd>
    <span className={status === "Copied" ? "sr-only" : styles.copyStatus} role="status">{status}</span>
  </div>;
}

function formatDetail(action: string, key: string, value: unknown) {
  if (value === null) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "number") return value;
  if (typeof value === "string") {
    if (action === "order_status_updated" && (key === "before" || key === "status")) return statusLabel(value);
    if (key === "role" || key === "excluded_role") return roleLabel(value);
    if (key === "reason" && /^[a-z]+(?:_[a-z]+)+$/.test(value)) return titleCase(value);
    return value;
  }
  return <pre className="code-block">{JSON.stringify(value, null, 2)}</pre>;
}
