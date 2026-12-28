"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppIcon } from "@/components/ui";

type Confirmation = {
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  cancelLabel?: string;
};

const ConfirmContext = createContext<(request: Confirmation) => Promise<boolean>>(async () => false);

export function useConfirm() {
  return useContext(ConfirmContext);
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const resolve = useRef<((confirmed: boolean) => void) | null>(null);
  const [request, setRequest] = useState<Confirmation | null>(null);

  const confirm = useCallback((next: Confirmation) => new Promise<boolean>((complete) => {
    if (resolve.current) { complete(false); return; }
    resolve.current = complete;
    setRequest(next);
  }), []);

  useEffect(() => {
    const element = dialog.current;
    if (request && element && !element.open) {
      element.returnValue = "";
      element.showModal();
    }
  }, [request]);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <dialog ref={dialog} className="app-dialog" aria-labelledby="confirm-title"
        aria-describedby={request?.description ? "confirm-description" : undefined}
        onClose={(event) => {
          const complete = resolve.current;
          resolve.current = null;
          setRequest(null);
          complete?.(event.currentTarget.returnValue === "confirm");
        }}>
        {request && <form method="dialog" className="dialog-content">
          <span className="dialog-icon" data-destructive={request.destructive || undefined}>
            <AppIcon name={request.destructive ? "warning" : "check"} />
          </span>
          <h2 id="confirm-title">{request.title}</h2>
          {request.description && <div className="dialog-description" id="confirm-description">{request.description}</div>}
          <div className="dialog-actions">
            <button className="btn btn-secondary" value="cancel" autoFocus>{request.cancelLabel ?? "Cancel"}</button>
            <button className={`btn ${request.destructive ? "btn-danger" : "btn-primary"}`} value="confirm">{request.confirmLabel}</button>
          </div>
        </form>}
      </dialog>
    </ConfirmContext.Provider>
  );
}
