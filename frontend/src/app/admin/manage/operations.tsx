"use client";

import { useConfirm } from "@/components/confirm-dialog";
import { CalendarField } from "@/components/calendar-field";

import { useEffect, useState, type FormEvent } from "react";
import { api, messageOf, type Food, type SalesReport, type Zone } from "@/lib/api";
import { formatDateTime, paymentMethodLabel, reviewStatusTone, roleLabel, statusLabel, titleCase } from "@/lib/format";
import { money } from "@/lib/shop";
import { Notice, Stars, StatusBadge } from "@/components/ui";
import { boxClass, buttonClass, Feedback, Field, formValues, inputClass, usePagedPanel, usePanel } from "./panel";

const loadStaff = () => api.staff();
const loadCustomers = (offset: number) => api.customers(offset);
const loadZones = () => api.getDeliveryZones();
const loadReviews = (offset: number) => api.moderation(offset);
const loadBackups = () => api.backups();

export function StaffPanel() {
  const confirm = useConfirm();
  const panel = usePanel(loadStaff);
  const { data, run, busy } = panel;

  function add(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const values = formValues(event);
    void run(() => api.createStaff({
      username: String(values.get("username")).trim(), email: String(values.get("email")).trim(),
      password: String(values.get("password")), role: String(values.get("role")),
    }), "Staff account created.").then((ok) => { if (ok) form.reset(); });
  }

  return (
    <section className={boxClass} aria-labelledby="staff-heading">
      <h2 id="staff-heading" className="panel-title">
        Operational accounts {data && <span className="badge" data-tone="neutral">{data.length}</span>}
      </h2>
      <p className="panel-sub">
        Kitchen accounts cook orders. Service staff handle assigned counter and dispatch tasks. Cash access is granted per account.
      </p>
      <Feedback {...panel} loading={!data} />
      <div className="subpanel mb-4">
        <p className="menu-option-label">Create a staff account</p>
        <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4" onSubmit={add}>
          <Field label="Username"><input className={inputClass} name="username" required minLength={3} maxLength={50} /></Field>
          <Field label="Email"><input className={inputClass} name="email" type="email" required maxLength={100} /></Field>
          <Field label="Initial password"><input className={inputClass} name="password" type="password" autoComplete="new-password" required minLength={8} maxLength={128} /></Field>
          <Field label="Role">
            <select name="role" defaultValue="staff"><option value="staff">Service staff</option><option value="kitchen_staff">Kitchen staff</option></select>
          </Field>
          <button className={buttonClass} disabled={busy}>Create account</button>
        </form>
      </div>
      {data?.length === 0 && <p className="muted-sm m-0">No staff accounts yet.</p>}
      {data?.map((staff) => (
        <div key={staff.id} className="row-card">
          <div>
            <p className="row-title">
              {staff.username}
              {!staff.is_active && <StatusBadge tone="neutral">Inactive</StatusBadge>}
            </p>
            <p className="row-meta">{staff.email} · {roleLabel(staff.role)}</p>
          </div>
          {staff.is_active && (
            <div className="row-actions">
              <label className="check-row">
                <input
                  type="checkbox"
                  checked={staff.can_verify_cash}
                  disabled={busy}
                  onChange={(event) => {
                    const allowed = event.target.checked;
                    void run(
                      () => api.cashPermission(staff.id, allowed),
                      allowed ? "Cash verification allowed." : "Cash verification removed.",
                    );
                  }}
                />
                Can verify cash
              </label>
              <label className="check-row">
                <input type="checkbox" checked={Boolean(staff.can_manage_menu)} disabled={busy}
                  onChange={(event) => void run(() => api.catalogPermission(staff.id, event.target.checked))} />
                Can manage the menu
              </label>
              <button
                className="btn btn-danger btn-sm"
                disabled={busy}
                type="button"
                onClick={async () => {
                  if (await confirm({ title: `Deactivate ${staff.username}?`, description: "They will lose access to their workspace.", confirmLabel: "Deactivate", destructive: true })) {
                    void run(() => api.deactivateStaff(staff.id), "Staff account deactivated.");
                  }
                }}
              >
                Deactivate
              </button>
            </div>
          )}
          {!staff.is_active && (
            <button className="btn btn-secondary btn-sm" disabled={busy} type="button"
              onClick={() => void run(() => api.staffStatus(staff.id, true), "Staff account reactivated.")}>
              Reactivate
            </button>
          )}
        </div>
      ))}
    </section>
  );
}

