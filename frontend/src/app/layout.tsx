import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { SiteFooter } from "@/components/site-footer";
import { ScrollToTop } from "@/components/scroll-to-top";
import { SiteHeader } from "@/components/site-header";
import { StorefrontChrome } from "@/components/storefront-chrome";
import { ConfirmProvider } from "@/components/confirm-dialog";
import { ToastProvider } from "@/components/toast";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { ConnectionStatus } from "@/components/connection-status";
import "./globals.css";
import "./operations.css";
import "./interactions.css";

export const metadata: Metadata = {
  metadataBase: new URL("https://dhaba-express.vercel.app"),
  title: { default: "Dhaba Express | Fresh meals, ready for pickup", template: "%s | Dhaba Express" },
  description:
    "Explore the Dhaba Express menu, customize your meal, and place a cash order for pickup or delivery. Follow every order live from the kitchen to your table.",
  applicationName: "Dhaba Express",
  openGraph: {
    title: "Dhaba Express | Fresh meals, ready for pickup",
    description: "Desi comfort food cooked to order. Customize your meal, track it live, and pay cash on pickup or delivery.",
    type: "website",
    siteName: "Dhaba Express",
  },
  icons: { icon: "/favicon.ico" },
};

export const viewport: Viewport = {
  themeColor: "#174f3c",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">
        <ToastProvider><ConfirmProvider>
          <ConnectionStatus />
          <Suspense fallback={<div className="site-header-placeholder" aria-hidden="true" />}>
            <StorefrontChrome><SiteHeader /></StorefrontChrome>
          </Suspense>
          <div id="main-content" tabIndex={-1}>{children}</div>
          <ScrollToTop />
          <Suspense><StorefrontChrome><SiteFooter /></StorefrontChrome></Suspense>
          <Suspense><StorefrontChrome><MobileBottomNav /></StorefrontChrome></Suspense>
        </ConfirmProvider></ToastProvider>
      </body>
    </html>
  );
}
