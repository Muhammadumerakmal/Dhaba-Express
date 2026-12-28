"use client";

import { useSyncExternalStore } from "react";
import { api, type Food, type Portion, type User } from "./api";

export interface CartItem {
  food: Food;
  quantity: number;
  portion_size: Portion;
  customization_ids: string[];
}

const cartKey = "dhaba_cart";
const storageEvent = "dhaba-storage";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(storageEvent, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(storageEvent, callback);
  };
}

function readCart() {
  return localStorage.getItem(cartKey) || "[]";
}

function readUser() {
  return localStorage.getItem("access_token") ? localStorage.getItem("user") : null;
}

export function useCart(): CartItem[] | null {
  const raw = useSyncExternalStore(subscribe, readCart, () => null);
  try {
    return raw === null ? null : JSON.parse(raw) as CartItem[];
  } catch {
    return [];
  }
}

export function useUser(): User | null | undefined {
  const raw = useSyncExternalStore<string | null | undefined>(subscribe, readUser, () => undefined);
  try {
    return typeof raw === "string" ? JSON.parse(raw) as User : raw;
  } catch {
    return null;
  }
}

export function saveCart(items: CartItem[]) {
  localStorage.setItem(cartKey, JSON.stringify(items));
  window.dispatchEvent(new Event(storageEvent));
}

export function cartLineKey({ food, portion_size, customization_ids }: CartItem) {
  return JSON.stringify([food.id, portion_size, [...customization_ids].sort()]);
}

export function addCartItem(item: CartItem) {
  let items: CartItem[];
  try {
    items = JSON.parse(readCart()) as CartItem[];
  } catch {
    items = [];
  }
  const key = cartLineKey(item);
  const match = items.findIndex((line) => cartLineKey(line) === key);
  const quantity = item.quantity + (items[match]?.quantity ?? 0);
  if (quantity > 20 || (match < 0 && items.length >= 50)) return false;
  saveCart(match === -1 ? [...items, item] : items.map((line, index) =>
    index === match ? { ...item, quantity } : line));
  return true;
}

export function signOut() {
  const credential = localStorage.getItem("refresh_token");
  for (const key of ["user", "access_token", "refresh_token"]) localStorage.removeItem(key);
  window.dispatchEvent(new Event(storageEvent));
  if (credential) void api.logout(credential).catch(() => undefined);
}

export function saveSession(session: { access_token: string; refresh_token: string; user: User }) {
  localStorage.setItem("access_token", session.access_token);
  localStorage.setItem("refresh_token", session.refresh_token);
  localStorage.setItem("user", JSON.stringify(session.user));
  window.dispatchEvent(new Event(storageEvent));
}

export function lineTotal(item: CartItem) {
  const extras = item.food.customizations ?? [];
  return item.quantity * (item.food.price + extras.filter((extra) => item.customization_ids.includes(extra.id))
    .reduce((sum, extra) => sum + extra.price_delta, 0));
}

const currency = new Intl.NumberFormat("en-PK", {
  style: "currency", currency: "PKR", minimumFractionDigits: 2, maximumFractionDigits: 2,
});
export const money = (amount: number) => currency.format(amount / 100);