export function CustomersPanel() {
  const confirm = useConfirm();
  const panel = usePagedPanel(loadCustomers, 100);
  return (
    <section className={boxClass} aria-labelledby="customers-heading">
      <h2 id="customers-heading" className="panel-title">
        Customer accounts {panel.data && <span className="badge" data-tone="neutral">{panel.data.length}</span>}
      </h2>
      <p className="panel-sub">Deactivating an account blocks new sign-ins while keeping its order history and reviews intact.</p>
      <Feedback {...panel} loading={!panel.data} />
      {panel.data?.length === 0 && <p className="muted-sm m-0">No customer accounts on this page.</p>}
      {panel.data?.map((user) => (
        <div key={user.id} className="row-card">
          <div>
            <p className="row-title">
              {user.username}
              <StatusBadge tone={user.is_active ? "green" : "neutral"}>{user.is_active ? "Active" : "Inactive"}</StatusBadge>
            </p>
            <p className="row-meta">{user.email}</p>
          </div>
          <div className="row-actions">
            <button
              type="button"
              className={`btn btn-sm ${user.is_active ? "btn-danger" : "btn-secondary"}`}
              disabled={panel.busy}
              onClick={async () => {
                const action = user.is_active ? "Deactivate" : "Reactivate";
                if (await confirm({ title: `${action} ${user.username}?`, confirmLabel: action, destructive: user.is_active })) {
                  void panel.run(() => api.customerStatus(user.id, !user.is_active));
                }
              }}
            >
              {user.is_active ? "Deactivate" : "Reactivate"}
            </button>
          </div>
        </div>
      ))}
      {panel.pager}
    </section>
  );
}

export function DeliveryPanel() {
  const panel = usePanel(loadZones);
  const { data, busy, run } = panel;

  function save(event: FormEvent<HTMLFormElement>, id?: string) {
    const form = event.currentTarget;
    const values = formValues(event);
    void run(() => api.saveZone({
      name: String(values.get("name")).trim(), max_distance_km: Number(values.get("distance")),
      rate_per_km: Math.round(Number(values.get("rate")) * 100), min_fee_cents: Math.round(Number(values.get("minimum")) * 100),
      is_active: values.has("active"),
    }, id)).then((ok) => { if (ok && !id) form.reset(); });
  }

  return (
    <section className={boxClass} aria-labelledby="delivery-heading">
      <h2 id="delivery-heading" className="panel-title">
        Delivery zones {data && <span className="badge" data-tone="neutral">{data.length}</span>}
      </h2>
      <p className="panel-sub">
        Each zone sets a maximum distance, a per-kilometre rate, and a minimum fee. Pickup stays available even with no zones.
      </p>
      <Feedback {...panel} loading={!data} />
      <div className="subpanel mb-4">
        <p className="menu-option-label">Add a delivery zone</p>
        <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={save}>
          <ZoneFields />
          <button className={buttonClass} disabled={busy}>Add zone</button>
        </form>
      </div>
      {data?.length === 0 && <p className="muted-sm m-0">No delivery zones yet — pickup-only for now.</p>}
      {data?.map((zone) => (
        <details className="admin-item" key={zone.id}>
          <summary>
            <span>{zone.name}</span>
            <span className="text-sm font-semibold text-muted">up to {zone.max_distance_km} km</span>
            {!zone.is_active && <StatusBadge tone="neutral">Inactive</StatusBadge>}
          </summary>
          <form key={JSON.stringify(zone)} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => save(event, zone.id)}>
            <ZoneFields zone={zone} />
            <button className={buttonClass} disabled={busy}>Save zone</button>
          </form>
        </details>
      ))}
    </section>
  );
}

function ZoneFields({ zone }: { zone?: Zone }) {
  return (
    <>
      <Field label="Zone name"><input className={inputClass} name="name" required maxLength={50} defaultValue={zone?.name} /></Field>
      <Field label="Maximum distance (km)"><input className={inputClass} name="distance" type="number" min="0.01" step="0.01" required defaultValue={zone?.max_distance_km} /></Field>
      <Field label="Rate per km (PKR)"><input className={inputClass} name="rate" type="number" min="0.01" step="0.01" required defaultValue={zone ? zone.rate_per_km / 100 : undefined} /></Field>
      <Field label="Minimum fee (PKR)"><input className={inputClass} name="minimum" type="number" min="0" step="0.01" required defaultValue={zone ? zone.min_fee_cents / 100 : 0} /></Field>
      <label className="check-row"><input type="checkbox" name="active" defaultChecked={zone?.is_active ?? true} />Active</label>
    </>
  );
}

