"use client";

import { useId, useRef, useState, type KeyboardEvent } from "react";
import { AppIcon } from "@/components/ui";

const monthFormat = new Intl.DateTimeFormat("en-PK", { month: "long", year: "numeric" });
const dayFormat = new Intl.DateTimeFormat("en-PK", { dateStyle: "full" });
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function localDateValue(date: Date) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${month}-${day}`;
}

function dayOfMonth(year: number, month: number, day: number) {
  const date = new Date(0);
  date.setFullYear(year, month, day);
  date.setHours(12, 0, 0, 0);
  return date;
}

function parseDay(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  return dayOfMonth(year, month - 1, day);
}

export function CalendarField({ label, name, value, onChange, min, max, required, disabled }: {
  label: string;
  name?: string;
  value: string;
  onChange: (value: string) => void;
  min?: string;
  max?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [active, setActive] = useState("");
  const selectedDay = active ? parseDay(active) : null;

  function withinBounds(day: string) {
    return (!min || day >= min) && (!max || day <= max) && day >= "0001-01-01";
  }

  function clampDay(day: string) {
    if (min && day < min) return min;
    if (max && day > max) return max;
    return day < "0001-01-01" ? "0001-01-01" : day;
  }

  function focusDay(day: string) {
    setActive(day);
    requestAnimationFrame(() => dialog.current?.querySelector<HTMLButtonElement>(`[data-day="${day}"]`)?.focus());
  }

  function openCalendar() {
    focusDay(clampDay(value || localDateValue(new Date())));
    dialog.current?.showModal();
  }

  function choose(day: string) {
    onChange(day);
    dialog.current?.close();
  }

  function monthDay(date: Date, offset: number) {
    const year = date.getFullYear();
    const month = date.getMonth() + offset;
    const lastDay = dayOfMonth(year, month + 1, 0).getDate();
    return clampDay(localDateValue(dayOfMonth(year, month, Math.min(date.getDate(), lastDay))));
  }

  function moveDay(event: KeyboardEvent<HTMLButtonElement>, date: Date) {
    const weekday = (date.getDay() + 6) % 7;
    const offsets: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7, Home: -weekday, End: 6 - weekday,
    };
    let next: string;
    if (event.key === "PageUp" || event.key === "PageDown") {
      next = monthDay(date, event.key === "PageUp" ? -1 : 1);
    } else if (Object.hasOwn(offsets, event.key)) {
      next = clampDay(localDateValue(dayOfMonth(date.getFullYear(), date.getMonth(), date.getDate() + offsets[event.key])));
    } else return;
    event.preventDefault();
    focusDay(next);
  }

  const year = selectedDay?.getFullYear() ?? 0;
  const month = selectedDay?.getMonth() ?? 0;
  const firstWeekday = (dayOfMonth(year, month, 1).getDay() + 6) % 7;
  const dayCount = dayOfMonth(year, month + 1, 0).getDate();

  return (
    <div className="calendar-field">
      <label className="label" htmlFor={id}>{label}</label>
      <div className="calendar-input">
        <input type="date" id={id} name={name} value={value} min={min} max={max} required={required}
          disabled={disabled} onChange={(event) => onChange(event.target.value)} />
        <button type="button" className="calendar-trigger" ref={triggerRef} aria-label={`Choose ${label.toLowerCase()}`} aria-haspopup="dialog" disabled={disabled} onClick={openCalendar}>
          <AppIcon name="calendar" />
        </button>
      </div>
      <dialog ref={dialog} className="app-dialog calendar-dialog" aria-labelledby={`${id}-title`} onClose={() => triggerRef.current?.focus()}>
        {selectedDay && <div className="dialog-content">
          <h2 id={`${id}-title`}>{label}</h2>
          <div className="calendar-month">
            <button type="button" className="calendar-nav" aria-label="Previous month"
              disabled={monthDay(selectedDay, -1).slice(0, 7) === active.slice(0, 7)}
              onClick={() => setActive(monthDay(selectedDay, -1))}><AppIcon name="arrow-left" /></button>
            <p aria-live="polite">{monthFormat.format(selectedDay)}</p>
            <button type="button" className="calendar-nav calendar-next" aria-label="Next month"
              disabled={monthDay(selectedDay, 1).slice(0, 7) === active.slice(0, 7)}
              onClick={() => setActive(monthDay(selectedDay, 1))}><AppIcon name="arrow-left" /></button>
          </div>
          <div className="calendar-grid" role="grid" aria-label={monthFormat.format(selectedDay)}>
            {weekdays.map((weekday) => <span className="calendar-weekday" key={weekday}>{weekday}</span>)}
            {Array.from({ length: firstWeekday }, (_, index) => <span key={`gap-${index}`} aria-hidden="true" />)}
            {Array.from({ length: dayCount }, (_, index) => {
              const date = dayOfMonth(year, month, index + 1);
              const day = localDateValue(date);
              return <button type="button" className="calendar-day" key={day} data-day={day}
                aria-label={dayFormat.format(date)} aria-pressed={value === day}
                disabled={!withinBounds(day)} tabIndex={day === active ? 0 : -1}
                onKeyDown={(event) => moveDay(event, date)} onClick={() => choose(day)}>{date.getDate()}</button>;
            })}
          </div>
          <div className="dialog-actions">
            {!required && value && <button type="button" className="btn btn-ghost btn-sm" onClick={() => choose("")}>Clear date</button>}
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => dialog.current?.close()}>Close</button>
          </div>
        </div>}
      </dialog>
    </div>
  );
}
