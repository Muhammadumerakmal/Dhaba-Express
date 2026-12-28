"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useConfirm } from "@/components/confirm-dialog";
import { useDisclosure } from "@/components/disclosure";
import { initials, roleLabel } from "@/lib/format";
import { AppIcon, type IconName } from "@/components/ui";
import { signOut, useCart, useUser } from "@/lib/shop";
import { roleHome } from "@/lib/workspaces";

type NavItem = { href: string; label: string; icon: IconName };

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const user = useUser();
  const cart = useCart();
  const navigation = useDisclosure(pathname, "site-navigation-toggle", "primary-navigation");
  const account = useDisclosure(pathname, "account-navigation-toggle", "account-navigation");
  const confirm = useConfirm();
  const count = cart?.reduce((total, item) => total + item.quantity, 0) ?? 0;

  const items: NavItem[] = user?.role === "admin"
    ? [
        { href: "/admin", label: "Dashboard", icon: "grid" },
        { href: "/admin/orders", label: "Orders", icon: "receipt" },
        { href: "/admin/manage", label: "Management", icon: "settings" },
        { href: "/admin/support", label: "Support", icon: "chat" },
        { href: "/admin/manage/reviews", label: "Reviews", icon: "star" },
        { href: "/notifications", label: "Inbox", icon: "bell" },
      ]
    : user?.role === "kitchen_staff"
      ? [
          { href: "/kitchen", label: "Kitchen", icon: "flame" },
          ...(user.can_verify_cash ? [{ href: "/kitchen/cash", label: "Cash desk", icon: "cash" as const }] : []),
          { href: "/notifications", label: "Inbox", icon: "bell" },
        ]
      : user?.role === "staff"
        ? [
            { href: "/staff", label: "Assigned tasks", icon: "grid" },
            { href: "/staff/history", label: "History", icon: "receipt" },
            ...(user.can_verify_cash ? [{ href: "/staff/cash", label: "Cash desk", icon: "cash" as const }] : []),
          ]
      : user?.role === "customer"
        ? [
            { href: "/menu", label: "Menu", icon: "dish" },
            { href: "/orders", label: "My orders", icon: "receipt" },
            { href: "/contact", label: "Contact", icon: "chat" },
            { href: "/reviews", label: "Reviews", icon: "star" },
          ]
        : [
            { href: "/menu", label: "Menu", icon: "dish" },
            { href: "/reviews", label: "Reviews", icon: "star" },
            { href: "/contact", label: "Contact", icon: "chat" },
          ];

  async function handleSignOut() {
    if (!await confirm({ title: "Sign out of Dhaba Express?", confirmLabel: "Sign out" })) return;
    signOut();
    navigation.close();
    account.close();
    router.push("/");
  }

  const showCart = (!user || user.role === "customer") && pathname !== "/cart" && pathname !== "/checkout";

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className="site-header">
        <div className="site-header-inner">
          <Link className="site-brand" href="/" onClick={navigation.close} aria-label="Dhaba Express home">
            <span className="site-brand-mark" aria-hidden="true">D</span>
            <span>Dhaba <em>Express</em></span>
          </Link>
          <button
            type="button"
            className="site-menu-toggle"
            id="site-navigation-toggle"
            aria-label={navigation.open ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={navigation.open}
            aria-controls="primary-navigation"
            onClick={navigation.toggle}
          >
            <span aria-hidden="true" className={`site-menu-icon${navigation.open ? " site-menu-icon-open" : ""}`} />
          </button>
          <nav id="primary-navigation" aria-label="Primary navigation"
            className={`site-nav${navigation.open ? " site-nav-open" : ""}`}>
            {items.map((item) => {
              const current = item.href === "/" ? pathname === "/" : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={current ? "page" : undefined}
                  onClick={navigation.close}
                >
                  <AppIcon name={item.icon} />
                  {item.label}
                </Link>
              );
            })}
            <div className="site-nav-auth">
              {!user && (
                <>
                  <Link className="site-signin-link" href="/login" onClick={navigation.close}>Sign in</Link>
                  <Link className="site-signup-link" href="/register" onClick={navigation.close}>Create account</Link>
                </>
              )}
            </div>
          </nav>
          <div className="site-actions">
            {!user && <Link className="site-signin-link" href="/login">Sign in</Link>}
            {!user && <Link className="site-signup-link" href="/register">Create account</Link>}
            {showCart && (
              <Link className="site-cart-link" href="/cart" aria-label={`Shopping bag, ${count} ${count === 1 ? "item" : "items"}`}>
                <span>Bag</span>
                <span className="site-cart-count">{count}</span>
              </Link>
            )}
            {user && (
              <div className="account-menu">
                <button type="button" className="site-user account-toggle" id="account-navigation-toggle"
                  aria-label={`Account for ${user.username}`} aria-expanded={account.open}
                  aria-controls="account-navigation" onClick={account.toggle}>
                  <span className="site-avatar" aria-hidden="true">{initials(user.username)}</span>
                  <span className="site-user-meta">
                    <span className="site-user-name">{user.username}</span>
                    <span className="site-user-role">{roleLabel(user.role)}</span>
                  </span>
                </button>
                <div className="account-panel" id="account-navigation" hidden={!account.open}>
                  <Link href={user.role === "customer" ? "/profile" : roleHome(user.role)} onClick={account.close}>
                    <AppIcon name="profile" /> {user.role === "customer" ? "My profile" : "My workspace"}
                  </Link>
                  {user.role === "customer" && <>
                    <Link href="/notifications" onClick={account.close}><AppIcon name="bell" /> Inbox</Link>
                    <Link href="/support" onClick={account.close}><AppIcon name="chat" /> Support tickets</Link>
                  </>}
                  <button type="button" onClick={handleSignOut}>Sign out</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
    </>
  );
}
