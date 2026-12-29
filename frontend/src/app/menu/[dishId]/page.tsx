"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { dishPhoto } from "@/lib/dish-photos";
import { useParams } from "next/navigation";
import { api, messageOf, type Food } from "@/lib/api";
import { money, addCartItem } from "@/lib/shop";
import { AppIcon, Alert, Notice, PageHeader } from "@/components/ui";
import { AppDialog } from "@/components/app-dialog";
import { DishConfiguration, QuantityControl } from "@/components/menu-card";
import { useId } from "react";

function DishDetailPageContent() {
  const { dishId } = useParams<{ dishId: string }>();
  const titleId = useId();
  const [food, setFood] = useState<Food | null>(null);
  const [error, setError] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [quantity, setQuantity] = useState<number>(1);
  const [portion, setPortion] = useState<"regular" | "large" | "family">("regular");
  const [selectedOptionIds, setSelectedOptionIds] = useState<string[]>([]);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    let active = true;
    api.getFood(dishId).then((data) => { if (active) setFood(data); })
      .catch((err: unknown) => { if (active) setError(messageOf(err, "Could not load this dish.")); });
    return () => { active = false; };
  }, [dishId]);

  const options = food?.customizations ?? [];
  const required = options.filter((option) => option.is_required);
  const effectiveSelection = selectedOptionIds.length > 0 ? selectedOptionIds : required.map((option) => option.id);
  const selected = options.filter((option) => option.is_required || effectiveSelection.includes(option.id));
  const unitPrice = food ? food.price + selected.reduce((sum, option) => sum + option.price_delta, 0) : 0;

  function toggleOption(optionId: string, checked: boolean) {
    setSelectedOptionIds((previous: Array<string>) => checked
      ? [...previous, optionId]
      : previous.filter((id) => id !== optionId));
  }

  function addToBag() {
    if (!food) return;
    const item = { food, quantity, portion_size: portion, customization_ids: selected.map((o) => o.id) };
    const result = addCartItem(item);
    if (result === true) {
      setAdded(true);
      setTimeout(() => setAdded(false), 1500);
      setDialogOpen(false);
    } else if (typeof result === "string") {
      setError(result);
    }
  }

  if (!food && !error) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader title="Dish" />
        <p role="status" className="loading-row mb-4"><span className="spinner" aria-hidden="true" />Loading dish…</p>
      </main>
    );
  }

  if (error || !food) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader title="Dish not found" />
        <div className="panel">
          <Alert>{error || "This dish is no longer available."}</Alert>
          <Link className="btn btn-primary" href="/menu">Browse the menu</Link>
        </div>
      </main>
    );
  }

  const cookMinutes = Math.ceil(food.cook_seconds / 60);

  return (
    <main className="page-shell page-shell-narrow">
      <PageHeader
        title={food.name}
        back={{ href: "/menu", label: "Back to menu" }}
        actions={
          <>
            {added && <span className="field-hint">Added to your bag.</span>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setDialogOpen(true)}>
              Customize & add to bag
            </button>
          </>
        }
      />

      {error && <div className="mb-4"><Alert>{error}</Alert></div>}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] lg:items-start">
        <section className="panel">
          <div className="dish-visual" data-tone={dishVisualTone(food.name)}>
            {dishPhoto(food.name, food.image_url) ? (
              <Image src={dishPhoto(food.name, food.image_url)!} alt={food.name} className="object-cover w-full h-full" fill sizes="(max-width: 720px) 96vw, (max-width: 1248px) 55vw, 720px" />
            ) : (
              <span className="dish-plate-art"><span /></span>
            )}
          </div>
          <div className="mt-5 grid gap-3">
            <div>
              <p className="m-0 text-sm font-semibold text-muted uppercase tracking-wider">Menu</p>
              <h1 className="m-0 mt-1 text-3xl font-extrabold tracking-tight">{food.name}</h1>
            </div>
            <span className="text-2xl font-extrabold">{money(food.price)}</span>
          </div>
          {food.description && (
            <div className="mt-4">
              <p className="m-0 text-sm text-muted">{food.description}</p>
            </div>
          )}
          <div className="mt-4 flex items-center gap-3">
            <AppIcon name="clock" className="text-muted" />
            <span className="text-sm font-semibold text-muted">About {cookMinutes} min cooking time</span>
          </div>
          {!food.is_available && (
            <div className="mt-3"><Notice tone="amber">Unavailable right now</Notice></div>
          )}
        </section>

        <aside className="panel lg:sticky lg:top-24" aria-label="Order this dish">
          <h2 className="panel-title">Order {food.name}</h2>
          {!food.is_available && (
            <div className="mb-4"><Notice tone="amber">This dish is unavailable and cannot be ordered.</Notice></div>
          )}
          <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); addToBag(); }}>
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <label className="label">Quantity</label>
                <QuantityControl name={food.name} quantity={quantity} onChange={setQuantity} />
              </div>
              <div>
                <label className="label">Portion</label>
                <select value={portion} onChange={(event) => setPortion(event.target.value as "regular" | "large" | "family")} className="input">
                  <option value="regular">Regular</option>
                  <option value="large">Large</option>
                  <option value="family">Family</option>
                </select>
              </div>
            </div>
            {options.length > 0 && (
              <>
                <div className="border-t border-[var(--line)] pt-3">
                  <p className="menu-option-label">Extras</p>
                  <div className="check-pills">
                    {options.map((option) => {
                      const isChecked = option.is_required || selectedOptionIds.includes(option.id);
                      return (
                        <label className="check-pill" key={option.id}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            disabled={option.is_required}
                            readOnly={option.is_required}
                            onChange={(event) => toggleOption(option.id, event.target.checked)}
                          />
                          {option.name}
                          {option.is_required && <small className="pill-req">Included</small>}
                          {option.price_delta !== 0 && (
                            <span className="pill-price">{option.price_delta > 0 ? "+" : "−"}{money(Math.abs(option.price_delta))}</span>
                          )}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </>
            )}
            <div className="mt-4 border-t border-[var(--line)] pt-3">
              <div className="summary-row"><span>Unit price</span><span>{money(unitPrice)}</span></div>
              <div className="summary-row total"><span>Total</span><span>{money(unitPrice * quantity)}</span></div>
            </div>
            <button
              type="submit"
              className={`btn btn-primary btn-lg btn-block ${!food.is_available ? "btn-disabled" : ""}`}
              disabled={!food.is_available}
            >
              {food.is_available ? `Add ${quantity} × ${food.name} to bag` : "Unavailable"}
            </button>
          </form>
        </aside>
      </div>

      {dialogOpen && (
        <AppDialog titleId={titleId} onClose={() => setDialogOpen(false)}>
          <div className="dialog-content">
            <div className="dialog-heading">
              <h2 id={titleId}>{food.name}</h2>
              <form method="dialog"><button className="toast-dismiss" aria-label="Close dish details" autoFocus>×</button></form>
            </div>
            {food.description && <p className="menu-desc">{food.description}</p>}
            <DishConfiguration food={food} submit="Add to bag" onSave={(item) => {
              setQuantity(item.quantity);
              setPortion(item.portion_size);
              setSelectedOptionIds(item.customization_ids);
              setDialogOpen(false);
              addToBag();
            }} />
          </div>
        </AppDialog>
      )}
    </main>
  );
}

export default function DishDetailPage() {
  return (
    <Suspense fallback={
      <main className="page-shell page-shell-narrow">
        <PageHeader title="Dish" />
        <p role="status" className="loading-row mb-4"><span className="spinner" aria-hidden="true" />Loading dish…</p>
      </main>
    }>
      <DishDetailPageContent />
    </Suspense>
  );
}

function dishVisualTone(name: string) {
  const normalized = name.toLowerCase();
  const patterns: Array<[RegExp, string]> = [
    [/karahi|curry|kebab|tikka|handi|qorma|nihari|seekh/, "amber"],
    [/biryani|rice|pulao|palaw/, "green"],
    [/naan|roti|paratha|bread|kulcha/, "cream"],
    [/chai|tea|coffee|qahwa/, "amber"],
    [/lassi|milk|drink|soda|juice|shake/, "blue"],
    [/samosa|pakora|snack|roll|fries|chaat/, "rose"],
    [/sweet|dessert|kheer|gulab|halwa/, "rose"],
    [/salad|raita/, "green"],
  ];
  const match = patterns.find(([pattern]) => pattern.test(normalized));
  return match ? match[1] : "cream";
}
