"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, messageOf, type User } from "@/lib/api";
import { initials, roleLabel } from "@/lib/format";
import { roleHome } from "@/lib/workspaces";
import { signOut, useUser } from "@/lib/shop";
import { useConfirm } from "@/components/confirm-dialog";
import { Alert, AppIcon, EmptyState, LoadingBlock, PageHeader, StatusBadge, type IconName } from "@/components/ui";

type QuickLink = { href: string; icon: IconName; title: string; desc: string };

const CUSTOMER_LINKS: QuickLink[] = [
  { href: "/orders", icon: "receipt", title: "My orders", desc: "Track live orders and see your history" },
  { href: "/notifications", icon: "bell", title: "Inbox", desc: "Updates about your orders and offers" },
  { href: "/support", icon: "chat", title: "Support", desc: "Ask a question or report an issue" },
  { href: "/reviews", icon: "star", title: "Reviews", desc: "See what other customers are saying" },
  { href: "/menu", icon: "dish", title: "Browse the menu", desc: "Start a new order" },
];

export default function ProfilePage() {
  const user = useUser();
  const confirm = useConfirm();
  const router = useRouter();
  const [profile, setProfile] = useState<User | null>(null);
  const [error, setError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    api.profile().then((result) => {
      if (active) { setProfile(result); setError(""); }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load your profile."));
    });
    return () => { active = false; };
  }, [user?.id, reloadKey]);

  async function handleSignOut() {
    if (!await confirm({ title: "Sign out of Dhaba Express?", confirmLabel: "Sign out" })) return;
    signOut();
    router.push("/");
  }

  if (user === undefined) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="Your account" title="Profile" />
        <LoadingBlock label="Loading session…" />
      </main>
    );
  }

  if (!user) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="Your account" title="Profile" subtitle="Your account details and shortcuts in one place." />
        <div className="panel">
          <EmptyState icon="dish" title="Sign in to view your profile">
            <p>Sign in with your Dhaba Express account to see your details.</p>
            <Link className="btn btn-primary" href="/login?next=/profile">Sign in</Link>
          </EmptyState>
        </div>
      </main>
    );
  }

  const shown = profile ?? user;
  const links: QuickLink[] = shown.role === "admin"
    ? [
        { href: "/admin", icon: "grid", title: "Admin dashboard", desc: "Revenue, orders, and tax settings" },
        { href: "/admin/orders", icon: "receipt", title: "Manage orders", desc: "Status updates and cash confirmation" },
        { href: "/admin/manage", icon: "settings", title: "Restaurant management", desc: "Menu, stock, staff, reports, and more" },
        { href: "/notifications", icon: "bell", title: "Inbox", desc: "Low-stock and order alerts" },
      ]
    : shown.role === "kitchen_staff"
      ? [
          { href: "/kitchen", icon: "flame", title: "Kitchen board", desc: "Queue and stove workload" },
          ...(shown.can_verify_cash
            ? [{ href: "/kitchen/cash", icon: "cash", title: "Cash desk", desc: "Confirm and reconcile cash payments" } as QuickLink]
            : []),
          { href: "/notifications", icon: "bell", title: "Inbox", desc: "Operational alerts" },
        ]
      : shown.role === "staff" ? [
          { href: "/staff", icon: "grid", title: "Assigned tasks", desc: "Order handoffs and dispatch work" },
          { href: "/staff/history", icon: "receipt", title: "Task history", desc: "Previous order assignments" },
          ...(shown.can_verify_cash ? [{ href: "/staff/cash", icon: "cash" as const, title: "Cash desk", desc: "Record and reconcile receipts" }] : []),
        ] : CUSTOMER_LINKS;

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="Your account"
        title="Profile"
        subtitle="Your account details and handy shortcuts."
        back={shown.role === "customer" ? { href: "/menu", label: "Back to menu" } : { href: roleHome(shown.role), label: "Back to dashboard" }}
        actions={<button type="button" className="btn btn-danger btn-sm" onClick={handleSignOut}>Sign out</button>}
      />

      {error && (
        <div className="mb-4 grid justify-items-start gap-2">
          <Alert>{error}</Alert>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(""); setReloadKey((key) => key + 1); }}>Try again</button>
        </div>
      )}

      <section className="panel mb-5">
        <div className="profile-head">
          <span className="profile-avatar" aria-hidden="true">{initials(shown.username)}</span>
          <div>
            <h2 className="m-0 text-2xl font-extrabold tracking-tight">{shown.username}</h2>
            <p className="m-0 mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
              <StatusBadge tone={shown.role === "admin" ? "amber" : shown.role === "kitchen_staff" ? "blue" : "green"}>
                {roleLabel(shown.role)}
              </StatusBadge>
              <StatusBadge tone={shown.is_active ? "green" : "red"}>{shown.is_active ? "Active" : "Inactive"}</StatusBadge>
              {!profile && <span role="status" className="loading-row"><span className="spinner" aria-hidden="true" />Refreshing…</span>}
            </p>
          </div>
        </div>

        <dl className="detail-grid mt-5">
          <div className="detail-item">
            <dt>Username</dt>
            <dd>{shown.username}</dd>
          </div>
          <div className="detail-item">
            <dt>Email</dt>
            <dd>{shown.email}</dd>
          </div>
          <div className="detail-item">
            <dt>Account role</dt>
            <dd>{roleLabel(shown.role)}</dd>
          </div>
          {(shown.role === "kitchen_staff" || shown.role === "staff") && (
            <div className="detail-item">
              <dt>Cash verification</dt>
              <dd>{shown.can_verify_cash ? "Allowed" : "Not allowed"}</dd>
            </div>
          )}
          {shown.role === "customer" && (
            <div className="detail-item">
              <dt>Payments</dt>
              <dd>Cash on pickup</dd>
            </div>
          )}
        </dl>
      </section>

      <section aria-labelledby="quick-links-heading">
        <h2 id="quick-links-heading" className="mb-3 text-lg font-extrabold tracking-tight">Quick links</h2>
        <div className="quick-grid">
          {links.map((link) => (
            <Link className="quick-link" href={link.href} key={link.href}>
              <span className="quick-link-icon" aria-hidden="true"><AppIcon name={link.icon} /></span>
              <span>
                <strong>{link.title}</strong>
                <span>{link.desc}</span>
              </span>
            </Link>
          ))}
        </div>
      </section>
    </main>
  );
}
