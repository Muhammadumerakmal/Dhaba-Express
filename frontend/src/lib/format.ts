/** Display helpers shared across the storefront, kitchen, and admin UI. */

export type BadgeTone = "green" | "amber" | "red" | "blue" | "neutral";

const ORDER_STATUS_LABELS: Record<string, string> = {
  placed: "Order placed",
  confirmed: "Confirmed",
  waiting: "In the queue",
  preparing: "Being prepared",
  cooked: "Cooked",
  ready: "Ready for handover",
  out_for_delivery: "Out for delivery",
  picked_up: "Picked up",
  delivered: "Delivered",
  cancelled: "Cancelled",
  rejected: "Rejected",
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  pending: "Payment pending",
  verified: "Receipt verified",
  paid: "Paid",
  failed: "Payment failed",
  refunded: "Refunded",
};

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  pickup: "Cash at pickup",
  cod: "Cash on delivery",
  advance_deposit: "Advance cash deposit",
  online: "Online payment",
  sandbox: "Sandbox payment",
};

const PORTION_LABELS: Record<string, string> = {
  regular: "Regular",
  large: "Large",
  family: "Family",
};

const ROLE_LABELS: Record<string, string> = {
  admin: "Administrator",
  kitchen_staff: "Kitchen staff",
  staff: "Service staff",
  customer: "Customer",
};

const TICKET_STATUS_TONES: Record<string, BadgeTone> = {
  open: "amber",
  in_progress: "blue",
  resolved: "green",
  closed: "neutral",
};

const TICKET_STATUS_LABELS: Record<string, string> = {
  open: "Open",
  in_progress: "In progress",
  resolved: "Resolved",
  closed: "Closed",
};

export function titleCase(value: string) {
  return value.replaceAll("_", " ").replace(/\b\w/g, (character) => character.toUpperCase());
}

export function statusLabel(status: string) {
  const key = status.toLowerCase();
  return ORDER_STATUS_LABELS[key] ?? titleCase(key);
}

export function orderStatusTone(status: string): BadgeTone {
  switch (status) {
    case "picked_up":
    case "delivered":
      return "green";
    case "cancelled":
    case "rejected":
      return "red";
    case "preparing":
    case "cooked":
    case "ready":
    case "out_for_delivery":
      return "blue";
    case "placed":
    case "confirmed":
    case "waiting":
      return "amber";
    default:
      return "neutral";
  }
}

export const FINAL_ORDER_STATUSES = ["delivered", "picked_up", "cancelled", "rejected"];

export function isActiveOrder(status: string) {
  return !FINAL_ORDER_STATUSES.includes(status);
}

export function paymentLabel(status?: string | null) {
  if (!status) return "No payment";
  return PAYMENT_STATUS_LABELS[status.toLowerCase()] ?? titleCase(status);
}

export function paymentTone(status?: string | null): BadgeTone {
  switch ((status ?? "").toLowerCase()) {
    case "paid":
      return "green";
    case "verified":
      return "blue";
    case "pending":
      return "amber";
    case "failed":
    case "refunded":
      return "red";
    default:
      return "neutral";
  }
}

export function paymentMethodLabel(method: string) {
  return PAYMENT_METHOD_LABELS[method] ?? titleCase(method);
}

export function portionLabel(portion: string) {
  return PORTION_LABELS[portion] ?? titleCase(portion);
}

export function roleLabel(role: string) {
  return ROLE_LABELS[role] ?? titleCase(role);
}

export function ticketStatusLabel(status: string) {
  return TICKET_STATUS_LABELS[status] ?? titleCase(status);
}

export function ticketStatusTone(status: string): BadgeTone {
  return TICKET_STATUS_TONES[status] ?? "neutral";
}

export function reviewStatusTone(status: string): BadgeTone {
  if (status === "visible") return "green";
  if (status === "hidden") return "amber";
  if (status === "removed") return "red";
  return "neutral";
}

export function initials(name: string) {
  const parts = name.trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length === 0) return "D";
  return parts.slice(0, 2).map((part) => part[0]!.toUpperCase()).join("");
}

export function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  return date.toLocaleString([], { dateStyle: "medium", timeStyle: "short" });
}

export function formatDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  return date.toLocaleDateString([], { dateStyle: "medium" });
}

export function timeAgo(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return value;
  const seconds = Math.max(0, Math.floor((Date.now() - date.valueOf()) / 1000));
  if (seconds < 45) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return formatDate(value);
}

const DISH_VISUALS: Array<{ pattern: RegExp; tone: "amber" | "green" | "rose" | "blue" | "cream" }> = [
  { pattern: /karahi|curry|kebab|tikka|handi|qorma|nihari|seekh/, tone: "amber" },
  { pattern: /biryani|rice|pulao|palaw/, tone: "green" },
  { pattern: /naan|roti|paratha|bread|kulcha/, tone: "cream" },
  { pattern: /chai|tea|coffee|qahwa/, tone: "amber" },
  { pattern: /lassi|milk|drink|soda|juice|shake/, tone: "blue" },
  { pattern: /samosa|pakora|snack|roll|fries|chaat/, tone: "rose" },
  { pattern: /sweet|dessert|kheer|gulab|halwa/, tone: "rose" },
  { pattern: /salad|raita/, tone: "green" },
];

export function dishVisual(name: string) {
  const normalized = name.toLowerCase();
  const match = DISH_VISUALS.find((entry) => entry.pattern.test(normalized));
  return { tone: match?.tone ?? "cream" };
}