export function ReviewPanel() {
  const confirm = useConfirm();
  const panel = usePagedPanel(loadReviews, 100);
  return (
    <section className={boxClass} aria-labelledby="reviews-heading">
      <h2 id="reviews-heading" className="panel-title">
        Review moderation {panel.data && <span className="badge" data-tone="neutral">{panel.data.length}</span>}
      </h2>
      <p className="panel-sub">
        Hiding a review removes it from the public reviews page but keeps it here. Removing keeps an audit record for good.
      </p>
      <Feedback {...panel} loading={!panel.data} />
      {panel.data?.length === 0 && <p className="muted-sm m-0">No reviews on this page.</p>}
      {panel.data?.map((review) => (
        <div key={review.id} className="row-card items-start">
          <div className="min-w-0 flex-1">
            <p className="row-title">
              <Stars rating={review.rating} />
              <span>Order #{review.order_id.slice(0, 8)}</span>
              <StatusBadge tone={reviewStatusTone(review.status)}>
                {review.status === "visible" ? "Published" : review.status === "hidden" ? "Hidden" : "Removed"}
              </StatusBadge>
            </p>
            <p className="row-meta mt-1 whitespace-pre-wrap break-words text-sm text-ink-soft">
              {review.comment || "No written comment — stars only."}
            </p>
          </div>
          {review.status !== "removed" && (
            <div className="row-actions">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={panel.busy}
                onClick={() => void panel.run(
                  () => api.moderateReview(review.id, review.status === "visible" ? "hidden" : "visible"),
                  review.status === "visible" ? "Review hidden from the public page." : "Review published again.",
                )}
              >
                {review.status === "visible" ? "Hide review" : "Show review"}
              </button>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                disabled={panel.busy}
                onClick={async () => {
                  if (await confirm({ title: "Remove this review?", description: "The review will be hidden from customers. Its audit record will be kept.", confirmLabel: "Remove review", destructive: true })) {
                    void panel.run(() => api.moderateReview(review.id, "removed"), "Review removed.");
                  }
                }}
              >
                Remove review
              </button>
            </div>
          )}
        </div>
      ))}
      {panel.pager}
    </section>
  );
}

