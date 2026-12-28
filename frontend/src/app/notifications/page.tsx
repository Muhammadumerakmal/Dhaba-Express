"use client";

import Link from "next/link";
import { roleHome } from "@/lib/workspaces";
import { useEffect, useState } from "react";
import { api, messageOf, type Notification } from "@/lib/api";
import { formatDateTime, timeAgo } from "@/lib/format";
import { useUser } from "@/lib/shop";
import { Alert, AppIcon, EmptyState, LoadingBlock, PageHeader, Skeleton, StatusBadge } from "@/components/ui";

export default function NotificationsPage() {
  const user = useUser();
  const [items, setItems] = useState<Notification[] | null>(null);
  const [error, setError] = useState("");
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [busyId, setBusyId] = useState("");
  const [markAllBusy, setMarkAllBusy] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    let active = true;
    api.notifications(0, unreadOnly).then((result) => {
      if (active) { setItems(result); setError(""); setHasMore(result.length >= 50); }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load notifications."));
    });
    return () => { active = false; };
  }, [user?.id, unreadOnly, reloadKey]);

  async function loadMore() {
    if (loadingMore || !(items?.length)) return;
    setLoadingMore(true);
    try {
      const next = await api.notifications(items.length, unreadOnly);
      setItems((previous) => (next.length ? [...(previous ?? []), ...next] : previous));
      setHasMore(next.length >= 50);
    } catch {
      setError("Could not load more notifications. Try again.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function markRead(id: string) {
    setBusyId(id);
    setError("");
    try {
      const changed = await api.readNotification(id);
      setItems((previous) => unreadOnly
        ? (previous ?? []).filter((item) => item.id !== id)
        : (previous ?? []).map((item) => item.id === id ? changed : item));
    } catch (err: unknown) {
      setError(messageOf(err, "Could not mark notification read."));
    } finally {
      setBusyId("");
    }
  }

  async function markAllRead() {
    const unreadItems = (items ?? []).filter((item) => !item.read_at);
    if (unreadItems.length === 0) return;
    setMarkAllBusy(true);
    setError("");
    try {
      const changed = await Promise.all(unreadItems.map((item) => api.readNotification(item.id)));
      setItems((previous) => unreadOnly
        ? (previous ?? []).filter((item) => item.read_at)
        : (previous ?? []).map((item) => changed.find((entry) => entry.id === item.id) ?? item));
    } catch (err: unknown) {
      setError(messageOf(err, "Could not mark every notification read."));
      setReloadKey((key) => key + 1);
    } finally {
      setMarkAllBusy(false);
    }
  }

  if (user === undefined) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="Your inbox" title="Notifications" />
        <LoadingBlock label="Loading session…" />
      </main>
    );
  }

  if (!user) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="Your inbox" title="Notifications" subtitle="Order updates and messages from Dhaba Express appear here." />
        <div className="panel">
          <EmptyState icon="dish" title="Sign in to view notifications">
            <p>Sign in to see order updates and messages from the restaurant.</p>
            <Link className="btn btn-primary" href="/login?next=/notifications">Sign in</Link>
          </EmptyState>
        </div>
      </main>
    );
  }

  const unreadCount = items?.filter((item) => !item.read_at).length ?? 0;

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="Your inbox"
        title="Notifications"
        subtitle="Order updates and messages from Dhaba Express, newest first."
        back={user.role === "customer" ? { href: "/", label: "Back to menu" } : { href: roleHome(user.role), label: "Back to dashboard" }}
        actions={
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((key) => key + 1)}>↻ Refresh</button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={markAllBusy || busyId !== "" || unreadCount === 0}
              onClick={markAllRead}
            >
              {markAllBusy ? <><span className="spinner" aria-hidden="true" /> Marking…</> : "Mark all as read"}
            </button>
          </>
        }
      />

      <div className="chip-row mb-4" role="group" aria-label="Filter notifications">
        <button
          type="button"
          className="chip"
          aria-pressed={!unreadOnly}
          onClick={() => { setItems(null); setError(""); setUnreadOnly(false); }}
        >
          All notifications
        </button>
        <button
          type="button"
          className="chip"
          aria-pressed={unreadOnly}
          onClick={() => { setItems(null); setError(""); setUnreadOnly(true); }}
        >
          Unread only
        </button>
      </div>

      {error && (
        <div className="mb-4 grid justify-items-start gap-2">
          <Alert>{error}</Alert>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(""); setReloadKey((key) => key + 1); }}>Try again</button>
        </div>
      )}

      {!items && !error && (
        <>
          <p role="status" className="loading-row mb-4"><span className="spinner" aria-hidden="true" />Loading notifications…</p>
          <div className="grid gap-3" aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <div className="panel notification-card" key={index}>
                <Skeleton className="h-10 w-10 rounded-xl" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-3 w-full" />
                  <Skeleton className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {items?.length === 0 && (
        <EmptyState icon={unreadOnly ? "check" : "bell"} title={unreadOnly ? "No unread notifications" : "You're all caught up"}>
          <p>{unreadOnly ? "Switch to All notifications to see messages you have already read." : "Order updates and messages from the restaurant will appear here."}</p>
          {unreadOnly && (
            <button type="button" className="btn btn-secondary" onClick={() => { setItems(null); setUnreadOnly(false); }}>Show all notifications</button>
          )}
        </EmptyState>
      )}

      {!!items?.length && (
        <ul className="grid gap-3">
          {items.map((item) => {
            const isUnread = !item.read_at;
            return (
              <li key={item.id} className="panel notification-card" data-unread={isUnread ? "true" : "false"}>
                <span className="notification-icon" aria-hidden="true"><AppIcon name={item.order_id ? "receipt" : "bell"} /></span>
                <div className="notification-body">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="notification-title">{item.title}</h2>
                    {isUnread && <StatusBadge tone="amber">Unread</StatusBadge>}
                  </div>
                  <p className="notification-msg">{item.message}</p>
                  <div className="notification-meta">
                    <span title={formatDateTime(item.created_at)}>{formatDateTime(item.created_at)}</span>
                    <span>· {timeAgo(item.created_at)}</span>
                    {item.order_id && user.role === "customer" && (
                      <Link className="link text-sm" href={`/tracking/${item.order_id}`}>Track order →</Link>
                    )}
                    {isUnread && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busyId === item.id || markAllBusy}
                        onClick={() => markRead(item.id)}
                      >
                        {busyId === item.id ? "Marking…" : "Mark read"}
                      </button>
                    )}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!!items?.length && hasMore && (
        <div className="mt-4 text-center">
          <button type="button" className="btn btn-secondary" disabled={loadingMore} onClick={() => void loadMore()}>
            {loadingMore ? <><span className="spinner" aria-hidden="true" /> Loading more…</> : "Load more"}
          </button>
        </div>
      )}
    </main>
  );
}
