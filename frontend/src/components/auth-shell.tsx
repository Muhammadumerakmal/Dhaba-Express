import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { AppIcon } from "@/components/ui";

export function AuthShell({ id, title, subtitle, children }: {
  id: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="auth-page">
      <a className="skip-link" href={`#${id}`}>Skip to form</a>
      <header className="auth-header">
        <Link className="site-brand" href="/" aria-label="Dhaba Express home">
          <span className="site-brand-mark" aria-hidden="true">D</span>
          <span>Dhaba <em>Express</em></span>
        </Link>
        <Link className="auth-back" href="/menu"><AppIcon name="arrow-left" /> Back to menu</Link>
      </header>
      <main className="auth-shell" id={id} tabIndex={-1} aria-labelledby={`${id}-title`}>
        <div className="auth-photo" aria-hidden="true">
          <Image src="https://upload.wikimedia.org/wikipedia/commons/thumb/b/be/Punjabi_Chicken_Karahi.JPG/1280px-Punjabi_Chicken_Karahi.JPG" alt="" fill sizes="(min-width: 1160px) 516px, (min-width: 880px) 46vw, 1px" />
        </div>
        <div className="auth-form">
          <div>
            <h1 className="auth-title" id={`${id}-title`}>{title}</h1>
            <p className="auth-sub">{subtitle}</p>
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
