"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppIcon, type IconName } from "@/components/ui";

type Tone = "success" | "error" | "warning" | "info" | "loading";
type Toast = { message: string; tone: Tone; id?: string; persistent?: boolean };
type Entry = Toast & { id: string; expires: number | null };
const icons: Record<Exclude<Tone, "loading">, IconName> = {
  success: "check", error: "warning", warning: "warning", info: "bell",
};
const ToastContext = createContext<(toast: Toast) => void>(() => undefined);

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const sequence = useRef(0);
  const show = useCallback((toast: Toast) => {
    const id = toast.id ?? String(++sequence.current);
    const persistent = toast.persistent ?? ["error", "warning", "loading"].includes(toast.tone);
    const entry = { ...toast, id, expires: persistent ? null : Date.now() + 6500 };
    setEntries((previous) => [...previous.filter((item) => item.id !== id), entry].slice(-4));
  }, []);

  useEffect(() => {
    const next = Math.min(...entries.map((entry) => entry.expires ?? Infinity));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => {
      setEntries((previous) => previous.filter((entry) => entry.expires === null || entry.expires > Date.now()));
    }, Math.max(0, next - Date.now()));
    return () => window.clearTimeout(timer);
  }, [entries]);

  return <ToastContext.Provider value={show}>
    {children}
    <div className="toast-stack" aria-label="Notifications" aria-live="polite" aria-relevant="additions text">
      {entries.map(({ id, message, tone }) => <div className="app-toast" data-tone={tone} key={id}>
        {tone === "loading" ? <span className="spinner" aria-hidden="true" /> : <AppIcon name={icons[tone]} />}
        <p>{message}</p>
        <button type="button" className="toast-dismiss" aria-label="Dismiss notification"
          onClick={() => setEntries((previous) => previous.filter((entry) => entry.id !== id))}>×</button>
      </div>)}
    </div>
  </ToastContext.Provider>;
}
