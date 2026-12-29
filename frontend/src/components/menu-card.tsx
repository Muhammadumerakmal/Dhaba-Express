"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { AppDialog } from "@/components/app-dialog";
import { useToast } from "@/components/toast";
import { AppIcon, DishVisual, Notice } from "@/components/ui";
import type { Food, Portion } from "@/lib/api";
import { portionLabel } from "@/lib/format";
import { addCartItem, lineTotal, money, type CartItem } from "@/lib/shop";

const PORTIONS: Portion[] = ["regular", "large", "family"];

export function QuantityControl({ name, quantity, onChange }: {
  name: string;
  quantity: number;
  onChange: (quantity: number) => void;
}) {
  return <div className="qty" role="group" aria-label={`Quantity for ${name}`}>
    <button type="button" aria-label={`Decrease ${name} quantity`} disabled={quantity <= 1}
      onClick={() => onChange(quantity - 1)}>−</button>
    <span aria-live="polite">{quantity}</span>
    <button type="button" aria-label={`Increase ${name} quantity`} disabled={quantity >= 20}
      onClick={() => onChange(quantity + 1)}>+</button>
  </div>;
}

export function DishConfiguration({ food, initial, submit, onSave }: {
  food: Food;
  initial?: CartItem;
  submit: string;
  onSave: (item: CartItem) => string | void;
}) {
  const id = useId();
  const [portion, setPortion] = useState<Portion>(initial?.portion_size ?? "regular");
  const [quantity, setQuantity] = useState(initial?.quantity ?? 1);
  const [optional, setOptional] = useState(initial?.customization_ids ?? []);
  const [error, setError] = useState("");
  const options = food.customizations ?? [];
  const selected = options.filter((option) => option.is_required || optional.includes(option.id));
  const item = { food, quantity, portion_size: portion, customization_ids: selected.map((option) => option.id) };

  return <form className="dish-options" onSubmit={(event) => {
    event.preventDefault();
    setError(onSave(item) ?? "");
  }}>
    <fieldset>
      <legend>Portion</legend>
      <div className="seg portion-options">
        {PORTIONS.map((value) => <label key={value}>
          <input type="radio" name={`portion-${id}`} checked={portion === value}
            onChange={() => setPortion(value)} />
          <span>{portionLabel(value)}</span>
        </label>)}
      </div>
    </fieldset>
    {options.length > 0 && <fieldset>
      <legend>Extras</legend>
      <div className="check-pills">
        {options.map((option) => <label className="check-pill" key={option.id}>
          <input type="checkbox" checked={option.is_required || optional.includes(option.id)}
            disabled={option.is_required} onChange={(event) => {
              const checked = event.target.checked;
              setOptional((items) => checked ? [...items, option.id] : items.filter((item) => item !== option.id));
            }} />
          {option.name}{option.is_required && <small>Included</small>}
          {option.price_delta !== 0 && <span className="pill-price">{option.price_delta > 0 ? "+" : "−"}{money(Math.abs(option.price_delta))}</span>}
        </label>)}
      </div>
    </fieldset>}
    <div className="dish-buy">
      <QuantityControl name={food.name} quantity={quantity} onChange={setQuantity} />
      <button className="btn btn-primary" type="submit">{submit} · {money(lineTotal(item))}</button>
    </div>
    {error && <p role="alert">{error}</p>}
  </form>;
}

export function MenuCard({ food, categoryName, standalone = false }: {
  food: Food;
  categoryName?: string;
  standalone?: boolean;
}) {
  const titleId = useId();
  const [dialogOpen, setDialogOpen] = useState(false);
  const toast = useToast();
  const href = `/menu/${food.id}`;
  const startPrice = food.price + (food.customizations ?? [])
    .filter((option) => option.is_required).reduce((total, option) => total + option.price_delta, 0);
  const cookMinutes = Math.ceil(food.cook_seconds / 60);

  function add(item: CartItem) {
    if (!addCartItem(item)) return "Your bag can hold up to 20 per selection and 50 distinct selections. Adjust your bag to add more.";
    setDialogOpen(false);
    toast({ id: "bag", tone: "success", message: `Added ${item.quantity} × ${food.name} to your bag.` });
  }

  return <article className={`menu-card${standalone ? " menu-card-detail" : ""}`}>
    {standalone ? <DishVisual name={food.name} imageUrl={food.image_url} /> :
      <Link href={href} className="menu-image-link" aria-label={`View ${food.name} details`}>
        <DishVisual name={food.name} imageUrl={food.image_url} />
      </Link>}
    <div className="menu-card-body">
      <div className="menu-card-head">
        <div>
          {categoryName && <p className="menu-category">{categoryName}</p>}
          {!standalone && <h3 className="menu-card-name"><Link href={href}>{food.name}</Link></h3>}
        </div>
        <span className="menu-price"><small>From</small>{money(startPrice)}</span>
      </div>
      {food.description && <p className="menu-desc">{food.description}</p>}
      {food.is_available && cookMinutes > 0 && <p className="dish-estimate">
        <AppIcon name="clock" /> About {cookMinutes} min cooking time
      </p>}
      {!food.is_available ? <Notice tone="amber">Unavailable right now</Notice> : standalone
        ? <DishConfiguration food={food} submit="Add to bag" onSave={add} />
        : <button type="button" className="btn btn-secondary menu-configure" aria-label={`Customize ${food.name}`}
          onClick={() => setDialogOpen(true)}>Choose your extras <span aria-hidden="true">↗</span></button>}
    </div>
    {dialogOpen && <AppDialog titleId={titleId} onClose={() => setDialogOpen(false)}>
      <div className="dialog-content">
        <div className="dialog-heading">
          <h2 id={titleId}>{food.name}</h2>
          <form method="dialog"><button className="toast-dismiss" aria-label="Close dish details" autoFocus>×</button></form>
        </div>
        {food.description && <p className="menu-desc">{food.description}</p>}
        <DishConfiguration food={food} submit="Add to bag" onSave={add} />
        <Link className="link justify-self-start" href={href} onClick={() => setDialogOpen(false)}>View dish page</Link>
      </div>
    </AppDialog>}
  </article>;
}
