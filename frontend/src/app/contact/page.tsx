import Link from "next/link";
import type { Metadata } from "next";
import { AppIcon, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Contact" };

export default function ContactPage() {
  return <main className="page-shell">
    <PageHeader title="Contact Dhaba Express" back={{ href: "/", label: "Home" }} />
    <div className="contact-grid">
      <section className="panel contact-card">
        <AppIcon name="chat" />
        <h2>Send the restaurant a message</h2>
        <p>Open a support ticket for questions about a dish, pickup, or payment. Include your order reference if you have one.</p>
        <Link className="btn btn-primary" href="/support">Open support</Link>
      </section>
      <section className="panel contact-card">
        <AppIcon name="receipt" />
        <h2>Check an existing order</h2>
        <p>Open your order history to find receipts, see kitchen updates, or make changes while your order is still eligible.</p>
        <Link className="btn btn-secondary" href="/orders">View my orders</Link>
      </section>
    </div>
  </main>;
}
