"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { messageOf } from "@/lib/api";
import { Alert, LoadingBlock, Notice } from "@/components/ui";

/** Shared classes for the management panels. Global form styles cover inputs. */
export const inputClass = "";
export const buttonClass = "btn btn-primary btn-sm";
export const boxClass = "panel";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="label">
      {label}
      {children}
    </label>
  );
}

export function formValues(event: FormEvent<HTMLFormElement>) {
  event.preventDefault();
  return new FormData(event.currentTarget);
}

export function usePanel<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const saving = useRef(false);

  useEffect(() => {
    let active = true;
    load().then((result) => { if (active) { setData(result); setError(""); } })
      .catch((err: unknown) => { if (active) setError(messageOf(err, "Could not load this section.")); });
    return () => { active = false; };
  }, [load, reload]);

  async function run(action: () => Promise<unknown>, success = "Saved.") {
    if (saving.current) return false;
    saving.current = true;
    setBusy(true);
    setError("");
    setFeedback("");
    try {
      await action();
      if (success) setFeedback(success);
      try {
        setData(await load());
      } catch (err: unknown) {
        setError(messageOf(err, "The change was saved, but the section could not be refreshed."));
      }
      return true;
    } catch (err: unknown) {
      setError(messageOf(err, "The operation failed."));
      return false;
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function retry() {
    setData(null);
    setError("");
    setFeedback("");
    setReload((value) => value + 1);
  }

  function reset() {
    setData(null);
    setError("");
    setFeedback("");
  }

  return { data, error, feedback, busy, run, retry, reset };
}

export function usePagedPanel<T>(fetchPage: (offset: number) => Promise<T[]>, pageSize: number) {
  const [offset, setOffset] = useState(0);
  const load = useCallback(() => fetchPage(offset), [fetchPage, offset]);
  const panel = usePanel(load);
  const hasNext = panel.data?.length === pageSize;
  const pager = offset > 0 || hasNext ? (
    <div className="operations-pagination">
      <button type="button" className="btn btn-secondary btn-sm" disabled={!offset || panel.busy} onClick={() => {
        panel.reset(); setOffset(offset - pageSize);
      }}>Previous</button>
      <button type="button" className="btn btn-secondary btn-sm" disabled={!hasNext || panel.busy} onClick={() => {
        panel.reset(); setOffset(offset + pageSize);
      }}>Next</button>
    </div>
  ) : null;
  return { ...panel, pager };
}

export function Feedback({ error, feedback, loading, retry }: { error: string; feedback: string; loading?: boolean; retry?: () => void }) {
  if (error) return <div className="mb-4 grid justify-items-start gap-2">
    <Alert>{error}</Alert>
    {feedback && <Notice>{feedback}</Notice>}
    {retry && <button className="btn btn-secondary btn-sm" type="button" onClick={retry}>Reload data</button>}
  </div>;
  if (feedback) return <div className="mb-4"><Notice>{feedback}</Notice></div>;
  if (loading) return <LoadingBlock label="Loading…" />;
  return null;
}
