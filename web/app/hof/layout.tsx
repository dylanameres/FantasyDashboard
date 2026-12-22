import type { ReactNode } from "react";
import { HofTabs } from "./hof-tabs";

export default function HofLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <div className="hof-shimmer rounded-2xl px-5 py-6 sm:px-8 sm:py-8">
        <h1 className="text-2xl font-bold sm:text-4xl">🏛️ Hall of Fame</h1>
        <p className="mt-1 text-sm text-purple-100 sm:text-base">The champions and the legendary performances in league history.</p>
      </div>
      <HofTabs />
      {children}
    </>
  );
}
