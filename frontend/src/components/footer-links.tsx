"use client";

import Link from "next/link";
import { useUser } from "@/lib/shop";

type FooterLink = { href: string; label: string };

export function FooterLinks() {
  const user = useUser();
  const signedIn = user !== null && user !== undefined;
  const showOrders = signedIn && user?.role === "customer";
  const showSignIn = !signedIn;

  const links: FooterLink[] = [
    { href: "/menu", label: "Menu" },
    { href: "/reviews", label: "Reviews" },
  ];
  if (showOrders) links.push({ href: "/orders", label: "My orders" });
  links.push({ href: "/contact", label: "Contact" }, { href: "/support", label: "Support" });
  if (showSignIn) links.push({ href: "/login", label: "Sign in" });
  return (
    <nav className="site-footer-links" aria-label="Footer navigation">
      {links.map((link) => (
        <Link key={link.href} href={link.href}>{link.label}</Link>
      ))}
    </nav>
  );
}
