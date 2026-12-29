"use client";

import { useEffect, useId, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { api, messageOf, type Category, type Food, type PublicReview } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { lineTotal, money, useCart, useUser } from "@/lib/shop";
import { roleHome } from "@/lib/workspaces";
import { Alert, AppIcon, EmptyState, Skeleton, Stars } from "@/components/ui";
import { MenuCard } from "@/components/menu-card";

type SortOrder = "menu" | "price-asc" | "price-desc" | "name";

export function Storefront({ menuOnly = false }: { menuOnly?: boolean }) {
  const user = useUser();
  const cart = useCart();
  const searchId = useId();
  const search = useRef<HTMLInputElement>(null);
  const [menu, setMenu] = useState<{ foods: Food[]; categories: Pick<Category, "id" | "name">[] } | null>(null);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortOrder>("menu");
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    Promise.all([api.getFoods({ available_only: false }), api.getCategories()])
      .then(([foods, categories]) => { if (active) setMenu({ foods, categories }); })
      .catch((cause: unknown) => { if (active) setError(messageOf(cause, "The menu could not be loaded.")); });
    return () => { active = false; };
  }, [retry]);

  const foods = menu?.foods ?? [];
  const categories = menu?.categories ?? [];
  const categoryNames = new Map(categories.map((group) => [group.id, group.name]));
  const cartCount = cart?.reduce((total, item) => total + item.quantity, 0) ?? 0;
  const term = query.trim().toLowerCase();
  const visible = menuOnly ? foods.filter((food) => (!category || food.category_id === category)
    && (!term || [food.name, food.description, categoryNames.get(food.category_id)]
      .some((value) => value?.toLowerCase().includes(term)))) : foods.filter((food) => food.is_available).slice(0, 3);

  if (sort === "price-asc") visible.sort((a, b) => a.price - b.price);
  if (sort === "price-desc") visible.sort((a, b) => b.price - a.price);
  if (sort === "name") visible.sort((a, b) => a.name.localeCompare(b.name));

  return <main className="storefront" data-has-bag={cartCount > 0}>
    <div className="page-shell page-shell-wide storefront-shell">
      {!menuOnly && <section className="storefront-hero" aria-labelledby="hero-title">
        <div className="hero-content">
          <p className="hero-kicker">Dhaba Express</p>
          <h1 id="hero-title" className="hero-title">Desi comfort.<br /><em>Fresh off the stove.</em></h1>
          <p className="hero-copy">Order your dhaba favourites, choose your portions and extras, and follow your meal from the kitchen to pickup.</p>
          <div className="hero-actions">
            <Link className="btn btn-lg hero-menu-link" href="/menu">Explore the menu <span aria-hidden="true">↗</span></Link>
            {user && <Link className="btn btn-lg hero-secondary" href={user.role === "customer" ? "/orders" : roleHome(user.role)}>
              {user.role === "customer" ? "My orders" : "Open workspace"}
            </Link>}
          </div>
        </div>
        <div className="hero-art">
          <Image className="hero-photo" src="https://upload.wikimedia.org/wikipedia/commons/thumb/b/be/Punjabi_Chicken_Karahi.JPG/1280px-Punjabi_Chicken_Karahi.JPG"
            alt="A pan of chicken karahi"
            fill preload sizes="(max-width: 64rem) calc(100vw - 2rem), (max-width: 78rem) calc(58vw - 1.16rem), 706px" />
        </div>
      </section>}

      {!menuOnly && <ul className="service-strip" aria-label="How ordering works">
        <li><AppIcon name="flame" /> Cooked to order</li>
        <li><AppIcon name="clock" /> Live kitchen updates</li>
        <li><AppIcon name="cash" /> Pay cash at pickup</li>
      </ul>}

      <section id="menu" className="storefront-section" aria-labelledby="menu-heading">
        {menuOnly ? <div className="menu-intro">
          <h1 id="menu-heading" className="section-title">The menu</h1>
          <p>Choose a dish, then pick your portion and extras.</p>
        </div> : <div className="section-intro">
          <div><p className="section-eyebrow">Made for your table</p><h2 id="menu-heading" className="section-title">From the kitchen</h2><p className="section-description">Find something delicious, just the way you like it.</p></div>
          <Link className="link" href="/menu">View full menu <span aria-hidden="true">↗</span></Link>
        </div>}

        {menuOnly && <div className="menu-filters" role="group" aria-label="Menu filters">
          <div className="menu-search-control">
            <label className="label" htmlFor={searchId}>Search dishes</label>
            <div className="search-box">
              <AppIcon name="search" className="search-icon" />
              <input ref={search} id={searchId} type="search" placeholder="Search dishes or descriptions"
                value={query} onChange={(event) => setQuery(event.target.value)} />
              {query && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => {
                setQuery("");
                search.current?.focus();
              }}>×</button>}
            </div>
          </div>
          <label className="label">Category
            <select value={category} onChange={(event) => setCategory(event.target.value)} disabled={!menu}>
              <option value="">All dishes</option>
              {categories.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </label>
          <label className="label">Sort by
            <select value={sort} onChange={(event) => setSort(event.target.value as SortOrder)} disabled={!menu}>
              <option value="menu">Menu order</option>
              <option value="price-asc">Price low to high</option>
              <option value="price-desc">Price high to low</option>
              <option value="name">Dish name A–Z</option>
            </select>
          </label>
        </div>}

        {menuOnly && menu && categories.length > 0 && <div className="category-browse" role="group" aria-label="Browse menu categories">
          <span className="category-browse-label">Explore</span>
          <button type="button" className="category-chip" aria-pressed={!category} onClick={() => setCategory("")}>All dishes</button>
          {categories.map((group) => <button type="button" key={group.id} className="category-chip"
            aria-pressed={category === group.id} onClick={() => setCategory(group.id)}>{group.name}</button>)}
        </div>}

        {error && <div className="grid justify-items-start gap-3">
          <Alert>{error}</Alert>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
            setError(""); setRetry((key) => key + 1);
          }}>Try again</button>
        </div>}
        {!menu && !error && <>
          <p role="status" className="loading-row mb-4"><span className="spinner" aria-hidden="true" />Loading the menu…</p>
          <div className="menu-grid" aria-hidden="true">
            {[0, 1, 2].map((index) => <div className="menu-card" key={index}>
              <Skeleton className="h-44 w-full" />
              <div className="menu-card-body">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-3 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            </div>)}
          </div>
        </>}
        {menuOnly && menu && <div className="menu-results-bar">
          <p className="menu-count" role="status">{visible.length} {visible.length === 1 ? "dish" : "dishes"}{term ? ` for “${query.trim()}”` : ""}</p>
          {(category || term || sort !== "menu") && <button type="button" className="menu-reset" onClick={() => {
            setCategory(""); setQuery(""); setSort("menu"); search.current?.focus();
          }}>Clear filters</button>}
        </div>}
        {menu && visible.length === 0 && <EmptyState icon="dish"
          title={term || category ? "No dishes match" : "No dishes available in this view"}>
          {(term || category) && <button type="button" className="btn btn-secondary" onClick={() => {
            setCategory(""); setQuery(""); setSort("menu"); search.current?.focus();
          }}>Reset filters</button>}
        </EmptyState>}
        {visible.length > 0 && <div className="menu-grid">
          {visible.map((food) => <MenuCard key={food.id} food={food} categoryName={categoryNames.get(food.category_id)} />)}
        </div>}
      </section>

      {!menuOnly && <HomeReviews />}
    </div>
    {cartCount > 0 && <div className="cart-dock" role="region" aria-label="Shopping bag summary">
      <div className="cart-dock-meta">
        <strong>{cartCount} {cartCount === 1 ? "item" : "items"} in your bag</strong>
        <span>Subtotal {money(cart?.reduce((total, item) => total + lineTotal(item), 0) ?? 0)}</span>
      </div>
      <Link href="/cart" className="btn btn-amber btn-sm">View bag <span aria-hidden="true">↗</span></Link>
    </div>}
  </main>;
}

