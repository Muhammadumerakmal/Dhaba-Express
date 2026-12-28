"use client";

import { useState } from "react";
import { useToast } from "@/components/toast";
import { AppIcon } from "@/components/ui";

export function CopyButton({ value, label = "Copy reference", className = "btn-ghost btn-sm" }: {
  value: string;
  label?: string;
  className?: string;
}) {
  const toast = useToast();
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard is unavailable");
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast({ tone: "success", message: label.replace(/^Copy/, "Copied").trim() + "." });
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast({ tone: "error", message: "Your browser blocked clipboard access. Select and copy the reference manually." });
    }
  }

  return (
    <button type="button" className={`btn ${className}`} onClick={() => void copy()} aria-label={label}>
      <AppIcon name={copied ? "check" : "receipt"} />
      {copied ? "Copied" : label}
    </button>
  );
}
