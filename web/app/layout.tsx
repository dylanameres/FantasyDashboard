import type { Metadata } from "next";
import Link from "next/link";
import { getCrownedIds } from "@/lib/crowns";
import { CrownProvider } from "./manager-link";
import { ThemeToggle } from "./theme-toggle";
import "./globals.css";

export const metadata: Metadata = {
  title: "League History",
  description: "All-time fantasy football league history and stats",
};

const links = [
  ["/", "All-Time"],
  ["/managers", "Managers"],
  ["/seasons", "Seasons"],
  ["/power", "Power"],
  ["/draft", "Draft"],
  ["/trades", "Trades"],
  ["/compare", "Compare"],
  ["/records", "Records"],
  ["/hof", "HOF"],
];

// Runs before first paint so the page never flashes the wrong theme.
// Saved choice wins; otherwise follow the device; with no device signal, dark.
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("theme");var light=t==="light"||(t!=="dark"&&window.matchMedia("(prefers-color-scheme: light)").matches);document.documentElement.classList.toggle("dark",!light);}catch(e){document.documentElement.classList.add("dark");}})();`;

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const crowned = await getCrownedIds();
  return (
    <html lang="en" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-full overflow-x-clip bg-zinc-50 text-zinc-900">
        <header className="border-b border-zinc-200 bg-white">
          {/* Phone: brand + theme toggle on row 1, links scroll sideways on row 2. Desktop: one row. */}
          <nav className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-6 gap-y-1 px-4 pt-3 pb-1 sm:flex-nowrap sm:py-3">
            <span className="order-1 whitespace-nowrap font-bold">🏈 League History</span>
            <div className="order-3 -mx-4 flex w-[calc(100%+2rem)] gap-0 overflow-x-auto px-2 sm:order-2 sm:mx-0 sm:w-auto sm:gap-6 sm:overflow-visible sm:px-0">
              {links.map(([href, label]) =>
                href === "/hof" ? (
                  <Link
                    key={href}
                    href={href}
                    className="hof-shimmer my-1 mr-1 whitespace-nowrap rounded-full px-3 py-1 text-[13px] font-semibold max-sm:-order-1 sm:my-0 sm:text-sm"
                  >
                    ✨ {label}
                  </Link>
                ) : (
                  <Link
                    key={href}
                    href={href}
                    className="whitespace-nowrap rounded-md px-2 py-2 text-[13px] text-zinc-600 hover:text-zinc-900 sm:p-0 sm:text-sm"
                  >
                    {label}
                  </Link>
                ),
              )}
            </div>
            <ThemeToggle />
          </nav>
        </header>
        <CrownProvider ids={crowned}>
          <main className="mx-auto max-w-5xl space-y-6 px-4 py-5 sm:space-y-8 sm:py-8">{children}</main>
        </CrownProvider>
      </body>
    </html>
  );
}
