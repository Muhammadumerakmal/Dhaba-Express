"use client";

import { useConfirm } from "@/components/confirm-dialog";

import { useCallback, useState, type FormEvent } from "react";
import { api, type Category, type Customization, type Food, type Ingredient, type Recipe } from "@/lib/api";
import { money } from "@/lib/shop";
import { StatusBadge } from "@/components/ui";
import { boxClass, buttonClass, Feedback, Field, formValues, inputClass, usePanel } from "./panel";

async function loadMenu() {
  const [categories, foods, features] = await Promise.all([api.adminCategories(), api.adminFoods(), api.publicFeatures()]);
  return { categories, foods, imageUploads: Boolean(features.image_uploads_enabled) };
}

const foodsOnly = async () => ({ categories: [] as Category[], foods: await api.adminFoods(), imageUploads: false });

export function MenuPanel({ mode = "menu" }: { mode?: "menu" | "availability" | "customizations" }) {
  const confirm = useConfirm();
  const panel = usePanel(mode === "menu" ? loadMenu : foodsOnly);
  const [search, setSearch] = useState("");
  const { data, busy, run } = panel;
  const query = search.trim().toLowerCase();
  const matchingFoods = data?.foods.filter((food) => food.name.toLowerCase().includes(query)) ?? [];
  const dishAction = mode === "availability" ? "Edit price and availability"
    : mode === "customizations" ? "Manage options" : "Edit dish";

  function saveCategory(event: FormEvent<HTMLFormElement>, id?: string) {
    const form = event.currentTarget;
    const values = formValues(event);
    void run(() => api.saveCategory({
      name: String(values.get("name")).trim(),
      description: String(values.get("description")).trim() || null,
      is_active: values.has("active"),
    }, id)).then((ok) => { if (ok && !id) form.reset(); });
  }

  function saveFood(event: FormEvent<HTMLFormElement>, id?: string) {
    const form = event.currentTarget;
    const values = formValues(event);
    const price = Math.round(Number(values.get("price")) * 100);
    if (mode === "availability" && id) {
      void run(() => api.updateFoodAvailability(id, price, values.has("available")));
      return;
    }
    void run(() => api.saveFood({
      name: String(values.get("name")).trim(),
      description: String(values.get("description")).trim() || null,
      category_id: String(values.get("category")),
      price,
      cook_seconds: Number(values.get("seconds")),
      is_available: values.has("available"),
    }, id)).then((ok) => { if (ok && !id) form.reset(); });
  }

  function saveOption(event: FormEvent<HTMLFormElement>, foodId: string, optionId?: string) {
    const form = event.currentTarget;
    const values = formValues(event);
    void run(() => api.saveOption(foodId, {
      name: String(values.get("name")).trim(), price_delta: Math.round(Number(values.get("price")) * 100),
      is_required: values.has("required"), is_active: values.has("active"),
    }, optionId)).then((ok) => { if (ok && !optionId) form.reset(); });
  }

  function saveImage(event: FormEvent<HTMLFormElement>, foodId: string) {
    const form = event.currentTarget;
    const file = formValues(event).get("image");
    if (!(file instanceof File) || !file.size) return;
    void run(() => api.uploadFoodImage(foodId, file), "Dish photo saved.").then((ok) => { if (ok) form.reset(); });
  }

  return (
    <div className="grid gap-5">
      <Feedback {...panel} loading={!data} />
      {data && (
        <>
          {mode === "menu" && <section className={boxClass} aria-labelledby="menu-categories-heading">
            <h2 id="menu-categories-heading" className="panel-title">
              Categories <span className="badge" data-tone="neutral">{data.categories.length}</span>
            </h2>
            <div className="subpanel mb-4">
              <p className="menu-option-label">Add a category</p>
              <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto_auto]" onSubmit={saveCategory}>
                <CategoryFields />
                <button disabled={busy} className={buttonClass}>Add category</button>
              </form>
            </div>
            {!data.categories.length && <p className="muted-sm m-0">No categories yet — add the first one above.</p>}
            {data.categories.map((category) => (
              <details key={category.id} className="admin-item">
                <summary>
                  <span>{category.name}</span>
                  {!category.is_active && <StatusBadge tone="neutral">Inactive</StatusBadge>}
                </summary>
                <form
                  key={JSON.stringify(category)}
                  className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto_auto]"
                  onSubmit={(event) => saveCategory(event, category.id)}
                >
                  <CategoryFields category={category} />
                  <button disabled={busy} className={buttonClass}>Save category</button>
                </form>
              </details>
            ))}
          </section>}

          <section className={boxClass} aria-labelledby="menu-dishes-heading">
            <h2 id="menu-dishes-heading" className="panel-title">
              Dishes <span className="badge" data-tone="neutral">{data.foods.length}</span>
            </h2>
            {mode === "menu" && (data.categories.length > 0 ? (
              <div className="subpanel mb-4">
                <p className="menu-option-label">Add a dish</p>
                <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={saveFood}>
                  <FoodFields categories={data.categories} />
                  <button disabled={busy} className={buttonClass}>Add dish</button>
                </form>
              </div>
            ) : (
              <p className="muted-sm m-0">Add a category before creating a dish.</p>
            ))}
            {!!data.foods.length && <div className="mb-3">
              <Field label="Search dishes"><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} /></Field>
            </div>}
            {!data.foods.length && <p className="muted-sm m-0">No dishes have been added.</p>}
            {!!data.foods.length && !matchingFoods.length && <p className="muted-sm">No dishes match this search.</p>}
            {matchingFoods.map((food) => food.is_soft_deleted ? (
              <div key={food.id} className="admin-item admin-item-heading">
                <span>{food.name}</span>
                <span className="text-sm font-semibold text-muted">{money(food.price)}</span>
                <StatusBadge tone="neutral">Archived</StatusBadge>
              </div>
            ) : (
              <details key={food.id} className="admin-item">
                <summary>
                  <span>{food.name}</span>
                  <span className="text-sm font-semibold text-muted">{money(food.price)}</span>
                  {!food.is_available && <StatusBadge tone="amber">Unavailable</StatusBadge>}
                  <span className="admin-item-action">{dishAction}</span>
                </summary>
                <div className="subpanel grid gap-4">
                  {mode !== "customizations" && <form
                    key={JSON.stringify(food)}
                    className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3"
                    onSubmit={(event) => saveFood(event, food.id)}
                  >
                    <FoodFields food={food} categories={data.categories} operational={mode === "availability"} />
                    <button disabled={busy} className={buttonClass}>Save dish</button>
                  </form>}

                  {mode === "menu" && data.imageUploads && <form className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]"
                    onSubmit={(event) => saveImage(event, food.id)}>
                    <Field label="Dish photo"><input name="image" type="file" required accept="image/jpeg,image/png,image/webp" /></Field>
                    <button disabled={busy} className={buttonClass}>{food.image_url ? "Replace photo" : "Upload photo"}</button>
                  </form>}

                  {mode === "menu" && <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dashed border-[var(--line)] pt-3">
                    <p className="field-hint">Changes go live on the storefront right away. Archiving hides the dish without deleting order history.</p>
                    <button
                      type="button"
                      disabled={busy}
                      className="btn btn-danger btn-sm"
                      onClick={async () => {
                        if (await confirm({ title: `Archive ${food.name}?`, description: "Customers will no longer see this dish on the menu.", confirmLabel: "Archive dish", destructive: true })) {
                          void run(() => api.deactivateFood(food.id), "Dish archived.");
                        }
                      }}
                    >
                      Archive dish
                    </button>
                  </div>}

                  {mode === "customizations" && <div className="grid gap-3 border-t border-dashed border-[var(--line)] pt-3">
                    <h3 className="m-0 text-sm font-extrabold tracking-tight">Customizations</h3>
                    {food.customizations.length === 0 && (
                      <p className="field-hint">No customization options yet — add one below. Required options are pre-selected for customers.</p>
                    )}
                    {food.customizations.map((option) => (
                      <form
                        key={JSON.stringify(option)}
                        className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5"
                        onSubmit={(event) => saveOption(event, food.id, option.id)}
                      >
                        <OptionFields option={option} />
                        <button disabled={busy} className={buttonClass}>Save option</button>
                      </form>
                    ))}
                    <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5" onSubmit={(event) => saveOption(event, food.id)}>
                      <OptionFields />
                      <button disabled={busy} className={buttonClass}>Add option</button>
                    </form>
                  </div>}
                </div>
              </details>
            ))}
          </section>
        </>
      )}
    </div>
  );
}

