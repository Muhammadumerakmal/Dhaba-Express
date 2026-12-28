"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import { api, messageOf, type CashReceiptDetails, type Payment } from "@/lib/api";
import {
  formatDateTime, paymentLabel, paymentMethodLabel, paymentTone, titleCase,
} from "@/lib/format";
import { money } from "@/lib/shop";
import { useOperator } from "@/components/operations-shell";
import { canUseCashDesk, roleHome, UUID_PATTERN } from "@/lib/workspaces";
import { Alert, EmptyState, LoadingBlock, Notice, PageHeader, StatusBadge } from "@/components/ui";
import { CalendarField, localDateValue } from "@/components/calendar-field";
import { useConfirm } from "@/components/confirm-dialog";

const orderReferencePattern = new RegExp(`^${UUID_PATTERN}$`);

function parseCashAmount(value: string) {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!match) return NaN;
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

export function CashDesk() {
  return <Suspense fallback={<LoadingBlock label="Loading cash desk…" />}><CashDeskRoute /></Suspense>;
}

function CashDeskRoute() {
  const queryOrder = useSearchParams().get("order") ?? "";
  return <CashDeskForm key={queryOrder} initialOrder={queryOrder} />;
}

function CashDeskForm({ initialOrder }: { initialOrder: string }) {
  const session = useOperator();
  const confirm = useConfirm();
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [orderId, setOrderId] = useState(initialOrder);
  const [amount, setAmount] = useState("");
  const [receivedDate, setReceivedDate] = useState("");
  const [reconcileError, setReconcileError] = useState("");
  const [lookup, setLookup] = useState<{ reference: string; data?: CashReceiptDetails; error?: string } | null>(null);
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [offset, setOffset] = useState(0);
  const [filterOrder, setFilterOrder] = useState(initialOrder);
  const [view, setView] = useState<"open" | "receipts">("open");
  const hasCashAccess = canUseCashDesk(session);
  const reference = orderId.trim().toLowerCase();
  const validReference = orderReferencePattern.test(reference);
  const currentLookup = lookup?.reference === reference ? lookup : null;
  const details = currentLookup?.data;
  const mismatched = !!details && details.amount_cents !== details.order_total_cents;
  const alreadyRecorded = !!details && (details.status === "paid" || !!details.receipt_status);

  useEffect(() => {
    if (!hasCashAccess || !validReference) return;
    const controller = new AbortController();
    api.cashReceiptDetails(reference, controller.signal).then((data) => {
      if (!controller.signal.aborted) setLookup({ reference, data });
    }).catch((err: unknown) => {
      if (!controller.signal.aborted) setLookup({ reference, error: messageOf(err, "Could not check the order and payment totals.") });
    });
    return () => controller.abort();
  }, [hasCashAccess, reference, validReference, reloadKey, session.id]);

  useEffect(() => {
    if (!hasCashAccess) return;
    let active = true;
    api.pendingCash(offset, filterOrder, view).then((result) => {
      if (active) { setPayments(result); setError(""); }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load payments."));
    });
    return () => { active = false; };
  }, [hasCashAccess, session.id, reloadKey, offset, filterOrder, view]);

  async function verify(payment: Payment) {
    const label = payment.status === "verified" ? "Finalize receipt" : "Confirm cash received";
    if (!await confirm({ title: `${label}?`, confirmLabel: label,
      description: <>Record <strong>{money(payment.amount_cents)}</strong> in cash for order #{payment.order_id.slice(0, 8)}.</>,
    })) return;
    setBusyId(payment.id);
    setError("");
    setReceipt(null);
    try {
      const result = await api.verifyPayment(payment.id, payment.amount_cents);
      setReceipt(result);
      setPayments((previous) => (previous ?? []).filter((item) => item.id !== payment.id));
    } catch (err: unknown) {
      setError(messageOf(err, "Could not record this payment."));
    } finally {
      setBusyId("");
    }
  }

  async function reconcile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const time = String(new FormData(form).get("received_time") ?? "");
    const receivedAt = new Date(`${receivedDate}T${time}`);
    const amountCents = parseCashAmount(amount);
    setReceipt(null);
    setReconcileError("");
    if (!details || mismatched || alreadyRecorded) return;
    if (!Number.isSafeInteger(amountCents) || amountCents !== details.amount_cents) {
      setReconcileError(`Enter the exact cash amount of ${money(details.amount_cents)} shown on the order.`);
      return;
    }
    if (!Number.isFinite(receivedAt.valueOf()) || receivedAt.valueOf() > Date.now()
        || localDateValue(receivedAt) !== receivedDate || receivedAt.toTimeString().slice(0, 5) !== time) {
      setReconcileError("Enter the local date and time the cash was received. It must be today or earlier, and cannot be in the future.");
      return;
    }
    if (!await confirm({ title: "Reconcile this receipt?", confirmLabel: "Reconcile receipt",
      description: <><strong>{money(amountCents)}</strong> for order #{reference.slice(0, 8)}, received {formatDateTime(receivedAt.toISOString())}.</>,
    })) return;
    setBusyId("reconcile");
    try {
      const result = await api.reconcileCash({
        order_id: reference, amount_cents: amountCents, received_at: receivedAt.toISOString(),
      });
      setReceipt(result);
      setReloadKey((key) => key + 1);
      setOrderId("");
      setAmount("");
      setReceivedDate("");
      setLookup(null);
      form.reset();
    } catch (err: unknown) {
      setReconcileError(messageOf(err, "Could not reconcile this receipt."));
      setLookup(null);
      setReloadKey((key) => key + 1);
    } finally {
      setBusyId("");
    }
  }

  function fillReconciliation(payment: Payment) {
    setOrderId(payment.order_id);
    setAmount((payment.amount_cents / 100).toFixed(2));
    setReconcileError("");
    document.getElementById("reconcile-form")?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  if (!hasCashAccess) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="Cash desk" title="Cash desk" back={{ href: roleHome(session.role), label: "Back to dashboard" }} />
        <div className="panel">
          <EmptyState icon="lock" title="Cash verification permission is required">
            <p>Your account does not have permission to record or reconcile cash payments. Ask an administrator to grant access from Restaurant management → Staff.</p>
            <Link className="btn btn-secondary" href={roleHome(session.role)}>Back to dashboard</Link>
          </EmptyState>
        </div>
      </main>
    );
  }

  const pendingCount = payments?.length ?? 0;

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="Cash desk"
        title="Cash desk"
        subtitle="Confirm cash at hand or reconcile a receipt collected earlier. Every action is recorded in the audit history."
        back={{ href: roleHome(session.role), label: "Back to dashboard" }}
        actions={<button type="button" className="btn btn-secondary btn-sm" onClick={() => { setPayments(null); setError(""); setReloadKey((key) => key + 1); }}>↻ Refresh</button>}
      />

      {error && (
        <div className="mb-4 grid justify-items-start gap-2">
          <Alert>{error}</Alert>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(""); setReloadKey((key) => key + 1); }}>Try again</button>
        </div>
      )}

      {receipt && (
        <div className="mb-4">
          <Notice>
            Receipt {paymentLabel(receipt.status).toLowerCase()} for order #{receipt.order_id.slice(0, 8)} · {money(receipt.amount_cents)}
            {receipt.received_at ? ` · received ${formatDateTime(receipt.received_at)}` : ""}.
          </Notice>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:items-start">
        <section aria-labelledby="pending-cash-heading">
          <div className="chip-row mb-3" role="group" aria-label="Cash desk view">
            {(["open", "receipts"] as const).map((tab) => <button type="button" className="chip" key={tab} aria-pressed={view === tab}
              disabled={!!busyId} onClick={() => { if (view !== tab) { setPayments(null); setOffset(0); setView(tab); } }}>
              {tab === "open" ? "Awaiting cash" : "Recorded receipts"}
            </button>)}
          </div>
          <form className="mb-4 grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]" onSubmit={(event) => {
            event.preventDefault();
            const reference = String(new FormData(event.currentTarget).get("reference")).trim();
            setPayments(null); setOffset(0); setFilterOrder(reference); setError(""); setReloadKey((key) => key + 1);
          }}>
            <label className="label">Filter by order reference<input name="reference" defaultValue={initialOrder} pattern={UUID_PATTERN} /></label>
            <button className="btn btn-secondary btn-sm" disabled={!!busyId}>Filter</button>
          </form>
          <h2 id="pending-cash-heading" className="mb-3 flex flex-wrap items-center gap-2 text-lg font-extrabold tracking-tight">
            {view === "open" ? "Awaiting cash confirmation" : "Recorded receipts"} <StatusBadge tone={pendingCount > 0 ? "amber" : "green"}>{pendingCount}</StatusBadge>
          </h2>

          {!payments && !error && <LoadingBlock label="Loading cash payments…" />}

          {payments?.length === 0 && (
            <div className="panel panel-quiet">
              <p className="m-0 text-sm text-muted">{view === "open" ? "No cash payments awaiting receipt in this view." : "No recorded receipts in this view."}</p>
            </div>
          )}

          {!!payments?.length && (
            <ul className="grid gap-3">
              {payments.map((payment) => {
                const canConfirm = view === "open" && (payment.status === "pending" || Boolean(payment.receipt_status));
                return (
                  <li key={payment.id} className="panel order-card">
                    <div className="order-head">
                      <div>
                        <p className="order-id">Order #{payment.order_id.slice(0, 8)}</p>
                        <div className="order-meta">
                          <span>{paymentMethodLabel(payment.method)}</span>
                          <StatusBadge tone={paymentTone(payment.status)}>{paymentLabel(payment.status)}</StatusBadge>
                          {payment.receipt_status && (
                            <StatusBadge tone={payment.receipt_status === "reconciled" ? "green" : "blue"}>
                              Receipt {titleCase(payment.receipt_status).toLowerCase()}
                            </StatusBadge>
                          )}
                        </div>
                      </div>
                      <p className="m-0 text-xl font-extrabold tracking-tight">{money(payment.amount_cents)}</p>
                    </div>
                    {payment.received_at && (
                      <p className="m-0 text-xs text-muted">Recorded as received {formatDateTime(payment.received_at)}</p>
                    )}
                    {payment.status === "verified" && !payment.receipt_status && (
                      <p className="m-0 text-xs text-muted">This payment was verified earlier without a receipt — reconcile the original receipt before closing it.</p>
                    )}
                    <div className="order-actions">
                      {canConfirm && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={busyId !== ""}
                          onClick={() => void verify(payment)}
                        >
                          {busyId === payment.id
                            ? "Recording…"
                            : payment.status === "verified" ? "Finalize verified receipt" : "Confirm cash received now"}
                        </button>
                      )}
                      {view === "open" && !payment.receipt_status && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busyId !== ""}
                          onClick={() => fillReconciliation(payment)}
                        >
                          Use in reconciliation
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {(offset > 0 || pendingCount === 100) && <div className="operations-pagination">
            <button type="button" className="btn btn-secondary btn-sm" disabled={!offset || !!busyId} onClick={() => { setPayments(null); setOffset(offset - 100); }}>Previous</button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={pendingCount < 100 || !!busyId} onClick={() => { setPayments(null); setOffset(offset + 100); }}>Next</button>
          </div>}
        </section>

        <section id="reconcile-form" className="panel scroll-mt-24" aria-labelledby="reconcile-heading">
          <h2 id="reconcile-heading" className="panel-title">Reconcile cash received earlier</h2>
          <p className="panel-sub">Use the full order reference to check the amount before recording cash collected earlier.</p>
          <form onSubmit={reconcile} className="grid gap-3">
            <div>
              <label className="label" htmlFor="reconcile-order">Full order reference</label>
              <input
                id="reconcile-order"
                required
                pattern={UUID_PATTERN}
                value={orderId}
                onChange={(event) => { setOrderId(event.target.value); setAmount(""); setReconcileError(""); }}
                placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                autoComplete="off"
                spellCheck={false}
                className="mt-1 font-mono text-xs"
                readOnly={!!busyId}
              />
            </div>
            {validReference && !currentLookup && <LoadingBlock label="Checking the recorded totals…" />}
            {currentLookup?.error && <div className="grid justify-items-start gap-2">
              <Alert>{currentLookup.error}</Alert>
              <button type="button" className="btn btn-secondary btn-sm" disabled={!!busyId} onClick={() => {
                setLookup(null);
                setReloadKey((key) => key + 1);
              }}>Check again</button>
            </div>}
            {details && <div className="cash-total" role="status">
              <span>Order total <strong>{money(details.order_total_cents)}</strong></span>
              {mismatched && <span>Payment total <strong>{money(details.amount_cents)}</strong></span>}
              {alreadyRecorded && <span>Cash is already recorded for this order.</span>}
            </div>}
            {mismatched && <Alert>The order and payment totals differ. Review the order before recording cash.</Alert>}
            <div>
              <label className="label" htmlFor="reconcile-amount">Cash amount (PKR)</label>
              <input
                id="reconcile-amount"
                required
                inputMode="decimal"
                pattern="[0-9]+([.][0-9]{1,2})?"
                value={amount}
                onChange={(event) => { setAmount(event.target.value); setReconcileError(""); }}
                placeholder="0.00"
                className="mt-1"
                readOnly={!!busyId}
              />
              {details && !mismatched && !alreadyRecorded && <button type="button" className="link mt-2 text-sm" disabled={!!busyId} onClick={() => {
                setAmount((details.amount_cents / 100).toFixed(2));
                setReconcileError("");
              }}>Use order total</button>}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <CalendarField label="Date received" value={receivedDate} onChange={(value) => { setReceivedDate(value); setReconcileError(""); }}
                max={localDateValue(new Date())} required disabled={!!busyId} />
              <label className="label">Time received (local)<input type="time" name="received_time" required readOnly={!!busyId}
                onChange={() => setReconcileError("")} /></label>
            </div>
            {reconcileError && <Alert>{reconcileError}</Alert>}
            <div>
              <button type="submit" className="btn btn-primary" disabled={!!busyId || !details || mismatched || alreadyRecorded}>
                {busyId === "reconcile" ? <><span className="spinner" aria-hidden="true" /> Reconciling…</> : "Reconcile receipt"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </main>
  );
}