function HomeReviews() {
  const [reviews, setReviews] = useState<PublicReview[] | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    api.publicReviews().then((result) => {
      if (active) setReviews(result);
    }).catch((cause: unknown) => {
      if (active) setError(messageOf(cause, "Customer reviews could not be loaded."));
    });
    return () => { active = false; };
  }, [retry]);

  return <section className="storefront-section" aria-labelledby="reviews-heading">
    <div className="section-intro">
      <h2 id="reviews-heading" className="section-title">Verified reviews</h2>
      <Link className="link" href="/reviews">Read all reviews <span aria-hidden="true">↗</span></Link>
    </div>
    {error && <div className="review-load-error"><Alert>{error}</Alert>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
        setError(""); setRetry((key) => key + 1);
      }}>Try again</button>
    </div>}
    {!reviews && !error && <p role="status" className="loading-row"><span className="spinner" aria-hidden="true" />Loading customer reviews…</p>}
    {reviews?.length === 0 && <EmptyState icon="star" title="No published reviews yet" />}
    {!!reviews?.length && <div className="review-grid">
      {reviews.slice(0, 3).map((review, index) => <article className="review-card panel" key={`${review.created_at}-${index}`}>
        <Stars rating={review.rating} />
        {review.comment && <p className="review-comment">{review.comment}</p>}
        <p className="review-date">Verified order · {formatDate(review.created_at)}</p>
      </article>)}
    </div>}
  </section>;
}
