"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, ApiRequestError } from "@/lib/api";
import { saveSession } from "@/lib/shop";
import { AuthShell } from "@/components/auth-shell";
import { PasswordField } from "@/components/password-field";
import { AppIcon, LoadingBlock, Notice } from "@/components/ui";
import { safeSignInDestination, WORKSPACES, type WorkspaceRole } from "@/lib/workspaces";

const accountLinks = [
  { role: undefined, label: "Customer", href: "/login" },
  { role: "admin", label: "Admin", href: `${WORKSPACES.admin.root}/login` },
  { role: "kitchen_staff", label: "Kitchen", href: `${WORKSPACES.kitchen_staff.root}/login` },
  { role: "staff", label: "Staff", href: `${WORKSPACES.staff.root}/login` },
] as const;

const signInErrors: Record<number, { title: string; help: string }> = {
  401: { title: "Username or password is incorrect", help: "Check your username. Use Show to check your password for typos or extra spaces." },
  403: { title: "This account uses a different sign-in", help: "Choose your account type above and try again." },
  429: { title: "Too many sign-in attempts", help: "Wait a moment before trying again." },
};

const unavailable = { title: "Couldn’t connect to Dhaba Express", help: "Check your connection and try again." };

function LoginForm({ role }: { role?: WorkspaceRole }) {
  const router = useRouter();
  const params = useSearchParams();
  const registered = params.get("registered") === "1";
  const next = params.get("next");
  const workspace = role ? WORKSPACES[role] : null;
  const [error, setError] = useState<{ title: string; help: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const invalid = error === signInErrors[401];
  const formId = `${role ?? "customer"}-sign-in`;
  const errorId = `${formId}-error`;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const username = String(form.get("username") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (!username || !password) {
      setError({ title: "Enter your username and password", help: "Both fields are required to sign in." });
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await api.login({ username, password, role });
      saveSession(data);
      formElement.reset();
      router.replace(safeSignInDestination(next, data.user.role));
    } catch (err: unknown) {
      setError(err instanceof ApiRequestError ? (signInErrors[err.status] ?? unavailable) : unavailable);
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      id={formId}
      title={workspace?.loginTitle ?? "Customer sign in"}
      subtitle={workspace ? "Use the username and password your restaurant gave you." : "Sign in with your username to order and track your meals."}
    >
      <nav className="auth-accounts" aria-label="Account type">
        {accountLinks.map((account) => (
          <Link key={account.href} href={account.href} aria-current={account.role === role ? "page" : undefined}>{account.label}</Link>
        ))}
      </nav>
      {registered && !error && (
        <Notice>Account created. Sign in to start ordering.</Notice>
      )}
      {next && !registered && !error && (
        <Notice tone="amber">Sign in to continue to the page you were opening.</Notice>
      )}
      <form onSubmit={handleSubmit} onInput={() => setError(null)}>
        <div className="auth-field">
          <label className="label" htmlFor={`${formId}-username`}>Username</label>
          <input
            id={`${formId}-username`}
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
            required
            maxLength={50}
            disabled={loading}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? errorId : undefined}
          />
        </div>
        <PasswordField id={`${formId}-password`} autoComplete="current-password" disabled={loading} invalid={invalid} errorId={invalid ? errorId : undefined} />
        {error && <div className="auth-error" role="alert" id={errorId}>
          <AppIcon name="warning" />
          <div><strong>{error.title}</strong><p>{error.help}</p></div>
        </div>}
        <button type="submit" className="btn btn-primary btn-lg btn-block auth-submit" disabled={loading} aria-busy={loading}>
          {loading ? <><span className="spinner" aria-hidden="true" /> Signing in…</> : "Sign in"}
        </button>
      </form>
      {!workspace ? <p className="auth-foot">
        New here?{" "}
        <Link className="link" href={next ? `/register?next=${encodeURIComponent(safeSignInDestination(next, "customer"))}` : "/register"}>Create an account</Link>
      </p> : <p className="auth-foot">Need access? Ask the person who manages your account.</p>}
    </AuthShell>
  );
}

export function SignIn({ role }: { role?: WorkspaceRole }) {
  return (
    <Suspense fallback={<main className="auth-loading"><LoadingBlock label="Loading sign in…" /></main>}>
      <LoginForm role={role} />
    </Suspense>
  );
}
