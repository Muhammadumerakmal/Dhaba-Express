import type { User } from "./api";

export type WorkspaceRole = Exclude<User["role"], "customer">;

export const WORKSPACES = {
  admin: { root: "/admin", title: "Administration", loginTitle: "Administrator sign in" },
  kitchen_staff: { root: "/kitchen", title: "Kitchen", loginTitle: "Kitchen sign in" },
  staff: { root: "/staff", title: "Staff", loginTitle: "Staff sign in" },
} as const;

export const MANAGEMENT_SECTIONS = [
  ["menu", "Menu & categories"],
  ["availability", "Pricing & availability"],
  ["customizations", "Customizations & extras"],
  ["inventory", "Ingredient inventory"],
  ["recipes", "Recipes"],
  ["staff", "Staff accounts"],
  ["customers", "Customers"],
  ["assignments", "Staff assignments"],
  ["reviews", "Review moderation"],
  ["reports", "Sales & operations reports"],
  ["settings", "Restaurant settings"],
  ["delivery", "Delivery zones"],
  ["notifications", "Send notifications"],
  ["audit", "Audit history"],
] as const;

export type ManagementSection = (typeof MANAGEMENT_SECTIONS)[number][0];

export const UUID_PATTERN = "[a-fA-F0-9]{8}(-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}";

export const TASK_LABELS = {
  pickup_handoff: "Prepare pickup handoff",
  dispatch: "Prepare delivery dispatch",
  delivery_confirmation: "Confirm delivery with dispatch",
} as const;

export function roleHome(role: User["role"]) {
  return role === "customer" ? "/" : WORKSPACES[role].root;
}

export function workspaceForPath(path: string) {
  return (Object.keys(WORKSPACES) as WorkspaceRole[]).find((role) => {
    const { root } = WORKSPACES[role];
    return path === root || path.startsWith(`${root}/`);
  });
}

export function canUseCashDesk(user: User) {
  return user.role === "admin" || (user.role !== "customer" && user.can_verify_cash);
}

export function safeSignInDestination(value: string | null, role: User["role"]) {
  if (!value?.startsWith("/") || value.startsWith("//") || value.includes("\\")) return roleHome(role);
  const url = new URL(value, "https://dhaba.invalid");
  const workspace = workspaceForPath(url.pathname);
  if (url.origin !== "https://dhaba.invalid" || url.pathname.endsWith("/login")) return roleHome(role);
  return workspace === (role === "customer" ? undefined : role) ? value : roleHome(role);
}
