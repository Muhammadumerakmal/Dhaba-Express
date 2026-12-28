"use client";

import { Suspense, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { api, messageOf } from "@/lib/api";
import { AuthShell } from "@/components/auth-shell";
import { PasswordField } from "@/components/password-field";
import { Alert, LoadingBlock } from "@/components/ui";

function safeNext(value: string | null) {
  return value && value.startsWith("/") && !value.startsWith("//") ? value : null;
}

function RegisterForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const username = String(form.get("username") ?? "").trim();
    const email = String(form.get("email") ?? "").trim();
    const password = String(form.get("password") ?? "");
    if (username.length < 3) {
      setError("Username must be at least 3 characters.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await api.register({ username, email, password });
      formElement.reset();
      const query = new URLSearchParams({ registered: "1" });
      if (next) query.set("next", next);
      router.replace(`/login?${query.toString()}`);
    } catch (err: unknown) {
      setError(messageOf(err, "Registration failed. Please try again."));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell
      id="customer-registration"
      title="Create a customer account"
      subtitle="Save time when you order and follow your meals from the kitchen to pickup."
    >
      <form onSubmit={handleSubmit} onInput={() => setError("")}>
        <div className="auth-field">
          <label className="label" htmlFor="register-username">Username</label>
          <input
            id="register-username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="off"
            spellCheck={false}
            required
            minLength={3}
            maxLength={50}
            readOnly={loading}
            aria-describedby="register-username-hint"
          />
          <p className="auth-hint" id="register-username-hint">3–50 characters. You’ll use this to sign in.</p>
        </div>
        <div className="auth-field">
          <label className="label" htmlFor="register-email">Email</label>
          <input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            maxLength={100}
            readOnly={loading}
          />
        </div>
        <PasswordField id="register-password" autoComplete="new-password" minLength={8} hint="Use at least 8 characters." readOnly={loading} />
        {error && <Alert>{error}</Alert>}
        <button type="submit" className="btn btn-primary btn-lg btn-block auth-submit" aria-disabled={loading}>
          {loading ? <><span className="spinner" aria-hidden="true" /> Creating account…</> : "Create account"}
        </button>
      </form>
      <p className="auth-foot">
        Already have an account?{" "}
        <Link className="link" href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}>Sign in</Link>
      </p>
    </AuthShell>
  );
}

export default function RegisterPage() {
  return (
    <Suspense fallback={<main className="auth-loading"><LoadingBlock label="Loading registration…" /></main>}>
      <RegisterForm />
    </Suspense>
  );
}
