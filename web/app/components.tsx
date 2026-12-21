import Link from "next/link";
import type { ReactNode } from "react";
import { managerHref } from "@/lib/links";

export { Table } from "./sortable-table";

export function Section({ title, children, id }: { title: string; children: ReactNode; id?: string }) {
  return (
    <section id={id} className="scroll-mt-16">
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

// Green for positive, red for negative.
export function Delta({ v }: { v: number | null }) {
  if (v === null) return <span className="text-zinc-400">—</span>;
  const cls = v > 0 ? "text-green-700" : v < 0 ? "text-red-600" : "text-zinc-500";
  return <span className={`font-medium ${cls}`}>{(v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1)}</span>;
}

export function ManagerLink({ id, name }: { id: string; name: string }) {
  return (
    <Link href={managerHref(id)} className="font-medium text-blue-700 hover:underline">
      {name}
    </Link>
  );
}

// Table cell that sorts by name but renders as a link.
export const mgrCell = (id: string, name: string) => ({ sv: name, d: <ManagerLink id={id} name={name} /> });
