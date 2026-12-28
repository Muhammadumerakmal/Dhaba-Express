"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, messageOf, type Order } from "@/lib/api";
import {
  FINAL_ORDER_STATUSES, formatDateTime, orderStatusTone, paymentLabel, paymentTone,
  portionLabel, statusLabel,
} from "@/lib/format";
import { money } from "@/lib/shop";
import { Alert, AppIcon, EmptyState, PageHeader, Skeleton, StatusBadge } from "@/components/ui";
import { useConfirm } from "@/components/confirm-dialog";

type Filter = "all" | "active" | "completed" | "cancelled";

const FILTER_LABELS: Record<Filter, string> = {
  all: "All orders",
  active: "Active",
  completed: "Completed",
  cancelled: "Cancelled / rejected",
};

export default function AdminOrdersPage() {
  const confirm = useConfirm();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [status, setStatus] = useState("");
  const [pageSize, setPageSize] = useState(25);
  const [offset, setOffset] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    api.getAdminOrders({ status: status || undefined, stage: filter === "all" ? undefined : filter, skip: offset, limit: pageSize }).then((data) => {
      if (active) { setOrders(data); setError(""); }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load orders."));
    });
    return () => { active = false; };
  }, [filter, status, offset, pageSize, reloadKey]);

  async function update(order: Order, action: string) {
    const shortId = order.id.slice(0, 8);
    const destructive = action === "cancelled" || action === "rejected";
    const label = action === "cash" ? "Confirm cash received"
      : action === "cancelled" ? "Cancel order"
      : action === "rejected" ? "Reject order" : `Mark ${statusLabel(action).toLowerCase()}`;
    const description = action === "cash" ? <>Confirm that <strong>{money(order.total_cents)}</strong> in cash was received for order #{shortId}.</>
      : action === "cancelled" ? `Reserved ingredients for order #${shortId} will be released where possible.`
      : `Order #${shortId} will be marked ${statusLabel(action).toLowerCase()}.`;
    if (!await confirm({ title: `${label}?`, description, confirmLabel: label, destructive, cancelLabel: destructive ? "Keep order" : undefined })) return;
    setBusyId(`${order.id}:${action}`);
    setError("");
    try {
      if (action === "cash") {
        const payment = await api.getPayment(order.id);
        await api.verifyPayment(payment.id, order.total_cents);
      } else {
        await api.updateOrderStatus(order.id, action);
      }
      reload();
    } catch (err: unknown) {
      setError(messageOf(err, "Could not update the order."));
    } finally {
      setBusyId("");
    }
  }

  function reload() {
    setError("");
    setReloadKey((key) => key + 1);
  }

  function changeView(nextFilter: Filter, nextOffset: number, nextStatus = status, nextSize = pageSize) {
    if (nextFilter === filter && nextOffset === offset && nextStatus === status && nextSize === pageSize) return;
    setOrders(null);
    setError("");
    setFilter(nextFilter);
    setOffset(nextOffset);
    setStatus(nextStatus);
    setPageSize(nextSize);
  }
  const visible = orders ?? [];

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="Administration"
        title="Manage orders"
        subtitle="Move ready orders to pickup or delivery, confirm cash, and handle cancellations or rejections."
        back={{ href: "/admin", label: "Admin dashboard" }}
        actions={
          <>
            <Link className="btn btn-secondary btn-sm" href="/admin/cash"><AppIcon name="cash" />Cash desk</Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>↻ Refresh</button>
          </>
        }
      />

      <div className="chip-row mb-4" role="group" aria-label="Filter orders by stage">
        {(Object.keys(FILTER_LABELS) as Filter[]).map((key) => (
          <button
            key={key}
            type="button"
            className="chip"
            aria-pressed={filter === key && !status}
            onClick={() => changeView(key, 0, "")}
            disabled={!!busyId}
          >
            {FILTER_LABELS[key]}
          </button>
        ))}
      </div>
      <div className="order-filter-row">
        <label className="label">Status
          <select value={status} disabled={!!busyId} onChange={(event) => changeView("all", 0, event.target.value)}>
            <option value="">All statuses</option>
            {["waiting", "preparing", "cooked", "ready", "out_for_delivery", ...FINAL_ORDER_STATUSES].map((value) =>
              <option value={value} key={value}>{statusLabel(value)}</option>)}
          </select>
        </label>
        <label className="label">Orders per page
          <select value={pageSize} disabled={!!busyId} onChange={(event) => changeView(filter, 0, status, Number(event.target.value))}>
            {[10, 25, 50].map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
      </div>

      {error && (
        <div className="mb-4 grid justify-items-start gap-2">
          <Alert>{error}</Alert>
          <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>Try again</button>
        </div>
      )}

      {!orders && !error && (
        <>
          <p role="status" className="loading-row mb-4"><span className="spinner" aria-hidden="true" />Loading orders…</p>
          <div className="grid gap-4" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <div className="panel order-card" key={index}>
                <Skeleton className="h-5 w-52" />
                <Skeleton className="h-3 w-72" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-9 w-44" />
              </div>
            ))}
          </div>
        </>
      )}

      {orders && visible.length === 0 && (
        <EmptyState icon="receipt" title="No orders in this view">
          <p>
            {filter === "all" && !status && offset === 0 ? "New customer orders will appear here." : "Try another status or page."}
          </p>
          {(filter !== "all" || status) && (
            <button type="button" className="btn btn-secondary" onClick={() => changeView("all", 0, "")}>Show all orders</button>
          )}
        </EmptyState>
      )}

      {visible.length > 0 && (
        <ul className="grid gap-4">
          {visible.map((order) => {
            const canCancel = !FINAL_ORDER_STATUSES.includes(order.status);
            const fulfillment = order.status === "ready"
              ? (order.pickup_delivery === "delivery" ? "out_for_delivery" : "picked_up")
              : order.status === "out_for_delivery" ? "delivered" : null;
            const next = ({ waiting: "preparing", preparing: "cooked", cooked: "ready" } as Record<string, string>)[order.status] ?? fulfillment;
            const canConfirmCash = Boolean(order.payment_status)
              && order.payment_method !== "sandbox"
              && order.payment_status !== "paid"
              && !["cancelled", "rejected"].includes(order.status);
            const busy = busyId.startsWith(`${order.id}:`);
            return (
              <li key={order.id} className="panel order-card">
                <div className="order-head">
                  <div>
                    <p className="order-id">Order #{order.id.slice(0, 8)}</p>
                    <div className="order-meta">
                      <StatusBadge tone={orderStatusTone(order.status)}>{statusLabel(order.status)}</StatusBadge>
                      <span title={order.id}>{formatDateTime(order.created_at)}</span>
                      <span>{order.pickup_delivery === "delivery" ? "Delivery" : "Pickup"}</span>
                      {order.payment_status && (
                        <StatusBadge tone={paymentTone(order.payment_status)}>{paymentLabel(order.payment_status)}</StatusBadge>
                      )}
                    </div>
                  </div>
                  <p className="m-0 text-lg font-extrabold tracking-tight">{money(order.total_cents)}</p>
                </div>

                <ul className="order-items">
                  {order.items.map((item) => (
                    <li key={item.id} className="order-item-row">
                      <span>
                        <span className="font-bold">{item.quantity} ×</span>{" "}
                        <span className="order-item-name">{item.food_name}</span>{" "}
                        <span className="mini-tag">{portionLabel(item.portion_size)} portion</span>
                        {item.customization_names?.length ? (
                          <span className="order-item-opts mt-1 block">{item.customization_names.join(" · ")}</span>
                        ) : null}
                      </span>
                      <span className="font-semibold">{money(item.subtotal_cents)}</span>
                    </li>
                  ))}
                </ul>

                {order.delivery_address && (
                  <p className="m-0 rounded-xl bg-[var(--paper-deep)] px-3 py-2 text-sm text-ink-soft">
                    <strong>Deliver to</strong> {order.delivery_address}
                  </p>
                )}
                {order.special_instructions && <p className="m-0 wrap-anywhere text-sm"><strong>Kitchen instructions</strong> {order.special_instructions}</p>}

                <div className="order-meta">
                  <span>Subtotal {money(order.subtotal_cents)}</span>
                  <span>Tax {money(order.tax_cents)}</span>
                  {order.delivery_fee_cents > 0 && <span>Delivery {money(order.delivery_fee_cents)}</span>}
                  <span className="break-all text-xs opacity-70">Ref {order.id}</span>
                </div>

                <div className="order-actions">
                  {canConfirmCash && (
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={busyId !== ""}
                      onClick={() => void update(order, "cash")}
                    >
                      {busyId === `${order.id}:cash` ? "Confirming…" : "Confirm cash received"}
                    </button>
                  )}
                  {next && (
                    <button
                      type="button"
                      className="btn btn-amber btn-sm"
                      disabled={busyId !== ""}
                      onClick={() => void update(order, next)}
                    >
                      {busyId === `${order.id}:${next}` ? "Updating…" : `Mark ${statusLabel(next).toLowerCase()}`}
                    </button>
                  )}
                  {canCancel && (
                    <>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyId !== ""}
                        onClick={() => void update(order, "cancelled")}
                      >
                        {busyId === `${order.id}:cancelled` ? "Cancelling…" : "Cancel"}
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={busyId !== ""}
                        onClick={() => void update(order, "rejected")}
                      >
                        {busyId === `${order.id}:rejected` ? "Rejecting…" : "Reject"}
                      </button>
                    </>
                  )}
                  {!canCancel && !busy && (
                    <span className="field-hint">No further actions — this order is finalized.</span>
                  )}
                  {order.payment_status === "verified" && (
                    <Link className="link-quiet text-sm" href={`/admin/cash?order=${order.id}`}>Reconcile in cash desk</Link>
                  )}
                  {fulfillment && <Link className="link-quiet text-sm" href={`/admin/manage/assignments?order=${order.id}`}>Assign staff</Link>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {(offset > 0 || visible.length === pageSize) && <div className="operations-pagination">
        <button className="btn btn-secondary btn-sm" type="button" disabled={!offset || !!busyId} onClick={() => changeView(filter, offset - pageSize)}>Previous</button>
        <button className="btn btn-secondary btn-sm" type="button" disabled={visible.length < pageSize || !!busyId} onClick={() => changeView(filter, offset + pageSize)}>Next</button>
      </div>}
    </main>
  );
}
