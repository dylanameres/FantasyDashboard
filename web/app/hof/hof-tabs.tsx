"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const TABS = [
  { href: "/hof", label: "Winners", icon: "🏆" },
  { href: "/hof/performances", label: "Performances", icon: "🔥" },
];

export function HofTabs() {
  const pathname = usePathname();
  return (
    <div role="tablist" className="flex gap-2">
      {TABS.map((t) => {
        const active = pathname === t.href;
        return (
          <Link
            key={t.href}
            href={t.href}
            role="tab"
            aria-selected={active}
            className={`whitespace-nowrap rounded-full px-4 py-2 text-sm font-semibold transition ${
              active
                ? "hof-shimmer"
                : "border border-purple-300/60 text-purple-700 hover:bg-purple-500/10 dark:border-purple-400/40 dark:text-purple-300"
            }`}
          >
            {t.icon} {t.label}
          </Link>
        );
      })}
    </div>
  );
}
