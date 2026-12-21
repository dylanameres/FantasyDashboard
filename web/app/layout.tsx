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
  ["/draft", "Draft"],
  ["/compare", "Compare"],
  ["/records", "Records"],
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
          <nav className="mx-auto flex max-w-5xl items-center gap-6 px-4 py-3">
            <span className="font-bold">🏈 League History</span>
            {links.map(([href, label]) => (
              <Link key={href} href={href} className="text-sm text-zinc-600 hover:text-zinc-900">
                {label}
              </Link>
            ))}
            <ThemeToggle />
          </nav>
        </header>
        <CrownProvider ids={crowned}>
          <main className="mx-auto max-w-5xl space-y-8 px-4 py-8">{children}</main>
        </CrownProvider>
      </body>
    </html>
  );
}
