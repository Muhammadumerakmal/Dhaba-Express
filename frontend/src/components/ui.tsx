import Link from "next/link";
import Image from "next/image";
import { dishPhoto } from "@/lib/dish-photos";
import type { ReactNode } from "react";
import { dishVisual, type BadgeTone } from "@/lib/format";

export type IconName = "grid" | "receipt" | "settings" | "chat" | "star" | "bell" | "flame" | "cash" | "menu" | "profile" | "search" | "lock" | "dish" | "check" | "clock" | "warning" | "arrow-left" | "calendar" | "home" | "cart";

const ICON_PATHS: Record<IconName, string> = {
  grid: "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z",
  receipt: "M6 3h12v18l-2-1-2 1-2-1-2 1-2-1-2 1z M9 8h6 M9 12h6 M9 16h4",
  settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M4.9 4.9 7 7 M17 17l2.1 2.1 M2 12h3 M19 12h3 M4.9 19.1 7 17 M17 7l2.1-2.1",
  chat: "M4 5h16v12H9l-5 4z M8 10h8 M8 13h5",
  star: "m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z",
  bell: "M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9 M10 21h4",
  flame: "M12 22c4 0 7-3 7-7 0-3-2-5-4-7 0 3-1 4-2 4 0-5-3-8-5-10 0 5-4 8-4 13 0 4 3 7 8 7z M12 18c1.5 0 2.5-1 2.5-2.5 0-1-.6-1.8-1.5-2.5-.2 1.4-.7 2-1.5 2-.7-1.6-1.4-2.4-2.1-3-.2 1.4-.9 2.4-.9 3.5C8.5 17 10 18 12 18z",
  cash: "M3 6h18v12H3z M7 10h.01 M17 14h.01 M10 12h4",
  menu: "M4 6h16 M4 12h16 M4 18h16",
  profile: "M20 21a8 8 0 0 0-16 0 M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  search: "M20 20l-4.5-4.5 M17 10a7 7 0 1 0-14 0 7 7 0 0 0 14 0z",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 1 1 8 0v3 M12 14v3",
  dish: "M3 12h18a9 9 0 0 1-18 0z M6 8a6 6 0 0 1 12 0 M9 5l-1-2 M15 5l1-2",
  check: "m5 12 4 4L19 6",
  clock: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z M12 6v6l4 2",
  warning: "M12 3 2.5 20h19z M12 9v5 M12 17h.01",
  "arrow-left": "M19 12H5 M12 19l-7-7 7-7",
  calendar: "M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2 M8 17h2",
  home: "M3 10.5 12 3l9 7.5 M5 9.5V21h14V9.5 M9 21v-6h6v6",
  cart: "M6 6h15l-1.5 8.5a1 1 0 0 1-1 .85H9.2a1 1 0 0 1-1-.75L5.2 3.8A1 1 0 0 0 4.2 3H2 M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zm8 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
};

export function AppIcon({ name, className = "" }: { name: IconName; className?: string }) {
  return (
    <svg className={`ui-icon ${className}`} viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

/** Catalog photos and matching sample photography for known dishes. */
export function DishVisual({ name, size = "md", badge, imageUrl }: {
  name: string; size?: "sm" | "md"; badge?: string; imageUrl?: string | null;
}) {
  const { tone } = dishVisual(name);
  imageUrl = dishPhoto(name, imageUrl);
  if (size === "sm") {
    return <span className="dish-visual dish-visual-sm" data-tone={tone} aria-hidden="true">
      {imageUrl ? <Image src={imageUrl} fill sizes="72px" className="object-cover" alt="" /> : <span className="dish-plate-mark" />}
    </span>;
  }
  return (
    <div className="dish-visual" data-tone={tone} aria-hidden="true">
      {badge && <span className="dish-visual-badge">{badge}</span>}
      {imageUrl ? <Image src={imageUrl} fill sizes="(max-width: 640px) 100vw, (max-width: 1024px) 45vw, 360px" className="object-cover" alt="" />
        : <span className="dish-plate-art"><span /></span>}
    </div>
  );
}

export function Stars({ rating, large = false }: { rating: number; large?: boolean }) {
  const rounded = Math.round(rating);
  return (
    <span className={`stars${large ? " stars-lg" : ""}`} role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <AppIcon key={star} name="star" className={star <= rounded ? "on" : undefined} />
      ))}
    </span>
  );
}

export function StatusBadge({ tone = "neutral", children }: { tone?: BadgeTone; children: ReactNode }) {
  return (
    <span className="badge" data-tone={tone}>
      <span className="dot" aria-hidden="true" />
      {children}
    </span>
  );
}

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  back,
  actions,
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  back?: { href: string; label: string };
  actions?: ReactNode;
}) {
  return (
    <>
      {(back || actions) && (
        <div className="topbar">
          {back ? <Link className="back-link" href={back.href}><AppIcon name="arrow-left" />{back.label}</Link> : <span />}
          {actions && <div className="page-actions">{actions}</div>}
        </div>
      )}
      <header className="page-head">
        <div>
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1 className="page-title">{title}</h1>
          {subtitle && <p className="page-sub">{subtitle}</p>}
        </div>
      </header>
    </>
  );
}

export function LoadingBlock({ label }: { label: string }) {
  return (
    <p role="status" className="loading-row">
      <span className="spinner" aria-hidden="true" />
      {label}
    </p>
  );
}

export function LoadingScreen({ label, detail }: { label: string; detail?: string }) {
  return (
    <div className="loading-screen" role="status" aria-live="polite">
      <div className="loading-screen-card">
        <div className="loading-screen-brand" aria-hidden="true">
          <span className="site-brand-mark">D</span>
        </div>
        <p className="eyebrow">Dhaba Express</p>
        <h1 className="loading-screen-title">{label}</h1>
        {detail && <p className="loading-screen-detail">{detail}</p>}
        <p className="loading-row loading-screen-row">
          <span className="spinner" aria-hidden="true" />
          Please wait
        </p>
      </div>
    </div>
  );
}

export function EmptyState({ icon = "dish", title, children }: { icon?: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><AppIcon name={icon} /></div>
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export function Alert({ children }: { children: ReactNode }) {
  return <p role="alert">{children}</p>;
}

export function Notice({ tone = "green", children }: { tone?: "green" | "amber" | "red"; children: ReactNode }) {
  const toneClass = tone === "amber" ? " notice-amber" : tone === "red" ? " notice-red" : "";
  return (
    <p className={`notice${toneClass}`} role="status">
      <span className="notice-icon"><AppIcon name={tone === "red" ? "warning" : tone === "amber" ? "clock" : "check"} /></span>
      <span>{children}</span>
    </p>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton ${className ?? ""}`} />;
}
