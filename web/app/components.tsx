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

// Champion badge for non-link text (team names). Uses the blue champ style.
export function Gold({ children }: { children: ReactNode }) {
  return <span className="champ-badge">{children}</span>;
}

// Pass gold = true for any champion; most-titles leaders get the gold leader badge instead.
export const mgrCell = (id: string, name: string, gold = false) => ({
  sv: name,
  d: <ManagerLink id={id} name={name} gold={gold} />,
});
