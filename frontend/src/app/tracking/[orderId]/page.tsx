"use client";

import { useConfirm } from "@/components/confirm-dialog";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  api, API_BASE_URL, isTemporaryApiFailure, messageOf, type Order, type OrderEvent, type TrackingStatus,
} from "@/lib/api";
import {
  formatDateTime, paymentLabel, portionLabel, statusLabel, timeAgo,
} from "@/lib/format";
import { money } from "@/lib/shop";
import { Alert, AppIcon, LoadingBlock, Notice, PageHeader } from "@/components/ui";
import { ElapsedTime, EstimateTimer } from "@/components/operational-timer";
import { CopyButton } from "@/components/copy-button";

const FINAL_STATUSES = ["delivered", "picked_up", "cancelled", "rejected"];

export default function OrderTrackingPage() {
  return (
    <Suspense fallback={
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="Order tracking" title="Track your order" />
        <LoadingBlock label="Loading order…" />
      </main>
    }>
      <OrderTracking />
    </Suspense>
  );
}

function OrderTracking() {
  const confirm = useConfirm();
  const { orderId } = useParams<{ orderId: string }>();
  const [order, setOrder] = useState<TrackingStatus | null>(null);
  const [details, setDetails] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [summaryError, setSummaryError] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const [connected, setConnected] = useState(false);
  const [clockOffset, setClockOffset] = useState(0);
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState("");
  const [paying, setPaying] = useState(false);
  const [sandboxMessage, setSandboxMessage] = useState("");
  const paymentAttempt = useRef<{ outcome: "succeed" | "fail"; key: string } | null>(null);

  useEffect(() => {
    let active = true;
    api.getOrder(orderId).then((data) => { if (active) setDetails(data); })
      .catch(() => { if (active) setSummaryError("Order items and totals could not be loaded."); });
    return () => { active = false; };
  }, [orderId, retryKey]);

  useEffect(() => {
    let stopped = false;
    let socket: WebSocket | undefined;
    let reconnect: ReturnType<typeof setTimeout> | undefined;
    let failures = 0;
    let finished = false;
    const stream = new AbortController();

    function retry() {
      if (stopped || finished) return;
      setConnected(false);
      const delay = Math.min(3000 * (2 ** Math.min(failures++, 4)), 30000);
      reconnect = setTimeout(readCurrent, delay);
    }

    function applyUpdate(update: OrderEvent) {
      if (stopped || !update || typeof update.status !== "string" || typeof update.updated_at !== "string") return;
      failures = 0;
      finished = FINAL_STATUSES.includes(update.status);
      setConnected(true);
      setOrder((previous) => previous && {
        ...previous,
        current_status: update.status,
        last_updated: update.updated_at,
        preparation_block_reason: update.preparation_block_reason ?? null,
        estimated_preparation_seconds: update.estimated_preparation_seconds ?? previous.estimated_preparation_seconds,
        estimated_ready_at: update.estimated_ready_at === undefined ? previous.estimated_ready_at : update.estimated_ready_at,
      });
      if (update.payment_status !== undefined) {
        const status = update.payment_status;
        setDetails((previous) => previous ? { ...previous, payment_status: status } : previous);
      }
      if (finished) socket?.close();
    }

    function connectSocket() {
      const token = localStorage.getItem("access_token");
      if (stopped) return;
      if (!token) {
        setError("Sign in again to receive live order updates.");
        return;
      }
      const url = new URL(`/ws/orders/${orderId}`, API_BASE_URL);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      socket = new WebSocket(url, ["dhaba-orders", token]);
      socket.onmessage = (message) => {
        try {
          applyUpdate(JSON.parse(message.data));
        } catch {
          socket?.close(1000, "Unreadable update");
        }
      };
      socket.onclose = retry;
    }

    function readCurrent() {
      api.trackOrder(orderId).then((data) => {
        if (stopped) return;
        if (data.checked_at && Number.isFinite(Date.parse(data.checked_at))) setClockOffset(Date.parse(data.checked_at) - Date.now());
        setOrder(data);
        setError("");
        finished = FINAL_STATUSES.includes(data.current_status);
        if (!finished) void api.streamOrder(orderId, stream.signal, applyUpdate).then(retry).catch(() => {
          if (!stopped && !finished) connectSocket();
        });
      }).catch((err: unknown) => {
        if (stopped) return;
        setError(messageOf(err, "Could not load this order."));
        if (isTemporaryApiFailure(err)) retry();
        else setOrder(null);
      });
    }

    readCurrent();

    return () => { stopped = true; clearTimeout(reconnect); stream.abort(); socket?.close(); };
  }, [orderId, retryKey]);

  async function cancelOrder() {
    if (!await confirm({ title: "Cancel this order?", description: "Any reserved ingredients will be released where possible.", confirmLabel: "Cancel order", cancelLabel: "Keep order", destructive: true })) return;
    setCancelling(true);
    setActionError("");
    try {
      const changed = await api.cancelOrder(orderId);
      setDetails(changed);
      setOrder((previous) => previous ? {
        ...previous,
        current_status: changed.status,
        last_updated: new Date().toISOString(),
      } : previous);
    } catch (err: unknown) {
      setActionError(messageOf(err, "Could not cancel this order."));
    } finally {
      setCancelling(false);
    }
  }

  async function simulatePayment(outcome: "succeed" | "fail") {
    if (paying) return;
    if (paymentAttempt.current?.outcome !== outcome) {
      paymentAttempt.current = { outcome, key: crypto.randomUUID() };
    }
    setPaying(true);
    setActionError("");
    setSandboxMessage("");
    try {
      const result = await api.sandboxPayment(orderId, outcome, paymentAttempt.current.key);
      paymentAttempt.current = null;
      setDetails((previous) => previous ? { ...previous, payment_status: result.status } : previous);
      setSandboxMessage(result.status === "paid" ? "Sandbox payment approved." : "Sandbox payment failed. You can retry.");
    } catch (cause: unknown) {
      setActionError(messageOf(cause, "Sandbox payment could not be completed."));
    } finally {
      setPaying(false);
    }
  }

  const status = order?.current_status ?? "";
  const terminalBad = ["cancelled", "rejected"].includes(status);
  const isFinal = FINAL_STATUSES.includes(status);
  const isDelivery = details?.pickup_delivery === "delivery" || status === "out_for_delivery" || status === "delivered";
  const heroTone = terminalBad ? "red" : undefined;

  const steps = isDelivery
    ? [
        { label: "Order received", hint: "We have your order and payment method." },
        { label: "In the kitchen queue", hint: "Waiting for a free stove. Orders are prepared in order." },
        { label: "Being prepared", hint: "The kitchen is cooking your dishes fresh." },
        { label: "Ready for dispatch", hint: "Packed and waiting for the rider." },
        { label: "Out for delivery", hint: "Your rider is on the way." },
        { label: "Delivered", hint: "Enjoy your meal!" },
      ]
    : [
        { label: "Order received", hint: "We have your order and payment method." },
        { label: "In the kitchen queue", hint: "Waiting for a free stove. Orders are prepared in order." },
        { label: "Being prepared", hint: "The kitchen is cooking your dishes fresh." },
        { label: "Ready for pickup", hint: details?.payment_method === "sandbox" ? "Collect from the counter." : "Collect from the counter and pay cash." },
        { label: "Picked up", hint: "Enjoy your meal!" },
      ];

  const stepIndex = isDelivery
    ? ({ placed: 0, confirmed: 0, waiting: 1, preparing: 2, cooked: 3, ready: 3, out_for_delivery: 4, delivered: 5 } as Record<string, number>)[status] ?? 0
    : ({ placed: 0, confirmed: 0, waiting: 1, preparing: 2, cooked: 3, ready: 3, picked_up: 4 } as Record<string, number>)[status] ?? 0;

  const cookingMinutes = Math.max(1, Math.ceil((order?.estimated_preparation_seconds ?? 0) / 60));
  const canCancel = !isFinal;

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow={`Order #${orderId.slice(0, 8)}`}
        title="Track your order"
        subtitle="This page updates live as the kitchen and counter move your order along."
        back={{ href: "/orders", label: "My orders" }}
      />

      {error && (
        <div className="mb-4 grid justify-items-start gap-2">
          <Alert>{error}</Alert>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setRetryKey((key) => key + 1)}>Try again</button>
        </div>
      )}

      {!order && !error && <LoadingBlock label="Loading order…" />}

      {order && (
        <>
          <section className="track-hero mb-5" data-tone={heroTone}>
            <p className="track-eyebrow">Order #{orderId.slice(0, 8)} · {isDelivery ? "Delivery" : "Pickup"}</p>
            <h2 className="track-status" aria-live="polite">{statusLabel(status)}</h2>
            <p className="track-updated">
              Updated {formatDateTime(order.last_updated)} · {timeAgo(order.last_updated)}
            </p>
            {!isFinal && (
              <p className="track-live" data-connected={connected ? "true" : "false"}>
                <span className="dot" aria-hidden="true" />
                {connected ? "Live updates connected" : "Connecting to live updates…"}
              </p>
            )}
            <div className="track-facts">
              {["waiting", "preparing"].includes(status) && (
                <div className="track-fact">
                  <span>Est. cooking time</span>
                  <strong>{cookingMinutes} min</strong>
                </div>
              )}
              {order.estimated_delivery_minutes !== null && ["preparing", "cooked", "ready", "out_for_delivery"].includes(status) && (
                <div className="track-fact">
                  <span>Est. delivery (weather-aware)</span>
                  <strong>{order.estimated_delivery_minutes} min</strong>
                </div>
              )}
              {details && (
                <>
                  {!isFinal && <div className="track-fact">
                    <span>Since ordering</span>
                    <strong><ElapsedTime since={details.created_at} clockOffset={clockOffset} /></strong>
                  </div>}
                  <div className="track-fact">
                    <span>Total</span>
                    <strong>{money(details.total_cents)}</strong>
                  </div>
                  <div className="track-fact">
                    <span>Payment</span>
                    <strong>{paymentLabel(details.payment_status)}</strong>
                  </div>
                </>
              )}
            </div>
          </section>

          {status === "preparing" && order.estimated_ready_at && <div className="mb-5">
            <EstimateTimer deadline={order.estimated_ready_at} clockOffset={clockOffset}
              elapsedLabel="The cooking estimate has elapsed. We’ll update this page when the kitchen records the next step." />
          </div>}

          {order.preparation_block_reason && !isFinal && (
            <div className="mb-5">
              <Notice tone="amber">{order.preparation_block_reason}</Notice>
            </div>
          )}

          {details?.payment_method === "sandbox" && !isFinal && <section className="panel mb-5">
            <h2 className="panel-title">Sandbox payment</h2>
            {!!sandboxMessage && <p role="status">{sandboxMessage}</p>}
            {details.payment_status !== "paid" && <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" disabled={paying} onClick={() => void simulatePayment("succeed")}>Simulate approval</button>
              <button type="button" className="btn btn-secondary" disabled={paying} onClick={() => void simulatePayment("fail")}>Simulate failure</button>
            </div>}
          </section>}

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
            <section className="panel" aria-labelledby="progress-heading">
              <h2 id="progress-heading" className="panel-title">Progress</h2>
              {terminalBad ? (
                <Notice tone="red">
                  This order was {statusLabel(status).toLowerCase()}. If you have questions or need a refund, contact support.
                </Notice>
              ) : (
                <ol className="timeline">
                  {steps.map((step, index) => {
                    const state = index < stepIndex ? "done" : index === stepIndex ? "current" : "upcoming";
                    return (
                      <li
                        key={step.label}
                        className="timeline-step"
                        data-state={state}
                        aria-current={state === "current" ? "step" : undefined}
                      >
                        <span className="timeline-dot" aria-hidden="true">
                          {state === "done" ? "✓" : state === "current" ? "●" : index + 1}
                        </span>
                        <div>
                          <div className="timeline-label">{step.label}</div>
                          <div className="timeline-hint">
                            {state === "current" ? step.hint : state === "done" ? "Completed" : "Waiting"}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}

              {canCancel && (
                <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-dashed border-[var(--line)] pt-4">
                  <button type="button" className="btn btn-danger btn-sm" disabled={cancelling} onClick={cancelOrder}>
                    {cancelling ? "Cancelling…" : "Cancel order"}
                  </button>
                  <span className="field-hint">You can cancel free of charge until the kitchen starts cooking.</span>
                </div>
              )}
              {actionError && <div className="mt-3"><Alert>{actionError}</Alert></div>}
            </section>

            <aside className="panel" aria-labelledby="summary-heading">
              <h2 id="summary-heading" className="panel-title">Order summary</h2>
              {details ? (
                <>
                  <ul className="summary-mini-list">
                    {details.items.map((item) => (
                      <li key={item.id}>
                        <span>
                          <span className="mini-qty">{item.quantity}×</span> {item.food_name}
                          <span className="block text-xs text-muted">
                            {portionLabel(item.portion_size)} portion
                            {item.customization_names?.length ? ` · ${item.customization_names.join(", ")}` : ""}
                          </span>
                        </span>
                        <span className="whitespace-nowrap">{money(item.subtotal_cents)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="summary-row"><span>Subtotal</span><span>{money(details.subtotal_cents)}</span></div>
                  <div className="summary-row"><span>Tax</span><span>{money(details.tax_cents)}</span></div>
                  {details.delivery_fee_cents > 0 && (
                    <div className="summary-row"><span>Delivery fee</span><span>{money(details.delivery_fee_cents)}</span></div>
                  )}
                  <div className="summary-row total"><span>Total</span><span>{money(details.total_cents)}</span></div>
                  {details.delivery_address && (
                    <p className="field-hint mt-3"><AppIcon name="dish" /> Delivering to {details.delivery_address}</p>
                  )}
                </>
              ) : summaryError ? (
                <div className="grid justify-items-start gap-2">
                  <Alert>{summaryError}</Alert>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setSummaryError(""); setRetryKey((key) => key + 1); }}>Reload summary</button>
                </div>
              ) : (
                <p className="field-hint">Items and totals for this order will appear here when available.</p>
              )}
              <div className="mt-4 grid gap-2">
                <CopyButton value={orderId} label="Copy order reference" className="btn-ghost btn-block btn-sm" />
                <Link className="btn btn-secondary btn-block" href="/">Order something else</Link>
                <Link className="btn btn-ghost btn-block" href="/support">Get help with this order</Link>
              </div>
            </aside>
          </div>
        </>
      )}
    </main>
  );
}