function CategoryFields({ category }: { category?: Category }) {
  return (
    <>
      <Field label="Name"><input className={inputClass} name="name" required maxLength={50} defaultValue={category?.name} /></Field>
      <Field label="Description"><input className={inputClass} name="description" maxLength={500} defaultValue={category?.description ?? ""} /></Field>
      <label className="check-row"><input name="active" type="checkbox" defaultChecked={category?.is_active ?? true} />Active</label>
    </>
  );
}

function FoodFields({ categories, food, operational }: { categories: Category[]; food?: Food; operational?: boolean }) {
  return (
    <>
      {!operational && <>
        <Field label="Dish name"><input className={inputClass} name="name" required maxLength={100} defaultValue={food?.name} /></Field>
        <Field label="Category"><select className={inputClass} name="category" defaultValue={food?.category_id}>
          {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
        </select></Field>
        <Field label="Description"><input className={inputClass} name="description" maxLength={500} defaultValue={food?.description ?? ""} /></Field>
        <Field label="Cooking time (seconds)"><input className={inputClass} name="seconds" type="number" min="0" step="any" required defaultValue={food?.cook_seconds} /></Field>
      </>}
      <Field label="Price (PKR)"><input className={inputClass} name="price" type="number" min="0.01" step="0.01" required defaultValue={food ? food.price / 100 : undefined} /></Field>
      <label className="check-row"><input name="available" type="checkbox" defaultChecked={food?.is_available ?? true} />Available</label>
    </>
  );
}

function OptionFields({ option }: { option?: Customization }) {
  return (
    <>
      <Field label="Option name"><input className={inputClass} name="name" required maxLength={50} defaultValue={option?.name} /></Field>
      <Field label="Additional price (PKR)"><input className={inputClass} name="price" type="number" step="0.01" required defaultValue={option ? option.price_delta / 100 : 0} /></Field>
      <label className="check-row"><input name="required" type="checkbox" defaultChecked={option?.is_required ?? false} />Required</label>
      {option && <label className="check-row"><input name="active" type="checkbox" defaultChecked={option.is_active} />Active</label>}
    </>
  );
}

async function loadInventory() {
  const [ingredients, foods] = await Promise.all([api.getIngredients(), api.adminFoods()]);
  return { ingredients, foods: foods.filter((food) => !food.is_soft_deleted) };
}

const ingredientsOnly = async () => ({ ingredients: await api.getIngredients(), foods: [] as Food[] });

export function InventoryPanel({ mode }: { mode: "inventory" | "recipes" }) {
  const panel = usePanel(mode === "inventory" ? ingredientsOnly : loadInventory);
  const [foodId, setFoodId] = useState("");
  const { data, busy, run } = panel;

  function saveIngredient(event: FormEvent<HTMLFormElement>, id?: string) {
    const form = event.currentTarget;
    const values = formValues(event);
    const stock = {
      name: String(values.get("name")).trim(), unit: String(values.get("unit")).trim(),
      current_stock: Number(values.get("stock")), minimum_stock: Number(values.get("minimum")), is_active: values.has("active"),
    };
    void run(() => id ? api.updateIngredient(id, stock) : api.createIngredient(stock))
      .then((ok) => { if (ok && !id) form.reset(); });
  }

  return (
    <div className="grid gap-5">
      <Feedback {...panel} loading={!data} />
      {data && (
        <>
          {mode === "inventory" && <section className={boxClass} aria-labelledby="ingredients-heading">
            <h2 id="ingredients-heading" className="panel-title">
              Ingredients <span className="badge" data-tone="neutral">{data.ingredients.length}</span>
            </h2>
            <div className="subpanel mb-4">
              <p className="menu-option-label">Add an ingredient</p>
              <form className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-3" onSubmit={saveIngredient}>
                <Field label="Ingredient name"><input className={inputClass} name="name" required maxLength={50} /></Field>
                <Field label="Unit"><input className={inputClass} name="unit" required maxLength={20} placeholder="g, ml, pcs" /></Field>
                <StockFields />
                <button disabled={busy} className={buttonClass}>Add ingredient</button>
              </form>
            </div>
            {data.ingredients.length === 0 && <p className="muted-sm m-0">No ingredients yet — add the first one above.</p>}
            {data.ingredients.map((ingredient) => {
              const low = ingredient.is_active && ingredient.current_stock <= ingredient.minimum_stock;
              return (
                <details key={ingredient.id} className="admin-item">
                  <summary>
                    <span>{ingredient.name}</span>
                    <span className="text-sm font-semibold text-muted">
                      {ingredient.current_stock} {ingredient.unit}
                    </span>
                    {low && <StatusBadge tone="amber">Low stock</StatusBadge>}
                    {!ingredient.is_active && <StatusBadge tone="neutral">Inactive</StatusBadge>}
                  </summary>
                  <form
                    key={JSON.stringify(ingredient)}
                    className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-4"
                    onSubmit={(event) => saveIngredient(event, ingredient.id)}
                  >
                    <Field label="Ingredient name"><input className={inputClass} name="name" required maxLength={50} defaultValue={ingredient.name} /></Field>
                    <Field label="Unit"><input className={inputClass} name="unit" required maxLength={20} defaultValue={ingredient.unit} /></Field>
                    <StockFields ingredient={ingredient} />
                    <button disabled={busy} className={buttonClass}>Save ingredient</button>
                  </form>
                </details>
              );
            })}
          </section>}

          {mode === "recipes" && <section className={boxClass} aria-labelledby="recipes-heading">
            <h2 id="recipes-heading" className="panel-title">Recipes</h2>
            <p className="panel-sub">
              Ingredient quantities are reserved at checkout. Portion sizes scale the recipe quantities.
            </p>
            {data.foods.length === 0 || data.ingredients.length === 0 ? (
              <p className="muted-sm m-0">Add an ingredient and a dish to configure a recipe.</p>
            ) : (
              <div className="max-w-md">
                <Field label="Dish">
                  <select className={inputClass} value={foodId} onChange={(event) => setFoodId(event.target.value)}>
                    <option value="">Select a dish</option>
                    {data.foods.map((food) => <option key={food.id} value={food.id}>{food.name}</option>)}
                  </select>
                </Field>
              </div>
            )}
            {foodId && (
              <div className="mt-4">
                <RecipePanel key={foodId} foodId={foodId} ingredients={data.ingredients} />
              </div>
            )}
          </section>}
        </>
      )}
    </div>
  );
}

function StockFields({ ingredient }: { ingredient?: Ingredient }) {
  return (
    <>
      <Field label="Current stock"><input className={inputClass} name="stock" type="number" min="0" step="1" required defaultValue={ingredient?.current_stock ?? 0} /></Field>
      <Field label="Minimum stock"><input className={inputClass} name="minimum" type="number" min="0" step="1" required defaultValue={ingredient?.minimum_stock ?? 0} /></Field>
      <label className="check-row"><input name="active" type="checkbox" defaultChecked={ingredient?.is_active ?? true} />Active</label>
    </>
  );
}

function RecipePanel({ foodId, ingredients }: { foodId: string; ingredients: Ingredient[] }) {
  const load = useCallback(() => api.getRecipe(foodId), [foodId]);
  const panel = usePanel(load);
  return (
    <div className="grid gap-1">
      <Feedback {...panel} loading={!panel.data} />
      {panel.data && (
        <RecipeForm
          key={JSON.stringify(panel.data)}
          initial={panel.data}
          ingredients={ingredients}
          busy={panel.busy}
          save={(recipes) => panel.run(() => api.saveRecipe(foodId, recipes), "Recipe saved.")}
        />
      )}
    </div>
  );
}

function RecipeForm({ initial, ingredients, busy, save }: {
  initial: Recipe[]; ingredients: Ingredient[]; busy: boolean; save: (recipes: Recipe[]) => Promise<boolean>;
}) {
  const [rows, setRows] = useState(initial);
  function update(index: number, patch: Partial<Recipe>) {
    setRows((previous) => previous.map((row, position) => index === position ? { ...row, ...patch } : row));
  }
  return (
    <form className="grid gap-3" onSubmit={(event) => { event.preventDefault(); void save(rows); }}>
      {rows.length === 0 && (
        <p className="field-hint">No ingredients in this recipe yet — add the first row. Saving an empty recipe needs at least one row.</p>
      )}
      {rows.map((row, index) => (
        <div key={index} className="subpanel grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label="Ingredient">
            <select
              className={inputClass}
              value={row.ingredient_id}
              required
              onChange={(event) => update(index, { ingredient_id: event.target.value })}
            >
              <option value="">Select ingredient</option>
              {ingredients.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.unit})</option>)}
            </select>
          </Field>
          {([["Base quantity", "base_quantity", 1], ["Per portion increment", "adjust_per_portion", 0],
            ["Per customization", "adjust_per_customization", 0]] as const).map(([label, key, minimum]) => (
            <Field key={key} label={label}>
              <input
                className={inputClass}
                type="number"
                min={minimum}
                step="1"
                required
                value={row[key]}
                onChange={(event) => update(index, { [key]: Number(event.target.value) })}
              />
            </Field>
          ))}
          <button
            type="button"
            className="btn btn-danger btn-sm"
            aria-label={`Remove ingredient row ${index + 1}`}
            onClick={() => setRows((previous) => previous.filter((_, position) => position !== index))}
          >
            Remove
          </button>
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={busy || rows.length >= 100}
          onClick={() => setRows((previous) => [...previous, {
            ingredient_id: "", base_quantity: 1, adjust_per_portion: 0, adjust_per_customization: 0,
          }])}
        >
          ＋ Add ingredient row
        </button>
        <button disabled={busy || rows.length === 0} className={buttonClass}>
          {busy ? "Saving…" : "Save recipe"}
        </button>
      </div>
    </form>
  );
}
