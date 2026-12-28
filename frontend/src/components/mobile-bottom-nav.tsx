"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useCart, useUser } from "@/lib/shop";
import { AppIcon, type IconName } from "@/components/ui";

type Item = { href: string; label: string; icon: IconName; match?: (path: string) => boolean; badge?: number };

export function MobileBottomNav() {
  const pathname = usePathname();
  const user = useUser();
  const cart = useCart();
  const count = cart?.reduce((total, item) => total + item.quantity, 0) ?? 0;

  // Only for customer/public storefront surfaces.
  if (
    pathname === "/login" ||
    pathname === "/register" ||
    pathname === "/cart" ||
    pathname === "/checkout" ||
    pathname.startsWith("/admin") ||
    pathname.startsWith("/kitchen") ||
    pathname.startsWith("/staff")
  ) {
    return null;
  }

  const accountHref = !user
    ? "/login"
    : user.role === "customer"
      ? "/profile"
      : user.role === "admin"
        ? "/admin"
        : user.role === "kitchen_staff"
          ? "/kitchen"
          : "/staff";

  const items: Item[] = [
    { href: "/", label: "Home", icon: "home", match: (p) => p === "/" },
    { href: "/menu", label: "Menu", icon: "dish", match: (p) => p === "/menu" || p.startsWith("/menu/") },
    { href: "/orders", label: "Orders", icon: "receipt", match: (p) => p === "/orders" || p.startsWith("/tracking/") },
    { href: "/cart", label: "Cart", icon: "cart", badge: count, match: (p) => p === "/cart" || p === "/checkout" },
    { href: accountHref, label: "Account", icon: "profile", match: (p) => p === "/profile" || p === "/login" || p === "/register" || p === "/notifications" || p === "/support" },
  ];

  return (
    <nav className="mobile-bottom-nav" aria-label="Quick navigation">
      {items.map((item) => {
        const active = item.match ? item.match(pathname) : pathname === item.href;
        return (
          <Link
            key={item.label}
            href={item.href}
            className="mobile-bottom-nav-item"
            aria-current={active ? "page" : undefined}
            aria-label={item.label === "Cart" ? `Cart, ${count} ${count === 1 ? "item" : "items"}` : item.label}
          >
            <span className="mobile-bottom-nav-icon-wrap">
              <AppIcon name={item.icon} className="mobile-bottom-nav-icon" />
              {item.label === "Cart" && count > 0 ? (
                <span className="mobile-bottom-nav-badge" aria-hidden="true">{count > 99 ? "99+" : count}</span>
              ) : null}
            </span>
            <span className="mobile-bottom-nav-label">{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
