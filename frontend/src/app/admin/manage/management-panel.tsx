"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState, type FormEvent } from "react";
import { api, type OperationalTask } from "@/lib/api";
import { formatDateTime, statusLabel, titleCase } from "@/lib/format";
import { TASK_LABELS, UUID_PATTERN, type ManagementSection } from "@/lib/workspaces";
import { EmptyState, LoadingBlock, StatusBadge } from "@/components/ui";
import { AuditPanel } from "./audit-panel";
import { InventoryPanel, MenuPanel } from "./catalog";
import { BackupPanel, BroadcastPanel, CustomersPanel, DeliveryPanel, ReportsPanel, ReviewPanel, StaffPanel } from "./operations";
import { Feedback, Field, formValues, usePanel } from "./panel";

const panels = {
  menu: MenuPanel,
  availability: () => <MenuPanel mode="availability" />,
  customizations: () => <MenuPanel mode="customizations" />,
  inventory: () => <InventoryPanel mode="inventory" />,
  recipes: () => <InventoryPanel mode="recipes" />,
  staff: StaffPanel,
  customers: CustomersPanel,
  assignments: () => <Suspense fallback={<LoadingBlock label="Loading assignments…" />}><AssignmentsPanel /></Suspense>,
  reviews: ReviewPanel,
  reports: ReportsPanel,
  settings: SettingsPanel,
  delivery: DeliveryPanel,
  notifications: BroadcastPanel,
  audit: AuditPanel,
  backups: BackupPanel,
};

export function ManagementPanel({ section }: { section: ManagementSection }) {
  const Panel = panels[section];
  return <Panel />;
}

const loadTax = () => api.getTaxConfig();
const loadFeatures = () => api.publicFeatures();

function SettingsPanel() {
  const panel = usePanel(loadTax);
  const features = usePanel(loadFeatures);
  return <div className="grid gap-4 lg:grid-cols-2">
    <section className="panel">
      <h2 className="panel-title">Checkout tax</h2>
      <p className="panel-sub">The tax rate applies to the dish subtotal for new quotes and orders.</p>
      <Feedback {...panel} loading={!panel.data} />
      {panel.data && <form key={panel.data.tax_percentage} className="grid gap-3" onSubmit={(event) => {
        const values = formValues(event);
        void panel.run(() => api.updateTaxConfig(Number(values.get("tax"))), "Tax rate saved.");
      }}>
        <Field label="Tax rate (%)"><input type="number" name="tax" min={0} max={100} step="0.01" required defaultValue={panel.data.tax_percentage} /></Field>
        <button className="btn btn-primary btn-sm justify-self-start" disabled={panel.busy}>Save tax rate</button>
      </form>}
    </section>
    <section className="panel">
      <h2 className="panel-title">Service configuration</h2>
      <Feedback {...features} loading={!features.data} />
      {features.data && <dl className="grid gap-3">
        <div className="flex items-center justify-between gap-2"><dt>Pickup</dt><dd><StatusBadge tone="green">Available</StatusBadge></dd></div>
        <div className="flex items-center justify-between gap-2"><dt>Delivery</dt><dd><StatusBadge tone={features.data.delivery_enabled ? "green" : "neutral"}>
          {features.data.delivery_enabled ? "Enabled" : "Disabled"}
        </StatusBadge></dd></div>
        <div className="flex items-center justify-between gap-2"><dt>Weather estimates</dt><dd><StatusBadge tone={features.data.weather_estimates_enabled ? "green" : "neutral"}>
          {features.data.weather_estimates_enabled ? "Enabled" : "Disabled"}
        </StatusBadge></dd></div>
      </dl>}
      <p className="field-hint mt-4"><Link className="link" href="/admin/manage/delivery">Manage delivery zones</Link></p>
    </section>
  </div>;
}

