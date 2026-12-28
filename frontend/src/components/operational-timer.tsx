"use client";

import { useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { AppIcon } from "@/components/ui";

const listeners = new Set<() => void>();
let now = 0;
let ticker: number | undefined;

function tick() {
  now = Date.now();
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (ticker === undefined) {
    tick();
    ticker = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.clearInterval(ticker);
      ticker = undefined;
      document.removeEventListener("visibilitychange", tick);
    }
  };
}

const idleSubscribe = () => () => undefined;
const emptyClock = () => 0;

function useClock(enabled = true) {
  return useSyncExternalStore(enabled ? subscribe : idleSubscribe, enabled ? () => now : emptyClock, emptyClock);
}

function duration(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = String(seconds % 60).padStart(2, "0");
  return hours ? `${hours}:${String(minutes).padStart(2, "0")}:${remainder}` : `${minutes}:${remainder}`;
}

export function ElapsedTime({ since, clockOffset = 0 }: { since: string; clockOffset?: number }) {
  const clock = useClock();
  const start = Date.parse(/[zZ]$|[+-]\d{2}:?\d{2}$/.test(since) ? since : `${since}Z`);
  if (!clock || !Number.isFinite(start)) return <>—</>;
  const seconds = Math.max(0, Math.floor((clock + clockOffset - start) / 1000));
  return <span role="timer">{duration(seconds)}</span>;
}

export function EstimateTimer({ deadline, clockOffset, elapsedLabel }: {
  deadline: string;
  clockOffset: number;
  elapsedLabel: string;
}) {
  const clock = useClock();
  const end = Date.parse(deadline);
  if (!clock || !Number.isFinite(end)) return null;
  const seconds = Math.ceil((end - clock - clockOffset) / 1000);
  const phase = seconds <= 0 ? "elapsed" : seconds <= 60 ? "soon" : "running";
  return <div className="operational-timer" data-phase={phase}>
    <AppIcon name="clock" />
    {phase !== "elapsed" && <strong role="timer">{duration(seconds)}</strong>}
    <span role="status">{phase === "elapsed" ? elapsedLabel : phase === "soon" ? "Estimate nearly elapsed" : "Estimated remaining"}</span>
  </div>;
}

type Reminder = { end: number; remaining: number } | null;
const reminderEvent = "dhaba-reminder";

function subscribeReminder(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(reminderEvent, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(reminderEvent, listener);
  };
}

function readReminder(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function parseReminder(raw: string | null): Reminder {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Reminder;
    return value && Number.isFinite(value.end) && Number.isFinite(value.remaining) ? value : null;
  } catch {
    return null;
  }
}

export function ReminderTimer({ taskKey }: { taskKey: string }) {
  const id = useId();
  const storageKey = `dhaba-reminder:${taskKey}`;
  const [error, setError] = useState("");
  const raw = useSyncExternalStore(subscribeReminder, () => readReminder(storageKey), () => null);
  const reminder = parseReminder(raw);
  const clock = useClock(!!reminder?.end);
  const seconds = !reminder ? 0 : reminder.end && clock
    ? Math.max(0, Math.ceil((reminder.end - clock) / 1000))
    : Math.ceil(reminder.remaining / 1000);
  const running = !!reminder?.end && seconds > 0;
  const phase = !reminder ? "idle" : seconds === 0 ? "elapsed" : !running ? "paused" : seconds <= 60 ? "soon" : "running";

  function save(value: Reminder) {
    try {
      if (value) localStorage.setItem(storageKey, JSON.stringify(value));
      else localStorage.removeItem(storageKey);
      window.dispatchEvent(new Event(reminderEvent));
      setError("");
    } catch {
      setError("This browser could not save the reminder.");
    }
  }

  function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const minutes = Number(new FormData(event.currentTarget).get("minutes"));
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 120) {
      setError("Enter a whole number from 1 to 120.");
      return;
    }
    const remaining = minutes * 60000;
    save({ end: Date.now() + remaining, remaining });
  }

  return <div className="task-reminder">
    <h3>Task reminder</h3>
    <p className="field-hint">Saved on this browser. Keep the task open to see the alert.</p>
    {reminder ? <>
      <div className="operational-timer" data-phase={phase}>
        <AppIcon name="clock" />
        {seconds > 0 && <strong role="timer">{duration(seconds)}</strong>}
        <span role="status">{{ idle: "", running: "Reminder running", soon: "Reminder due soon", paused: "Paused", elapsed: "Reminder due" }[phase]}</span>
      </div>
      <div className="flex flex-wrap gap-2">
        {running && <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
          save({ end: 0, remaining: Math.max(0, reminder.end - Date.now()) });
        }}>Pause</button>}
        {phase === "paused" && <button type="button" className="btn btn-secondary btn-sm" onClick={() => {
          save({ ...reminder, end: Date.now() + reminder.remaining });
        }}>Resume</button>}
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => save(null)}>Reset reminder</button>
      </div>
    </> : <form className="flex flex-wrap items-end gap-2" onSubmit={start}>
      <label className="label" htmlFor={id}>Minutes
        <input id={id} name="minutes" type="number" min="1" max="120" step="1" defaultValue="5" required />
      </label>
      <button type="submit" className="btn btn-secondary">Start reminder</button>
    </form>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
