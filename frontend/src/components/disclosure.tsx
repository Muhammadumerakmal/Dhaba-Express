"use client";

import { useEffect, useState } from "react";

export function useDisclosure(scope: string, triggerId: string, panelId: string) {
  const [openScope, setOpenScope] = useState<string | null>(null);
  const open = openScope === scope;

  useEffect(() => {
    if (!open) return;
    function outside(event: Event) {
      if (document.querySelector("dialog[open]")) return;
      const target = event.target;
      if (target instanceof Node && !document.getElementById(triggerId)?.contains(target)
          && !document.getElementById(panelId)?.contains(target)) {
        setOpenScope(null);
      }
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented || document.querySelector("dialog[open]")) return;
      setOpenScope(null);
      document.getElementById(triggerId)?.focus();
    }
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open, panelId, triggerId]);

  return {
    open,
    toggle: () => setOpenScope(open ? null : scope),
    close: () => setOpenScope(null),
  };
}
