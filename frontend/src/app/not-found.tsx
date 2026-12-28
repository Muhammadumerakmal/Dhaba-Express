import Link from "next/link";
import { PageHeader, EmptyState } from "@/components/ui";

export default function NotFound() {
  return (
    <main className="page-shell page-shell-narrow">
      <PageHeader
        eyebrow="404"
        title="This dish isn’t on the menu."
        subtitle="The page you were looking for may have moved, or the link may be out of date."
        back={{ href: "/menu", label: "Back to the menu" }}
      />
      <EmptyState icon="dish" title="Page not found">
        <Link className="btn btn-primary" href="/menu">Browse the menu</Link>
      </EmptyState>
    </main>
  );
}