export function ReportsPanel() {
  const [report, setReport] = useState<SalesReport | null>(null);
  const [foods, setFoods] = useState<Food[]>([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [menuError, setMenuError] = useState("");
  const [menuRetry, setMenuRetry] = useState(0);

  useEffect(() => {
    let active = true;
    api.adminFoods().then((menu) => { if (active) { setFoods(menu); setMenuError(""); } })
      .catch(() => { if (active) setMenuError("Dish names could not be loaded; best sellers may show shortened references."); });
    return () => { active = false; };
  }, [menuRetry]);

  const foodNames = new Map(foods.map((food) => [food.id, food.name]));

  async function run(format: "json" | "pdf" | "excel") {
    setBusy(true);
    setError("");
    try {
      if (format === "json") setReport(await api.generateReport(dateFrom, dateTo));
      else {
        const file = await api.downloadReport(format, dateFrom, dateTo);
        const href = URL.createObjectURL(file);
        const link = document.createElement("a");
        link.href = href;
        link.download = format === "pdf" ? "sales-report.pdf" : "sales-report.xlsx";
        link.click();
        setTimeout(() => URL.revokeObjectURL(href), 1000);
      }
    } catch (err: unknown) {
      setError(messageOf(err, "Report could not be generated."));
    } finally {
      setBusy(false);
    }
  }

  const average = report && report.total_orders > 0
    ? Math.round(report.total_revenue_cents / report.total_orders)
    : 0;

  return (
    <section className={boxClass} aria-labelledby="reports-heading">
      <h2 id="reports-heading" className="panel-title">Sales reports</h2>
      <p className="panel-sub">Leave the dates blank for the full history, or pick a range to focus the report. PDF and Excel downloads use the same range.</p>
      <form
        className="grid items-end gap-3 sm:grid-cols-[repeat(2,minmax(0,1fr))_auto] lg:max-w-[42rem]"
        onSubmit={(event) => { event.preventDefault(); void run("json"); }}
      >
        <CalendarField label="From" value={dateFrom} max={dateTo || undefined} onChange={setDateFrom} disabled={busy} />
        <CalendarField label="Through" value={dateTo} min={dateFrom || undefined} onChange={setDateTo} disabled={busy} />
        <button className={buttonClass} disabled={busy}>{busy ? "Working…" : "View report"}</button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy} className="btn btn-secondary btn-sm" onClick={() => void run("pdf")}>Download PDF</button>
        <button type="button" disabled={busy} className="btn btn-secondary btn-sm" onClick={() => void run("excel")}>Download Excel</button>
      </div>
      <div className="mt-4"><Feedback error={error} feedback="" loading={busy} /></div>
      {menuError && <div className="mt-3 grid justify-items-start gap-2">
        <Notice tone="amber">{menuError}</Notice>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMenuRetry((key) => key + 1)}>Reload dish names</button>
      </div>}

      {report && !busy && (
        <div className="mt-4 grid gap-4">
          <dl className="stat-grid m-0">
            <div className="stat-card">
              <dt className="stat-label">Completed orders</dt>
              <dd className="stat-value m-0">{report.total_orders.toLocaleString()}</dd>
            </div>
            <div className="stat-card">
              <dt className="stat-label">Revenue</dt>
              <dd className="stat-value m-0">{money(report.total_revenue_cents)}</dd>
            </div>
            <div className="stat-card">
              <dt className="stat-label">Average order</dt>
              <dd className="stat-value m-0">{money(average)}</dd>
            </div>
          </dl>

          {report.sales_trend.length === 0 && (
            <Notice tone="amber">No completed orders in this date range.</Notice>
          )}

          <div className="report-grid">
            <ReportGroup
              title="Sales by day"
              empty="No completed orders in this date range."
              rows={report.sales_trend.map((row) => [row.date, `${row.orders} ${row.orders === 1 ? "order" : "orders"} · ${money(row.revenue_cents)}`])}
            />
            <ReportGroup title="Sales by week" rows={(report.weekly_sales ?? []).map((row) => [row.date, `${row.orders} · ${money(row.revenue_cents)}`])} />
            <ReportGroup title="Sales by month" rows={(report.monthly_sales ?? []).map((row) => [row.date.slice(0, 7), `${row.orders} · ${money(row.revenue_cents)}`])} />
            <ReportGroup title="Order status breakdown" rows={Object.entries(report.orders_by_status ?? {}).map(([status, count]) => [statusLabel(status), String(count)])} />
            <ReportGroup title="Staff activity" rows={(report.staff_activity ?? []).map((row) => [row.username, `${titleCase(row.action)} · ${row.count}`])} />
            <ReportGroup
              title="Best sellers"
              empty="No dishes sold in this range."
              rows={report.best_selling_items.map((row) => [foodNames.get(row.food_id) ?? `Dish ${row.food_id.slice(0, 8)}`, `${row.count} sold`])}
            />
            <ReportGroup
              title="Inventory"
              empty="No ingredients configured."
              rows={report.inventory_status.map((row) => [
                row.name,
                `${row.current_stock} ${row.unit}${row.is_low_stock ? " · Low stock" : " · In stock"}`,
              ])}
            />
            <ReportGroup
              title="Ingredient consumption"
              empty="No ingredients deducted in this range."
              rows={report.ingredient_consumption.map((row) => [
                report.inventory_status.find((item) => item.id === row.ingredient_id)?.name ?? `Ingredient ${row.ingredient_id.slice(0, 8)}`,
                String(row.quantity),
              ])}
            />
            <ReportGroup
              title="Payments"
              empty="No payments recorded in this range."
              rows={report.payment_reports.map((row) => [
                paymentMethodLabel(row.method),
                `${titleCase(row.status)} · ${row.count} · ${money(row.total_cents)}`,
              ])}
            />
          </div>
        </div>
      )}
    </section>
  );
}

