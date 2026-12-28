"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AppIcon, EmptyState } from "@/components/ui";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Dhaba Express page error:", error);
  }, [error]);

  return (
    <main className="page-shell page-shell-narrow">
      <EmptyState icon="warning" title="We couldn’t load this page">
        <p>Something interrupted this view. Your order and account information are safe — try loading the page again.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" className="btn btn-primary" onClick={reset}>
            <AppIcon name="grid" /> Try again
          </button>
          <Link className="btn btn-secondary" href="/">Return home</Link>
        </div>
      </EmptyState>
    </main>
  );
}