function AssignmentsPanel() {
  const initialOrder = useSearchParams().get("order") ?? "";
  const [offset, setOffset] = useState(0);
  const load = useCallback(async () => {
    const [staff, ready, dispatched, tasks] = await Promise.all([
      api.staff(), api.getAdminOrders({ status: "ready" }), api.getAdminOrders({ status: "out_for_delivery" }), api.adminTasks(offset),
    ]);
    return { staff, orders: [...ready, ...dispatched], tasks };
  }, [offset]);
  const panel = usePanel(load);
  const activeStaff = panel.data?.staff.filter((user) => user.role === "staff" && user.is_active) ?? [];

  function assign(event: FormEvent<HTMLFormElement>) {
    const form = event.currentTarget;
    const values = formValues(event);
    void panel.run(() => api.assignTask(String(values.get("order")).trim(), String(values.get("assignee"))), "Assignment saved.")
      .then((saved) => { if (saved) form.reset(); });
  }

  return <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
    <Feedback {...panel} loading={!panel.data} />
    {panel.data && <>
      <section className="panel">
        <h2 className="panel-title">Assign order work</h2>
        <p className="panel-sub">Assign or reassign an unfinished task for a ready or dispatched order. Administrators record final order status in Orders.</p>
        {!activeStaff.length && <p><Link className="link" href="/admin/manage/staff">Create or activate a service staff account</Link> to assign work.</p>}
        {!panel.data.orders.length && <p className="field-hint">No orders are ready or out for delivery.</p>}
        <form className="grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" onSubmit={assign}>
          <Field label="Full order reference">
            <input key={initialOrder} name="order" list="working-orders" placeholder="Paste an order ID or choose an order" required
              defaultValue={initialOrder} pattern={UUID_PATTERN} />
            <datalist id="working-orders">{panel.data.orders.map((order) => (
              <option key={order.id} value={order.id}>{statusLabel(order.status)} · {titleCase(order.pickup_delivery)}</option>
            ))}</datalist>
          </Field>
          <Field label="Assign to"><select name="assignee" defaultValue="" required>
            <option value="">Choose service staff</option>
            {activeStaff.map((user) => <option key={user.id} value={user.id}>{user.username}</option>)}
          </select></Field>
          <button className="btn btn-primary btn-sm" disabled={panel.busy || !activeStaff.length}>Assign task</button>
        </form>
      </section>
      <section className="panel">
        <h2 className="panel-title">Assignments</h2>
        {!panel.data.tasks.length ? <EmptyState title="No assignments on this page" /> : (
          <div className="operations-table-wrap" tabIndex={0} role="region" aria-label="Staff assignments">
            <table className="operations-table">
              <thead><tr><th scope="col">Order</th><th scope="col">Task</th><th scope="col">Assignee</th><th scope="col">Status</th><th scope="col">Updated</th></tr></thead>
              <tbody>{panel.data.tasks.map((task) => <tr key={task.id}>
                <td title={task.order.id}>#{task.order.id.slice(0, 8)}</td><td>{TASK_LABELS[task.kind]}</td>
                <td>{panel.data?.staff.find((user) => user.id === task.assignee_id)?.username ?? task.assignee_id}</td>
                <td><StatusBadge tone={task.status === "completed" ? "green" : task.actionable ? "blue" : "neutral"}>{taskStatusLabel(task)}</StatusBadge></td>
                <td>{formatDateTime(task.updated_at)}</td>
              </tr>)}</tbody>
            </table>
          </div>
        )}
        <div className="operations-pagination" role="group" aria-label="Assignment pages">
          <button className="btn btn-secondary btn-sm" disabled={!offset || panel.busy} onClick={() => setOffset(offset - 50)}>Previous</button>
          <button className="btn btn-secondary btn-sm" disabled={panel.data.tasks.length < 50 || panel.busy} onClick={() => setOffset(offset + 50)}>Next</button>
        </div>
      </section>
    </>}
  </div>;
}

function taskStatusLabel(task: OperationalTask) {
  return task.actionable || task.status === "completed" ? titleCase(task.status) : "Order moved on";
}