function ReportGroup({ title, rows, empty }: { title: string; rows: string[][]; empty?: string }) {
  return (
    <div className="report-group">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="field-hint">{empty ?? "No records."}</p>
      ) : (
        <ul className="report-list">
          {rows.map((row, index) => (
            <li key={index}>
              <span className="min-w-0 break-words font-semibold">{row[0]}</span>
              {row.length > 1 && <span className="text-muted">{row.slice(1).join(" · ")}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function BroadcastPanel() {
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");

  async function send(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const data = formValues(event);
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      const enteredIds = String(data.get("recipients")).split(/[\s,]+/).filter(Boolean);
      if (enteredIds.length === 0 && !await confirm({ title: "Send to all active customers?", confirmLabel: "Send notification" })) return;
      const result = await api.sendNotification(String(data.get("title")), String(data.get("message")), enteredIds.length ? enteredIds : undefined);
      setFeedback(`Notification sent to ${result.recipient_count} ${result.recipient_count === 1 ? "customer" : "customers"}.`);
      form.reset();
    } catch (err: unknown) {
      setError(messageOf(err, "Notification could not be sent."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={boxClass} aria-labelledby="broadcast-heading">
      <h2 id="broadcast-heading" className="panel-title">Send an in-app notification</h2>
      <p className="panel-sub">Messages appear in customers&apos; inbox and never include a specific order link. Leave the customer IDs blank to notify every active customer.</p>
      <div className="mb-4"><Feedback error={error} feedback={feedback} /></div>
      <form onSubmit={send} className="grid gap-4">
        <Field label="Title"><input className={inputClass} name="title" required maxLength={120} placeholder="e.g. Fresh karahi this weekend" /></Field>
        <Field label="Message"><textarea className={inputClass} name="message" required maxLength={2000} rows={4} placeholder="Write a short, friendly message." /></Field>
        <Field label="Customer IDs (optional — leave blank for all active customers)">
          <input className={inputClass} name="recipients" placeholder="Paste IDs separated by spaces, commas or new lines" />
        </Field>
        <div className="flex flex-wrap items-center gap-3">
          <button className={buttonClass} disabled={busy}>{busy ? "Sending…" : "Send notification"}</button>
          <span className="field-hint">You will be asked to confirm before a broadcast goes to everyone.</span>
        </div>
      </form>
    </section>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function BackupPanel() {
  const confirm = useConfirm();
  const panel = usePanel(loadBackups);
  const [restored, setRestored] = useState("");
  return (
    <section className={boxClass} aria-labelledby="backups-heading">
      <h2 id="backups-heading" className="panel-title">Database backups</h2>
      <p className="panel-sub">
        A backup is a snapshot of the live database. A restore is verified by copying it into the empty restore database you name below — the live data is never overwritten here.
      </p>
      <div className="mb-4"><Feedback {...panel} loading={!panel.data} /></div>
      {restored && <div className="mb-4"><Notice>Restore verified — record counts checked in <strong>{restored}</strong>.</Notice></div>}
      <button
        type="button"
        className={buttonClass}
        disabled={panel.busy || !panel.data}
        onClick={async () => {
          if (await confirm({ title: "Create a database backup?", description: "This saves a snapshot to the configured private backup storage.", confirmLabel: "Create backup" })) {
            void panel.run(() => api.createBackup(), "Backup created.");
          }
        }}
      >
        {panel.busy ? "Working…" : "Create backup"}
      </button>
      {panel.data?.length === 0 && <p className="muted-sm m-0 mt-3">No backups recorded yet — create the first one above.</p>}
      {panel.data?.map((backup) => (
        <form
          key={backup.id}
          className="subpanel mt-3 grid gap-3"
          onSubmit={async (event) => {
            event.preventDefault();
            const values = formValues(event);
            const name = String(values.get("destination")).trim();
            if (!await confirm({ title: "Restore this backup?", description: `Restore the backup from ${formatDateTime(backup.created_at)} into the empty database “${name}”.`, confirmLabel: "Restore backup", destructive: true })) return;
            void panel.run(async () => {
              const result = await api.restoreBackup(backup.id, name);
              setRestored(result.database);
            }, "Restore complete.");
          }}
        >
          <p className="row-title">
            <span>Backup · {formatDateTime(backup.created_at)}</span>
            <span className="badge" data-tone="neutral">{formatBytes(backup.size_bytes)}</span>
          </p>
          <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
            <Field label="Confirm the configured empty restore database name">
              <input
                className={inputClass}
                name="destination"
                required
                maxLength={63}
                pattern="[a-zA-Z0-9_]+_restore_test"
                placeholder="e.g. dhaba_restore_test"
                autoComplete="off"
                spellCheck={false}
              />
            </Field>
            <button className={buttonClass} disabled={panel.busy}>{panel.busy ? "Restoring…" : "Restore to test database"}</button>
          </div>
          <p className="field-hint">The name must end in <code>_restore_test</code> and point to an empty database.</p>
        </form>
      ))}
    </section>
  );
}
