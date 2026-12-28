"use client";

import { useState } from "react";
import { MenuPanel } from "@/app/admin/manage/catalog";
import { useOperator } from "@/components/operations-shell";
import { Alert, PageHeader } from "@/components/ui";

export function StaffCatalog() {
  const user = useOperator();
  const [section, setSection] = useState<"menu" | "customizations">("menu");
  return <main className="page-shell">
    <PageHeader title="Menu management" />
    {!user.can_manage_menu ? <Alert>Catalog management permission is required.</Alert> : <>
      <div className="chip-row mb-4" role="group" aria-label="Menu management section">
        <button className="chip" type="button" aria-pressed={section === "menu"} onClick={() => setSection("menu")}>Dishes and categories</button>
        <button className="chip" type="button" aria-pressed={section === "customizations"} onClick={() => setSection("customizations")}>Customizations</button>
      </div>
      <MenuPanel key={section} mode={section} />
    </>}
  </main>;
}
