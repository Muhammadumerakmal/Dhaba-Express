"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  api, isTemporaryApiFailure, messageOf, type Fulfillment, type OrderInput, type OrderTotals, type PaymentMethod,
} from "@/lib/api";
import { portionLabel } from "@/lib/format";
import { lineTotal, money, saveCart, useCart, useUser } from "@/lib/shop";
import { Alert, AppIcon, EmptyState, LoadingBlock, Notice, PageHeader, type IconName } from "@/components/ui";
import { OrderProgress } from "@/components/order-progress";

type Quote = OrderTotals & { customization_cents: number };

const FULFILLMENT_OPTIONS: Array<{
  value: Fulfillment; icon: IconName; title: string; desc: string;
}> = [
  { value: "pickup", icon: "receipt", title: "Pickup", desc: "Collect from the counter when your order is ready." },
  { value: "delivery", icon: "dish", title: "Delivery", desc: "We bring it to your door. Fee depends on distance." },
];

const PICKUP_METHODS: Array<{ value: PaymentMethod; icon: IconName; title: string; desc: string }> = [
  { value: "pickup", icon: "cash", title: "Cash at pickup", desc: "Pay the full amount at the counter when you collect." },
  { value: "advance_deposit", icon: "grid", title: "Advance cash deposit", desc: "Deposit cash at the restaurant before pickup." },
];

const DELIVERY_METHODS: Array<{ value: PaymentMethod; icon: IconName; title: string; desc: string }> = [
  { value: "cod", icon: "cash", title: "Cash on delivery", desc: "Pay the rider in cash when your order arrives." },
  { value: "advance_deposit", icon: "grid", title: "Advance cash deposit", desc: "Deposit cash at the restaurant before delivery." },
];

