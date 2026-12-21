import type { ReactNode } from "react";
import { ManagerLink } from "./manager-link";

export { ManagerLink };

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

// Table cell that sorts by name but renders as a link.
export function Gold({ children }: { children: ReactNode }) {
  return <span className="champ-badge">{children}</span>;
}

// Pass gold = true to put the name on a gold champion badge.
export const mgrCell = (id: string, name: string, gold = false) => ({
  sv: name,
  d: gold ? <Gold><ManagerLink id={id} name={name} /></Gold> : <ManagerLink id={id} name={name} />,
});
