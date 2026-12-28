"use client";

import { useConfirm } from "@/components/confirm-dialog";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { roleHome } from "@/lib/workspaces";
import { api, messageOf, type Food, type Order, type Portion, type Review } from "@/lib/api";
import {
  formatDateTime, orderStatusTone, paymentLabel, paymentTone, portionLabel, statusLabel,
} from "@/lib/format";
import { money, useUser } from "@/lib/shop";
import {
  Alert, AppIcon, EmptyState, LoadingScreen, PageHeader, Skeleton, Stars, StatusBadge,
} from "@/components/ui";

type Item = Order["items"][number];
type LineChange = { item_id: string; quantity: number; portion_size: Portion; customization_ids?: string[] };

function reviewStatusLabel(status: Review["status"]) {
  if (status === "visible") return "Published";
  if (status === "hidden") return "Hidden by moderator";
  return "Removed";
}

export default function OrdersPage() {
  const confirm = useConfirm();
  const user = useUser();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (user?.role !== "customer") return;
    let active = true;
    Promise.all([api.getOrders(), api.myReviews()]).then(([data, ownReviews]) => {
      if (active) {
        setOrders(data);
        setReviews(ownReviews);
        setHasMore(data.length === 20);
        setError("");
      }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load orders."));
    });
    return () => { active = false; };
  }, [user?.role, user?.id, reloadKey]);

  async function update(operation: () => Promise<Order>) {
    setError("");
    setBusy(true);
    try {
      const changed = await operation();
      setOrders((previous) => previous?.map((order) => order.id === changed.id ? changed : order) ?? null);
      return true;
    } catch (err: unknown) {
      setError(messageOf(err, "Could not update order."));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function loadMore() {
    if (!orders) return;
    setBusy(true);
    setError("");
    try {
      const page = await api.getOrders({ skip: orders.length, limit: 20 });
      setOrders([...orders, ...page.filter((order) => !orders.some((existing) => existing.id === order.id))]);
      setHasMore(page.length === 20);
    } catch (err: unknown) {
      setError(messageOf(err, "Could not load more orders."));
    } finally {
      setBusy(false);
    }
  }

  async function submitReview(event: FormEvent<HTMLFormElement>, orderId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    setError("");
    setBusy(true);
    try {
      const review = await api.reviewOrder(orderId, Number(values.get("rating")), String(values.get("comment") ?? ""));
      setReviews((previous) => [...previous, review]);
    } catch (err: unknown) {
      setError(messageOf(err, "Could not submit review."));
    } finally {
      setBusy(false);
    }
  }

  if (user === undefined) {
    return (
      <main className="page-shell">
        <LoadingScreen label="Loading your account" detail="Checking your session before showing your orders." />
      </main>
    );
  }

  if (user?.role !== "customer") {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader
          eyebrow="Your account"
          title="My orders"
          subtitle="Sign in with a customer account to see your order history, track live orders, and leave reviews."
        />
        <div className="panel">
          <EmptyState icon="dish" title={user ? "Customer account required" : "Sign in to see your orders"}>
            <p>
              {user
                ? "You are signed in with a staff account. Sign out from the header, then sign in as a customer."
                : "Your order history, live tracking, and reviews all live here."}
            </p>
            {!user
              ? <Link className="btn btn-primary" href="/login?next=/orders">Sign in</Link>
              : <Link className="btn btn-secondary" href={roleHome(user.role)}>Go to your dashboard</Link>}
          </EmptyState>
        </div>
      </main>
    );
  }

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="Your account"
        title="My orders"
        subtitle="Track live orders, adjust items before the kitchen starts, and leave a review once you have eaten."
        actions={<Link className="btn btn-primary btn-sm" href="/">＋ Order again</Link>}
      />

      {error && (
        <div className="mb-4 grid justify-items-start gap-2">
          <Alert>{error}</Alert>
          {!orders && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(""); setReloadKey((key) => key + 1); }}>
              Try again
            </button>
          )}
        </div>
      )}

      {!orders && !error && (
        <>
          <p role="status" className="loading-row mb-4"><span className="spinner" aria-hidden="true" />Loading orders…</p>
          <div className="grid gap-4" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <div className="panel order-card" key={index}>
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-3 w-56" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-3 w-2/3" />
                <Skeleton className="h-9 w-32" />
              </div>
            ))}
          </div>
        </>
      )}

      {orders?.length === 0 && (
        <EmptyState icon="dish" title="No orders yet">
          <p>When you place your first order it will appear here, with live tracking and easy edits.</p>
          <Link className="btn btn-primary" href="/">Browse the menu</Link>
        </EmptyState>
      )}

      {!!orders?.length && (
        <div className="grid gap-4">
          {orders.map((order) => {
            const canEdit = ["placed", "confirmed", "waiting"].includes(order.status) && order.payment_status === "pending";
            const canCancel = !["delivered", "picked_up", "cancelled", "rejected"].includes(order.status);
            const review = reviews.find((entry) => entry.order_id === order.id);
            const canReview = ["delivered", "picked_up"].includes(order.status);
            const started = ["preparing", "cooked", "ready", "out_for_delivery"].includes(order.status);
            return (
              <article className="panel order-card" key={order.id}>
                <div className="order-head">
                  <div>
                    <p className="order-id">Order #{order.id.slice(0, 8)}</p>
                    <div className="order-meta">
                      <StatusBadge tone={orderStatusTone(order.status)}>{statusLabel(order.status)}</StatusBadge>
                      <span>{formatDateTime(order.created_at)}</span>
                      <span><AppIcon name={order.pickup_delivery === "delivery" ? "dish" : "receipt"} /> {order.pickup_delivery === "delivery" ? "Delivery" : "Pickup"}</span>
                      {order.payment_status && (
                        <StatusBadge tone={paymentTone(order.payment_status)}>{paymentLabel(order.payment_status)}</StatusBadge>
                      )}
                    </div>
                  </div>
                </div>

                <ul className="order-items">
                  {order.items.map((item) => (
                    <li key={item.id} className="order-item-row">
                      <div>
                        <span className="font-bold">{item.quantity} ×</span>{" "}
                        <span className="order-item-name">{item.food_name}</span>{" "}
                        <span className="mini-tag">{portionLabel(item.portion_size)} portion</span>
                        {item.customization_names?.length ? (
                          <span className="order-item-opts mt-1 block">{item.customization_names.join(" · ")}</span>
                        ) : null}
                        {canEdit && (
                          <LineEditor
                            key={`${item.id}-${item.quantity}-${item.portion_size}-${item.customization_ids.join("-")}`}
                            item={item}
                            busy={busy}
                            submit={(change) => update(() => api.modifyOrder(order.id, change))}
                          />
                        )}
                      </div>
                      <span className="font-bold">{money(item.subtotal_cents)}</span>
                    </li>
                  ))}
                </ul>

                {review && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-[var(--paper-deep)] px-3 py-2 text-sm">
                    <Stars rating={review.rating} />
                    <span className="font-bold">Your review</span>
                    <StatusBadge tone={review.status === "visible" ? "green" : review.status === "hidden" ? "amber" : "red"}>
                      {reviewStatusLabel(review.status)}
                    </StatusBadge>
                    {review.comment && <span className="w-full text-muted sm:w-auto">“{review.comment}”</span>}
                  </div>
                )}

                {!review && canReview && (
                  <ReviewForm orderId={order.id} busy={busy} onSubmit={(event) => submitReview(event, order.id)} />
                )}

                <div className="order-actions">
                  <Link className="btn btn-secondary btn-sm" href={`/tracking/${order.id}`}><AppIcon name="receipt" />Track order</Link>
                  {canCancel && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={busy}
                      onClick={async () => {
                        const message = started
                          ? "The kitchen has already started preparing this order."
                          : "Any reserved ingredients will be released.";
                        if (await confirm({ title: "Cancel this order?", description: message, confirmLabel: "Cancel order", cancelLabel: "Keep order", destructive: true })) {
                          void update(() => api.cancelOrder(order.id));
                        }
                      }}
                    >
                      Cancel order
                    </button>
                  )}
                  <span className="order-total"><span className="order-total-label">Order total</span>{money(order.total_cents)}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {hasMore && (
        <div className="mt-5 text-center">
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={loadMore}>
            {busy ? <><span className="spinner" aria-hidden="true" /> Loading…</> : "Load more orders"}
          </button>
        </div>
      )}
    </main>
  );
}

function ReviewForm({ orderId, busy, onSubmit }: {
  orderId: string; busy: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  const shortId = orderId.slice(0, 8);
  return (
    <form className="subpanel grid gap-3" onSubmit={onSubmit}>
      <p className="m-0 text-sm font-bold">How was order #{shortId}?</p>
      <div className="flex flex-wrap items-center gap-3">
        <span className="label">Rating</span>
        <div className="stars-input" role="radiogroup" aria-label="Rating out of 5 stars">
          {[5, 4, 3, 2, 1].map((value) => {
            const id = `rating-${orderId}-${value}`;
            return (
              <span className="star-item" key={value}>
                <input id={id} type="radio" name="rating" value={value} defaultChecked={value === 5} />
                <label htmlFor={id}>
                  <span aria-hidden="true">★</span>
                  <span className="sr-only">{value} star{value === 1 ? "" : "s"}</span>
                </label>
              </span>
            );
          })}
        </div>
      </div>
      <div>
        <label className="label" htmlFor={`review-comment-${orderId}`}>
          Comment <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea
          id={`review-comment-${orderId}`}
          name="comment"
          maxLength={2000}
          rows={3}
          placeholder="What did you enjoy? Anything we could do better?"
          className="mt-1"
        />
      </div>
      <div>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
          {busy ? "Submitting…" : "Submit review"}
        </button>
      </div>
    </form>
  );
}

function LineEditor({ item, busy, submit }: {
  item: Item; busy: boolean; submit: (change: LineChange) => Promise<boolean>;
}) {
  const [editing, setEditing] = useState(false);
  const [food, setFood] = useState<Food | null>(null);
  const [optionsError, setOptionsError] = useState("");
  const [optionsRetry, setOptionsRetry] = useState(0);
  const [checked, setChecked] = useState(item.customization_ids);

  useEffect(() => {
    if (!editing) return;
    let active = true;
    api.getFood(item.food_id).then((data) => { if (active) setFood(data); })
      .catch(() => { if (active) setOptionsError("Current customization options are unavailable."); });
    return () => { active = false; };
  }, [editing, item.food_id, optionsRetry]);

  if (!editing) {
    return (
      <button type="button" className="btn btn-ghost btn-sm ml-2" disabled={busy} onClick={() => { setOptionsError(""); setEditing(true); }}>
        Edit
      </button>
    );
  }

  const qtyId = `qty-${item.id}`;
  const portionId = `portion-${item.id}`;

  return (
    <form
      className="subpanel mt-2 grid gap-3"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const selected = food?.customizations.filter((option) => checked.includes(option.id) || option.is_required).map((option) => option.id);
        void submit({
          item_id: item.id,
          quantity: Number(data.get("quantity")),
          portion_size: String(data.get("portion")) as Portion,
          customization_ids: selected,
        }).then((ok) => { if (ok) setEditing(false); });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label" htmlFor={qtyId}>Quantity</label>
          <input id={qtyId} name="quantity" type="number" min={1} max={20} required className="input-sm mt-1" defaultValue={item.quantity} />
        </div>
        <div>
          <label className="label" htmlFor={portionId}>Portion</label>
          <select id={portionId} name="portion" defaultValue={item.portion_size} className="input-sm mt-1">
            <option value="regular">Regular</option>
            <option value="large">Large</option>
            <option value="family">Family</option>
          </select>
        </div>
      </div>
      {!food && !optionsError && (
        <p role="status" className="loading-row"><span className="spinner" aria-hidden="true" />Loading customization options…</p>
      )}
      {optionsError && <div className="grid justify-items-start gap-2">
        <p role="alert" className="m-0 text-sm text-danger">{optionsError} Reload options before saving this item.</p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => setOptionsRetry((key) => key + 1)}>Reload options</button>
      </div>}
      {food && food.customizations.length > 0 && (
        <fieldset className="m-0 border-0 p-0">
          <legend className="menu-option-label">Customizations</legend>
          <div className="check-pills">
            {food.customizations.map((option) => {
              const isChecked = option.is_required || checked.includes(option.id);
              return (
                <label className="check-pill" key={option.id}>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    disabled={option.is_required}
                    readOnly={option.is_required}
                    onChange={(event) => setChecked(event.target.checked
                      ? [...checked, option.id]
                      : checked.filter((id) => id !== option.id))}
                  />
                  {option.name}
                  {option.price_delta !== 0 && (
                    <span className="pill-price">{option.price_delta > 0 ? "+" : "−"}{money(Math.abs(option.price_delta))}</span>
                  )}
                </label>
              );
            })}
          </div>
        </fieldset>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !food}>
          Save changes
        </button>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => { setChecked(item.customization_ids); setEditing(false); }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
