"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { workspaceForPath } from "@/lib/workspaces";

export function StorefrontChrome({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname === "/login" || pathname === "/register" || workspaceForPath(pathname) ? null : children;
}
