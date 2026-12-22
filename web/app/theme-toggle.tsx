"use client";

import { useEffect, useState } from "react";

type Pref = "light" | "dark" | "system";
const KEY = "theme";

// Keep in sync with THEME_SCRIPT in layout.tsx. With no device signal we fall back to dark.
function apply(pref: Pref) {
  const light = pref === "light" || (pref === "system" && window.matchMedia("(prefers-color-scheme: light)").matches);
  document.documentElement.classList.toggle("dark", !light);
}

const OPTIONS: { value: Pref; label: string; icon: string }[] = [
  { value: "light", label: "Light", icon: "☀️" },
  { value: "dark", label: "Dark", icon: "🌙" },
  { value: "system", label: "System", icon: "💻" },
];

export function ThemeToggle() {
  // null until mounted, so server and first client render match
  const [pref, setPref] = useState<Pref | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(KEY);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading localStorage is only possible after mount
    setPref(saved === "light" || saved === "dark" ? saved : "system");
  }, []);

  // While on "System", follow the device live.
  useEffect(() => {
    if (pref !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = () => apply("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [pref]);

  function choose(next: Pref) {
    setPref(next);
    if (next === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, next);
    apply(next);
  }

  return (
    <div role="group" aria-label="Theme" className="order-2 ml-auto flex overflow-hidden sm:order-3 rounded-full border border-zinc-300 text-xs">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => choose(o.value)}
          aria-pressed={pref === o.value}
          title={o.label}
          className={`px-3 py-1.5 sm:px-2.5 sm:py-1 ${pref === o.value ? "bg-zinc-900 text-white" : "text-zinc-500 hover:text-zinc-900"}`}
        >
          <span aria-hidden>{o.icon}</span>
          <span className="sr-only">{o.label}</span>
        </button>
      ))}
    </div>
  );
}
