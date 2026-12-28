"use client";

import { useConfirm } from "@/components/confirm-dialog";

import Link from "next/link";
import { portionLabel } from "@/lib/format";
import { lineTotal, money, saveCart, useCart, useUser, type CartItem } from "@/lib/shop";
import { AppIcon, DishVisual, EmptyState, LoadingBlock, Notice, PageHeader } from "@/components/ui";

function unitPrice(item: CartItem) {
  return item.food.price + (item.food.customizations ?? [])
    .filter((option) => item.customization_ids.includes(option.id))
    .reduce((sum, option) => sum + option.price_delta, 0);
}

export default function CartPage() {
  const confirm = useConfirm();
  const cart = useCart();
  const user = useUser();

  function changeQuantity(index: number, quantity: number) {
    if (!cart) return;
    const clamped = Math.min(20, Math.max(1, quantity));
    saveCart(cart.map((line, position) => position === index ? { ...line, quantity: clamped } : line));
  }

  function remove(index: number) {
    if (!cart) return;
    saveCart(cart.filter((_, position) => position !== index));
  }

  async function clearBag() {
    if (await confirm({ title: "Clear your bag?", description: "All items will be removed.", confirmLabel: "Clear bag", destructive: true })) saveCart([]);
  }

  const itemCount = cart?.reduce((total, item) => total + item.quantity, 0) ?? 0;
  const subtotal = cart?.reduce((total, item) => total + lineTotal(item), 0) ?? 0;
  const isStaff = user && user.role !== "customer";

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="Your order"
        title="Your bag"
        subtitle="Check your dishes, adjust quantities, and head to checkout when everything looks right."
        back={{ href: "/", label: "Continue browsing" }}
        actions={cart?.length ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={clearBag}>Clear bag</button>
        ) : undefined}
      />

      {!cart && <LoadingBlock label="Loading your bag…" />}

      {cart?.length === 0 && (
        <EmptyState icon="dish" title="Your bag is waiting for something good">
          <p>Browse the menu, pick your favourites, and they will show up here.</p>
          <Link className="btn btn-primary" href="/">Browse the menu</Link>
        </EmptyState>
      )}

      {!!cart?.length && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
          <section className="panel" aria-label="Items in your bag">
            <h2 className="panel-title">
              Dishes
              <span className="badge" data-tone="green">{itemCount} {itemCount === 1 ? "item" : "items"}</span>
            </h2>
            {cart.map((item, index) => {
              const selected = (item.food.customizations ?? []).filter((option) => item.customization_ids.includes(option.id));
              return (
                <div className="cart-line" key={`${item.food.id}-${item.portion_size}-${item.customization_ids.join("-")}-${index}`}>
                  <div className="cart-line-main">
                    <DishVisual name={item.food.name} size="sm" />
                    <div className="min-w-0">
                      <p className="cart-line-title">{item.food.name}</p>
                      <div className="cart-line-metas">
                        <span className="mini-tag">{portionLabel(item.portion_size)} portion</span>
                        {selected.map((option) => (
                          <span className="mini-tag" key={option.id}>
                            {option.name}{option.price_delta ? ` · +${money(option.price_delta)}` : ""}
                          </span>
                        ))}
                      </div>
                      <p className="muted-sm mt-1">{money(unitPrice(item))} each</p>
                    </div>
                  </div>
                  <div className="qty" role="group" aria-label={`Quantity for ${item.food.name}`}>
                    <button
                      type="button"
                      aria-label={`Decrease ${item.food.name} quantity`}
                      disabled={item.quantity <= 1}
                      onClick={() => changeQuantity(index, item.quantity - 1)}
                    >
                      −
                    </button>
                    <span aria-live="polite" aria-label={`${item.quantity} in bag`}>{item.quantity}</span>
                    <button
                      type="button"
                      aria-label={`Increase ${item.food.name} quantity`}
                      disabled={item.quantity >= 20}
                      onClick={() => changeQuantity(index, item.quantity + 1)}
                    >
                      +
                    </button>
                  </div>
                  <span className="cart-line-price">{money(lineTotal(item))}</span>
                  <button
                    type="button"
                    className="remove-btn"
                    aria-label={`Remove ${item.food.name} from bag`}
                    title="Remove from bag"
                    onClick={() => remove(index)}
                  >
                    ×
                  </button>
                </div>
              );
            })}
            <p className="muted-sm mt-4 border-t border-dashed border-[var(--line)] pt-4">
              Max 20 of the same dish per line, up to 50 lines. <Link className="link" href="/">Add another dish</Link>
            </p>
          </section>

          <aside className="panel lg:sticky lg:top-24" aria-label="Order summary">
            <h2 className="panel-title">Order summary</h2>
            <ul className="summary-mini-list">
              {cart.map((item, index) => (
                <li key={`${item.food.id}-${index}`}>
                  <span><span className="mini-qty">{item.quantity}×</span> {item.food.name}</span>
                  <span>{money(lineTotal(item))}</span>
                </li>
              ))}
            </ul>
            <div className="summary-row">
              <span>Subtotal</span>
              <span>{money(subtotal)}</span>
            </div>
            <div className="summary-row">
              <span>Tax &amp; delivery</span>
              <span>Calculated at checkout</span>
            </div>
            <div className="summary-row total">
              <span>Subtotal now</span>
              <span>{money(subtotal)}</span>
            </div>

            <div className="mt-4 grid gap-2">
              {!user && (
                <>
                  <Notice tone="amber">Sign in with a customer account to place your order.</Notice>
                  <Link className="btn btn-primary btn-lg btn-block" href="/login?next=/checkout">Sign in to checkout</Link>
                </>
              )}
              {!user && <Link className="btn btn-secondary btn-block" href="/">Keep browsing</Link>}
              {user?.role === "customer" && (
                <Link className="btn btn-primary btn-lg btn-block" href="/checkout">Proceed to checkout →</Link>
              )}
              {isStaff && (
                <Notice tone="amber">You are signed in as staff. Sign out and use a customer account to place an order.</Notice>
              )}
            </div>
            {user?.role === "customer" && (
              <p className="muted-sm mt-3"><AppIcon name="cash" /> Cash only — pay at pickup or on delivery. You will review the exact total, including tax, before placing the order.</p>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
