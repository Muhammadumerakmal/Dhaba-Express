import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { MANAGEMENT_SECTIONS } from "@/lib/workspaces";
import { ManagementPanel } from "../management-panel";

export function generateStaticParams() {
  return MANAGEMENT_SECTIONS.map(([section]) => ({ section }));
}

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const entry = MANAGEMENT_SECTIONS.find(([id]) => id === section);
  if (!entry) notFound();
  return <main className="page-shell page-shell-wide">
    <PageHeader title={entry[1]} subtitle={section === "audit" ? "Review changes to orders, staff accounts, and restaurant operations." : undefined} />
    <ManagementPanel section={entry[0]} />
  </main>;
}
