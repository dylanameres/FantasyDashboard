"use client";

import Link, { useLinkStatus } from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { managerHref } from "@/lib/links";

const CrownContext = createContext<Set<string>>(new Set());

export function CrownProvider({ ids, children }: { ids: string[]; children: ReactNode }) {
  return <CrownContext.Provider value={new Set(ids)}>{children}</CrownContext.Provider>;
}

/** Glowing blue badge for the manager(s) with the most championships. */
export function LeaderBadge({ id, children }: { id: string; children: ReactNode }) {
  const crowned = useContext(CrownContext).has(id);
  return crowned ? (
    <span className="leader-badge" title="Most championships">
      {children}
    </span>
  ) : (
    <>{children}</>
  );
}

// Must render inside <Link> to read that link's pending state.
function Spinner() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`ml-1.5 inline-block h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-zinc-300 border-t-blue-600 align-[-1px] transition-opacity ${pending ? "opacity-100" : "opacity-0"}`}
    />
  );
}

export function ManagerLink({ id, name, gold = false }: { id: string; name: string; gold?: boolean }) {
  const crowned = useContext(CrownContext).has(id);
  const label = crowned ? (
    <span className="leader-badge" title="Most championships">
      {name}
    </span>
  ) : gold ? (
    <span className="champ-badge">{name}</span>
  ) : (
    name
  );

  return (
    <Link
      href={managerHref(id)}
      className="inline-flex items-center whitespace-nowrap font-medium text-blue-700 hover:underline"
    >
      {label}
      <Spinner />
    </Link>
  );
}
