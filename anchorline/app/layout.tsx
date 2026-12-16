import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });

export const metadata: Metadata = {
  title: "Anchorline Capital · News-driven pilot",
  description: "An autonomous, news-driven US stock pilot on a $100,000 Alpaca paper account.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${jakarta.variable}`}>
      <body className="min-h-screen">
        <header className="border-b border-line bg-white/70">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-8">
            <Link href="/" className="flex items-center gap-2.5">
              <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
                <rect width="32" height="32" rx="7" fill="#14352c" />
                <path d="M16 6v17M10 11h12M8 19c0 4 4 7 8 7s8-3 8-7" stroke="#e4efe8" strokeWidth="2.2" fill="none" strokeLinecap="round" />
              </svg>
              <div className="leading-none">
                <div className="font-display text-xl font-semibold text-forest">Anchorline Capital</div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-moss/80">News-driven pilot · paper account</div>
              </div>
            </Link>
            <nav className="flex gap-1 text-sm font-medium">
              {[["/karthik", "Investment head"], ["/family", "Families"], ["/owner", "Owner"], ["/how", "How it works"]].map(([h, l]) => (
                <Link key={h} href={h} className="rounded-lg px-3 py-1.5 text-forest hover:bg-mint">{l}</Link>
              ))}
            </nav>
          </div>
        </header>
        <main className="mx-auto max-w-7xl px-4 py-8 sm:px-8">{children}</main>
        <footer className="mx-auto max-w-7xl px-4 pb-10 text-xs text-stone sm:px-8">
          Paper trading only (Alpaca paper account, no real money). A learning exercise; nothing here is investment advice.
        </footer>
      </body>
    </html>
  );
}
