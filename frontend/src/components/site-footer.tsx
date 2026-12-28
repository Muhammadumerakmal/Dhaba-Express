import Link from "next/link";
import { cacheLife } from "next/cache";
import { FooterLinks } from "@/components/footer-links";

/** Cached with the longest lifetime so the copyright year can live in the static shell. */
async function getCurrentYear() {
  "use cache";
  cacheLife("max");
  return new Date().getFullYear();
}

export async function SiteFooter() {
  const year = await getCurrentYear();
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <Link className="site-brand" href="/" aria-label="Dhaba Express home">
            <span className="site-brand-mark" aria-hidden="true">D</span>
            <span>Dhaba <em>Express</em></span>
          </Link>
          <p>Fresh desi comfort food, cooked to order and packed with care. Order for pickup, or delivery where available.</p>
        </div>
        <FooterLinks />
        <p className="site-footer-meta">
          © {year} Dhaba Express · Cash payments are verified at the counter or on delivery. Prices in PKR.
        </p>
      </div>
    </footer>
  );
}
