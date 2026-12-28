"use client";

import { useEffect, useRef, type ReactNode } from "react";

export function AppDialog({ titleId, descriptionId, onClose, children, wide = false }: {
  titleId: string;
  descriptionId?: string;
  onClose: (value: string) => void;
  children: ReactNode;
  wide?: boolean;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const backdropPress = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement;
    if (element && !element.open) element.showModal();
    return () => {
      queueMicrotask(() => {
        const active = document.activeElement;
        if (trigger instanceof HTMLElement && trigger.isConnected
            && (active === document.body || active === null || element?.contains(active))) {
          trigger.focus();
        }
      });
    };
  }, []);

  return <dialog
    ref={dialog}
    className={`app-dialog${wide ? " app-dialog-wide" : ""}`}
    aria-labelledby={titleId}
    aria-describedby={descriptionId}
    onClose={(event) => onClose(event.currentTarget.returnValue)}
    onPointerDown={(event) => { backdropPress.current = event.target === event.currentTarget; }}
    onClick={(event) => {
      if (backdropPress.current && event.target === event.currentTarget) event.currentTarget.close();
      backdropPress.current = false;
    }}
  >{children}</dialog>;
}
