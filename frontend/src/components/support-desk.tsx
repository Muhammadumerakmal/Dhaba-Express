"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { roleHome } from "@/lib/workspaces";
import { api, messageOf, type Ticket } from "@/lib/api";
import { ticketStatusLabel, ticketStatusTone } from "@/lib/format";
import { useUser } from "@/lib/shop";
import { Alert, EmptyState, LoadingBlock, LoadingScreen, Notice, PageHeader, StatusBadge } from "@/components/ui";

export function SupportDesk() {
  const user = useUser();
  const [tickets, setTickets] = useState<Ticket[] | null>(null);
  const [error, setError] = useState("");
  const [busyId, setBusyId] = useState("");
  const [feedback, setFeedback] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [filter, setFilter] = useState("");
  const [offset, setOffset] = useState(0);

  useEffect(() => {
    if (user?.role !== "admin" && user?.role !== "customer") return;
    let active = true;
    api.getSupportTickets({ status: user?.role === "admin" ? filter : undefined, offset }).then((data) => {
      if (active) { setTickets(data); setError(""); }
    }).catch((err: unknown) => {
      if (active) setError(messageOf(err, "Could not load support tickets."));
    });
    return () => { active = false; };
  }, [user?.id, user?.role, reloadKey, filter, offset]);

  async function submit(event: FormEvent<HTMLFormElement>, ticketId?: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const key = ticketId ?? "new";
    setBusyId(key);
    setError("");
    setFeedback("");
    try {
      if (ticketId) {
        const ticket = await api.replyToTicket(ticketId, String(data.get("reply")), String(data.get("status")));
        setTickets((previous) => previous?.map((item) => item.id === ticketId ? ticket : item)
          .filter((item) => !filter || item.status === filter) ?? [ticket]);
        if (filter && filter !== ticket.status) setReloadKey((key) => key + 1);
        setFeedback("Reply saved.");
      } else {
        const ticket = await api.createSupportTicket({
          subject: String(data.get("subject")).trim(),
          message: String(data.get("message")).trim(),
        });
        if (offset === 0) setTickets((previous) => [ticket, ...(previous ?? [])].slice(0, 100));
        else { setTickets(null); setOffset(0); }
        form.reset();
        setFeedback("Ticket submitted. Our team will reply in this list.");
      }
    } catch (err: unknown) {
      setError(messageOf(err, "Could not save the ticket."));
    } finally {
      setBusyId("");
    }
  }

  if (user === undefined) {
    return (
      <main className="page-shell">
        <LoadingScreen label="Loading your account" detail="Checking your session before opening support." />
      </main>
    );
  }

  if (!user) {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader
          eyebrow="We're here to help"
          title="Support"
          subtitle="Questions about an order? Sign in to open a ticket and follow the conversation."
        />
        <div className="panel">
          <EmptyState icon="chat" title="Sign in to contact support">
            <p>Tickets are linked to your account so you can see every reply in one place.</p>
            <Link className="btn btn-primary" href="/login?next=/support">Sign in</Link>
          </EmptyState>
        </div>
      </main>
    );
  }

  if (user.role === "kitchen_staff" || user.role === "staff") {
    return (
      <main className="page-shell page-shell-narrow">
        <PageHeader eyebrow="We're here to help" title="Support" back={{ href: roleHome(user.role), label: "Back to dashboard" }} />
        <div className="panel">
          <EmptyState icon="chat" title="Support is for customers and administrators">
            <p>Use your operations dashboard for assigned work.</p>
            <Link className="btn btn-secondary" href={roleHome(user.role)}>Back to dashboard</Link>
          </EmptyState>
        </div>
      </main>
    );
  }

  const isAdmin = user.role === "admin";

  return (
    <main className="page-shell">
      <PageHeader
        eyebrow="We're here to help"
        title={isAdmin ? "Support tickets" : "Support"}
        subtitle={isAdmin
          ? "Reply to customer questions and keep each ticket's status up to date."
          : "Questions about an order? Send us a message and we will reply in your ticket history below."}
        back={isAdmin ? { href: "/admin", label: "Back to dashboard" } : { href: "/", label: "Back to menu" }}
        actions={<button type="button" className="btn btn-secondary btn-sm" onClick={() => setReloadKey((key) => key + 1)}>↻ Refresh</button>}
      />

      {isAdmin && <label className="label mb-4 block max-w-xs">Filter tickets by status
        <select value={filter} disabled={!!busyId} onChange={(event) => {
          setTickets(null); setError(""); setOffset(0); setFilter(event.target.value);
        }}>
          <option value="">All tickets</option>
          {(["open", "in_progress", "resolved", "closed"] as const).map((status) => (
            <option key={status} value={status}>{ticketStatusLabel(status)}</option>
          ))}
        </select>
      </label>}

      {!isAdmin && (
        <section className="panel mb-5" aria-labelledby="new-ticket-heading">
          <h2 id="new-ticket-heading" className="panel-title">Open a new ticket</h2>
          <form onSubmit={(event) => submit(event)} className="grid gap-3">
            <div>
              <label className="label" htmlFor="ticket-subject">Subject</label>
              <input id="ticket-subject" name="subject" required maxLength={100} placeholder="e.g. Missing item in my order" className="mt-1" />
            </div>
            <div>
              <label className="label" htmlFor="ticket-message">Message</label>
              <textarea
                id="ticket-message"
                name="message"
                required
                maxLength={5000}
                rows={4}
                placeholder="Include your order number and as much detail as you can."
                className="mt-1"
              />
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" className="btn btn-primary" disabled={busyId === "new"}>
                {busyId === "new" ? <><span className="spinner" aria-hidden="true" /> Submitting…</> : "Submit ticket"}
              </button>
              <span className="field-hint">We reply inside this page — you will also get an inbox notification.</span>
            </div>
          </form>
        </section>
      )}

      {feedback && <div className="mb-4"><Notice>{feedback}</Notice></div>}
      {error && (
        <div className="mb-4 grid justify-items-start gap-2">
          <Alert>{error}</Alert>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => { setError(""); setReloadKey((key) => key + 1); }}>Try again</button>
        </div>
      )}

      {!tickets && !error && <LoadingBlock label="Loading support tickets…" />}

      {tickets?.length === 0 && (
        <EmptyState icon="chat" title={isAdmin ? "No tickets in this view" : "No support tickets on this page"}>
          {!filter && !offset && <p>{isAdmin ? "New customer questions will appear here." : "If anything about an order needs attention, open a ticket above and we will help."}</p>}
        </EmptyState>
      )}
      {(offset > 0 || tickets?.length === 100) && <div className="operations-pagination">
        <button className="btn btn-secondary btn-sm" type="button" disabled={!offset || !!busyId} onClick={() => { setTickets(null); setError(""); setOffset(offset - 100); }}>Previous</button>
        <button className="btn btn-secondary btn-sm" type="button" disabled={tickets?.length !== 100 || !!busyId} onClick={() => { setTickets(null); setError(""); setOffset(offset + 100); }}>Next</button>
      </div>}

      {!!tickets?.length && (
        <ul className="grid gap-4">
          {tickets.map((ticket) => (
            <li key={ticket.id} className="panel grid gap-3">
              <div className="order-head">
                <div>
                  <h2 className="m-0 text-base font-bold">{ticket.subject}</h2>
                  <p className="m-0 mt-1 text-xs text-muted">Ticket #{ticket.id.slice(0, 8)}</p>
                </div>
                <StatusBadge tone={ticketStatusTone(ticket.status)}>{ticketStatusLabel(ticket.status)}</StatusBadge>
              </div>
              <p className="m-0 whitespace-pre-wrap break-words text-sm text-ink-soft">{ticket.message}</p>
              {ticket.admin_reply && (
                <div className="ticket-reply">
                  <strong>Reply from Dhaba Express</strong>
                  <p className="m-0 whitespace-pre-wrap break-words">{ticket.admin_reply}</p>
                </div>
              )}
              {isAdmin && (
                <form
                  key={`${ticket.id}-${ticket.status}-${ticket.admin_reply ?? ""}`}
                  className="subpanel grid gap-3"
                  onSubmit={(event) => submit(event, ticket.id)}
                >
                  <div>
                    <label className="label" htmlFor={`reply-${ticket.id}`}>Reply to customer</label>
                    <textarea
                      id={`reply-${ticket.id}`}
                      name="reply"
                      required
                      maxLength={5000}
                      rows={3}
                      defaultValue={ticket.admin_reply ?? ""}
                      className="mt-1"
                    />
                  </div>
                  <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-44">
                      <label className="label" htmlFor={`status-${ticket.id}`}>Status</label>
                      <select id={`status-${ticket.id}`} name="status" defaultValue={ticket.status} className="input-sm mt-1">
                        <option value="open">Open</option>
                        <option value="in_progress">In progress</option>
                        <option value="resolved">Resolved</option>
                        <option value="closed">Closed</option>
                      </select>
                    </div>
                    <button type="submit" className="btn btn-primary btn-sm" disabled={busyId === ticket.id}>
                      {busyId === ticket.id ? "Saving…" : "Save reply"}
                    </button>
                  </div>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
