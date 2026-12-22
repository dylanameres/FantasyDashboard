"use client";

import { useMemo, useState, type ReactNode } from "react";

// A cell is either plain content, or { sv, d } = sort value + what to display.
export type Cell = ReactNode | { sv: number | string | null; d: ReactNode };

const isSv = (c: unknown): c is { sv: number | string | null; d: ReactNode } =>
  typeof c === "object" && c !== null && "sv" in c && "d" in c;

function sortValue(c: Cell): number | string | null {
  if (isSv(c)) return c.sv;
  if (typeof c === "number") return c;
  if (typeof c === "string") {
    const n = Number(c.replace(/,/g, ""));
    return c.trim() !== "" && !Number.isNaN(n) ? n : c.toLowerCase();
  }
  return null;
}

export function Table({
  head, rows, sortable = true, ascFirst = [], mobileHide = [], stickyCol,
}: {
  head: string[]; rows: Cell[][]; sortable?: boolean;
  /** Header names whose first click should sort low -> high (e.g. placement, where 1 is best). */
  ascFirst?: string[];
  /** Header names of columns to hide on phones (e.g. a rank column). */
  mobileHide?: string[];
  /** Column index that stays pinned on the left while scrolling sideways on phones. Defaults to the first visible column. */
  stickyCol?: number;
}) {
  const pinned = stickyCol ?? Math.max(0, head.findIndex((h) => !mobileHide.includes(h)));
  const hide = (i: number) => (mobileHide.includes(head[i]) ? "max-sm:hidden " : "");
  const pin = (i: number, bg: string) =>
    i === pinned ? `max-sm:sticky max-sm:left-0 max-sm:z-[1] ${bg} max-sm:shadow-[1px_0_0_var(--color-zinc-200)] ` : "";
  const [sort, setSort] = useState<{ col: number; dir: 1 | -1 } | null>(null);

  const order = useMemo(() => {
    const idx = rows.map((_, i) => i);
    if (!sort) return idx;
    const { col, dir } = sort;
    return idx.sort((ia, ib) => {
      const x = sortValue(rows[ia][col]);
      const y = sortValue(rows[ib][col]);
      if (x === null && y === null) return 0;
      if (x === null) return 1; // blanks always last
      if (y === null) return -1;
      if (typeof x === "number" && typeof y === "number") return (x - y) * dir;
      return String(x).localeCompare(String(y)) * dir;
    });
  }, [rows, sort]);
  const sorted = order.map((i) => ({ cells: rows[i] }));

  function toggle(col: number) {
    setSort((s) => {
      if (s?.col === col) return { col, dir: (s.dir * -1) as 1 | -1 };
      // numbers start high -> low (unless listed in ascFirst), text starts A -> Z
      if (ascFirst.includes(head[col])) return { col, dir: 1 };
      const first = rows.map((r) => sortValue(r[col])).find((v) => v !== null);
      return { col, dir: typeof first === "string" ? 1 : -1 };
    });
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white">
      <table className="w-full text-left text-[13px] sm:text-sm">
        <thead className="bg-zinc-100 text-[11px] uppercase text-zinc-500 sm:text-xs">
          <tr>
            {head.map((h, i) => {
              const can = sortable && h !== "";
              const active = sort?.col === i;
              return (
                <th
                  key={i}
                  onClick={can ? () => toggle(i) : undefined}
                  aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : undefined}
                  className={`${hide(i)}${pin(i, "bg-zinc-100")}px-2.5 py-2.5 whitespace-nowrap sm:px-3 sm:py-2 ${can ? "cursor-pointer select-none hover:text-zinc-900" : ""} ${active ? "text-zinc-900" : ""}`}
                >
                  {h}
                  {active && <span className="ml-1">{sort!.dir === 1 ? "▲" : "▼"}</span>}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((r, i) => (
            <tr key={i} className="border-t border-zinc-100">
              {r.cells.map((c, j) => (
                <td key={j} className={`${hide(j)}${pin(j, "bg-white")}${j === pinned ? "max-sm:max-w-[8.5rem] " : "max-sm:whitespace-nowrap "}px-2.5 py-2 tabular-nums sm:px-3`}>{isSv(c) ? c.d : c}</td>
              ))}
            </tr>
          ))}
          {sorted.length === 0 && (
            <tr><td colSpan={head.length} className="px-3 py-6 text-center text-zinc-400">No data yet</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
