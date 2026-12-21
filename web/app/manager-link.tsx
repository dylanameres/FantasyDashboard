"use client";

import Link, { useLinkStatus } from "next/link";
import { createContext, useContext, type ReactNode } from "react";
import { managerHref } from "@/lib/links";

const CrownContext = createContext<Set<string>>(new Set());

export function CrownProvider({ ids, children }: { ids: string[]; children: ReactNode }) {
  return <CrownContext.Provider value={new Set(ids)}>{children}</CrownContext.Provider>;
}

/** 👑 for the manager(s) with the most championships. */
export function Crown({ id }: { id: string }) {
  const crowned = useContext(CrownContext).has(id);
  return crowned ? <span title="Most championships" aria-label="Most championships">👑</span> : null;
}

// Must render inside <Link> to read that link's pending state.
function Spinner() {
  const { pending } = useLinkStatus();
  return (
    <span
      aria-hidden
      className={`ml-1.5 inline-block h-3 w-3 animate-spin rounded-full border-2 border-zinc-300 border-t-blue-600 align-[-1px] transition-opacity ${pending ? "opacity-100" : "opacity-0"}`}
    />
  );
}

export function ManagerLink({ id, name }: { id: string; name: string }) {
  return (
    <span className="whitespace-nowrap">
      <Link href={managerHref(id)} className="font-medium text-blue-700 hover:underline">
        {name}
        <Spinner />
      </Link>
      {useContext(CrownContext).has(id) && <span className="ml-1" title="Most championships">👑</span>}
    </span>
  );
}
