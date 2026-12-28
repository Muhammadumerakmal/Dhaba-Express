"use client";

import { useState, type KeyboardEvent } from "react";
import { AppIcon } from "@/components/ui";

export function PasswordField({ id, autoComplete, minLength, hint, invalid, errorId, readOnly, disabled }: {
  id: string;
  autoComplete: "current-password" | "new-password";
  minLength?: number;
  hint?: string;
  invalid?: boolean;
  errorId?: string;
  readOnly?: boolean;
  disabled?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const hintId = hint ? `${id}-hint` : undefined;
  const capsId = `${id}-caps`;
  const description = [hintId, capsLock ? capsId : undefined, errorId].filter(Boolean).join(" ");

  function trackCapsLock(event: KeyboardEvent<HTMLInputElement>) {
    setCapsLock(event.getModifierState("CapsLock"));
  }

  return (
    <div className="auth-field" onBlur={(event) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setVisible(false);
    }}>
      <label className="label" htmlFor={id}>Password</label>
      <div className="password-wrap">
        <input
          id={id}
          name="password"
          type={visible ? "text" : "password"}
          autoComplete={autoComplete}
          autoCapitalize="off"
          spellCheck={false}
          required
          minLength={minLength}
          maxLength={128}
          readOnly={readOnly}
          disabled={disabled}
          aria-invalid={invalid || undefined}
          aria-describedby={description || undefined}
          onKeyDown={trackCapsLock}
          onKeyUp={trackCapsLock}
          onBlur={() => setCapsLock(false)}
        />
        <button
          type="button"
          className="password-toggle"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-controls={id}
          onClick={() => setVisible(!visible)}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {hint && <p className="auth-hint" id={hintId}>{hint}</p>}
      {capsLock && <p className="auth-caps" id={capsId} role="status"><AppIcon name="warning" /> Caps Lock is on</p>}
    </div>
  );
}