export default function CheckoutPage() {
  const router = useRouter();
  const user = useUser();
  const cart = useCart();
  const [fulfillment, setFulfillment] = useState<Fulfillment>("pickup");
  const [address, setAddress] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("pickup");
  const [quote, setQuote] = useState<{ request: string; totals: Quote } | null>(null);
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const attempt = useRef<{ userId: string; request: string; key: string } | null>(null);
  const [error, setError] = useState("");
  const [deliveryEnabled, setDeliveryEnabled] = useState(false);
  const [sandboxEnabled, setSandboxEnabled] = useState(false);
  const [instructions, setInstructions] = useState("");
  const [featuresReady, setFeaturesReady] = useState(false);
  const [featureRetry, setFeatureRetry] = useState(0);
  const [featureError, setFeatureError] = useState("");

  useEffect(() => {
    let active = true;
    api.publicFeatures().then((features) => {
      if (active) {
        setDeliveryEnabled(features.delivery_enabled);
        setSandboxEnabled(Boolean(features.sandbox_payments_enabled));
      }
    }).catch(() => {
      if (active) {
        setDeliveryEnabled(false);
        setFeatureError("Service availability could not be confirmed. Pickup remains available; retry to check delivery options.");
      }
    }).finally(() => {
      if (active) setFeaturesReady(true);
    });
    return () => { active = false; };
  }, [featureRetry]);

  if (user === undefined || !cart) {
    return (
      <main className="page-shell">
        <PageHeader eyebrow="Almost there" title="Checkout" back={{ href: "/cart", label: "Back to bag" }} />
        <LoadingBlock label="Loading checkout…" />
      </main>
    );
  }

  if (!user || user.role !== "customer") {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="Almost there" title="Checkout" back={{ href: "/cart", label: "Back to bag" }} />
        <div className="panel">
          <EmptyState icon="dish" title="A customer account is needed to place an order">
            <p>
              {user
                ? "You are signed in with a staff account. Sign out from the header, then sign in as a customer (or create a new account) to continue."
                : "Sign in or create a free account to place your order. Your bag stays saved on this device."}
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {!user && <Link className="btn btn-primary" href="/login?next=/checkout">Sign in</Link>}
              {!user && <Link className="btn btn-secondary" href="/register">Create account</Link>}
              <Link className="btn btn-ghost" href="/cart">Back to bag</Link>
            </div>
          </EmptyState>
        </div>
      </main>
    );
  }

  if (cart.length === 0) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="Almost there" title="Checkout" back={{ href: "/cart", label: "Back to bag" }} />
        <div className="panel">
          <EmptyState icon="dish" title="Your bag is empty">
            <p>Add a dish from the menu before heading to checkout.</p>
            <Link className="btn btn-primary" href="/">Browse the menu</Link>
          </EmptyState>
        </div>
      </main>
    );
  }

  const input: OrderInput = {
    items: cart.map(({ food, quantity, portion_size, customization_ids }) =>
      ({ food_id: food.id, quantity, portion_size, customization_ids })),
    pickup_delivery: fulfillment,
    delivery_address: fulfillment === "delivery" ? address.trim() : undefined,
    payment_method: method,
    special_instructions: instructions.trim() || undefined,
  };
  const request = JSON.stringify(input);
  const totals = quote?.request === request ? quote.totals : null;
  const bagSubtotal = cart.reduce((sum, item) => sum + lineTotal(item), 0);
  const cashOptions = fulfillment === "pickup" ? PICKUP_METHODS : DELIVERY_METHODS;
  const paymentOptions = sandboxEnabled ? [...cashOptions, {
    value: "sandbox", icon: "lock", title: "Sandbox payment", desc: "Test approval or failure on the tracking page. No money is collected.",
  } as const] : cashOptions;

  function chooseFulfillment(next: Fulfillment) {
    setFulfillment(next);
    setMethod(next === "pickup" ? "pickup" : "cod");
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || !user) return;
    submitting.current = true;
    setError("");
    setBusy(true);
    try {
      if (!totals) {
        const confirmed = await api.quoteOrder(input);
        setQuote({ request, totals: confirmed });
      } else {
        if (attempt.current?.userId !== user.id || attempt.current.request !== request) {
          attempt.current = { userId: user.id, request, key: crypto.randomUUID() };
        }
        const order = await api.createOrder({ ...input, expected_total_cents: totals.total_cents }, attempt.current.key);
        attempt.current = null;
        saveCart([]);
        router.push(`/tracking/${order.id}`);
      }
    } catch (err: unknown) {
      if (!isTemporaryApiFailure(err)) setQuote(null);
      setError(messageOf(err, "Checkout failed."));
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="Almost there"
        title="Checkout"
        subtitle="Choose how you would like to receive your order and how you will pay. You will confirm the final total before the order is placed."
        back={{ href: "/cart", label: "Back to bag" }}
      />

      <OrderProgress current="checkout" />

      <form onSubmit={submit} className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <fieldset disabled={busy} className="m-0 grid min-w-0 gap-5 border-0 p-0">
          <section className="panel" aria-labelledby="fulfillment-heading">
            <h2 id="fulfillment-heading" className="panel-title"><span className="step-num" aria-hidden="true">1</span> How would you like your order?</h2>
            <div className="choice-grid" role="radiogroup" aria-labelledby="fulfillment-heading">
              {FULFILLMENT_OPTIONS.map((option) => {
                const disabled = option.value === "delivery" && (!featuresReady || !deliveryEnabled);
                return (
                  <label className="choice-card" key={option.value}>
                    <input
                      type="radio"
                      name="fulfillment"
                      value={option.value}
                      checked={fulfillment === option.value}
                      disabled={disabled}
                      onChange={() => chooseFulfillment(option.value)}
                    />
                    <span className="choice-icon" aria-hidden="true"><AppIcon name={option.icon} /></span>
                    <span>
                      <span className="choice-title">{option.title}</span>
                      <span className="choice-desc">{option.desc}</span>
                    </span>
                    <span className="choice-check" aria-hidden="true">✓</span>
                  </label>
                );
              })}
            </div>
            {!featuresReady && (
              <p role="status" className="loading-row mt-3"><span className="spinner" aria-hidden="true" />Checking available fulfillment options…</p>
            )}
            {featureError && <div className="mt-3 grid justify-items-start gap-2">
              <Alert>{featureError}</Alert>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setFeatureError(""); setFeatureRetry((key) => key + 1); }}>Check options again</button>
            </div>}
            {featuresReady && !deliveryEnabled && !featureError && (
              <p className="field-hint mt-3">Pickup is currently available.</p>
            )}
            {featuresReady && deliveryEnabled && fulfillment === "delivery" && (
              <div className="mt-4">
                <label className="label" htmlFor="delivery-address">Delivery address</label>
                <input
                  id="delivery-address"
                  required
                  maxLength={500}
                  autoComplete="street-address"
                  placeholder="House, street, area, landmark"
                  className="mt-1"
                  value={address}
                  onChange={(event) => setAddress(event.target.value)}
                />
                <p className="field-hint mt-1">The delivery fee is worked out from the distance to this address.</p>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="payment-heading">
            <h2 id="payment-heading" className="panel-title"><span className="step-num" aria-hidden="true">2</span> How will you pay?</h2>
            <div className="choice-grid" role="radiogroup" aria-labelledby="payment-heading">
              {paymentOptions.map((option) => (
                <label className="choice-card" key={option.value}>
                  <input
                    type="radio"
                    name="payment"
                    value={option.value}
                    checked={method === option.value}
                    onChange={() => setMethod(option.value)}
                  />
                    <span className="choice-icon" aria-hidden="true"><AppIcon name={option.icon} /></span>
                  <span>
                    <span className="choice-title">{option.title}</span>
                    <span className="choice-desc">{option.desc}</span>
                  </span>
                  <span className="choice-check" aria-hidden="true">✓</span>
                </label>
              ))}
            </div>
            <p className="field-hint mt-3">Staff confirm cash payments at handover.</p>
          </section>
          <section className="panel" aria-labelledby="instructions-heading">
            <h2 id="instructions-heading" className="panel-title">Kitchen instructions</h2>
            <label className="label" htmlFor="kitchen-instructions">Special instructions (optional)</label>
            <textarea id="kitchen-instructions" className="mt-1" maxLength={500} rows={3} placeholder="e.g. Pack the chutney separately"
              value={instructions} onChange={(event) => setInstructions(event.target.value)} />
          </section>
        </fieldset>

        <aside className="panel lg:sticky lg:top-24" aria-label="Order summary">
          <h2 className="panel-title">Order summary</h2>
          <ul className="summary-mini-list">
            {cart.map((item, index) => (
              <li key={`${item.food.id}-${index}`}>
                <span>
                  <span className="mini-qty">{item.quantity}×</span> {item.food.name}
                  <span className="block text-xs text-muted">
                    {portionLabel(item.portion_size)} portion
                    {(item.food.customizations ?? []).some((option) => item.customization_ids.includes(option.id))
                      ? ` · ${(item.food.customizations ?? []).filter((option) => item.customization_ids.includes(option.id)).map((option) => option.name).join(", ")}`
                      : ""}
                  </span>
                </span>
                <span className="whitespace-nowrap">{money(lineTotal(item))}</span>
              </li>
            ))}
          </ul>

          {totals ? (
            <dl className="m-0">
              <div className="summary-row"><dt>Dishes</dt><dd>{money(totals.subtotal_cents - totals.customization_cents)}</dd></div>
              <div className="summary-row"><dt>Customizations</dt><dd>{money(totals.customization_cents)}</dd></div>
              <div className="summary-row"><dt>Tax</dt><dd>{money(totals.tax_cents)}</dd></div>
              <div className="summary-row"><dt>Delivery fee</dt><dd>{totals.delivery_fee_cents > 0 ? money(totals.delivery_fee_cents) : "None"}</dd></div>
              <div className="summary-row total"><dt>Total</dt><dd>{money(totals.total_cents)}</dd></div>
            </dl>
          ) : (
            <>
              <div className="summary-row">
                <span>Bag subtotal</span>
                <span>{money(bagSubtotal)}</span>
              </div>
              <p className="field-hint mt-1">Tax and any delivery fee are added once you review the total.</p>
            </>
          )}

          {error && <div className="mt-4"><Alert>{error}</Alert></div>}
          {totals && !error && (
            <div className="mt-4"><Notice>Total confirmed for {fulfillment === "pickup" ? "pickup" : "delivery"}. Place your order when ready.</Notice></div>
          )}

          <button type="submit" className="btn btn-primary btn-lg btn-block mt-4" disabled={busy}>
            {busy
              ? <><span className="spinner" aria-hidden="true" /> Please wait…</>
              : totals ? <>Place order · {money(totals.total_cents)}</> : <>Review order total →</>}
          </button>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <Link className="link text-sm" href="/cart">Edit bag</Link>
            <Link className="link-quiet text-sm" href="/support">Need help?</Link>
          </div>
          {totals && (
            <p className="field-hint mt-2">Changing your options or bag recalculates the total before the order can be placed.</p>
          )}
        </aside>
      </form>
    </main>
  );
}
