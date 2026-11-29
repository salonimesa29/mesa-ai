import type { Metadata } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const fraunces = Fraunces({ subsets: ["latin"], variable: "--font-fraunces", axes: ["SOFT", "opsz"], style: ["normal", "italic"] });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin"], variable: "--font-jakarta" });

export const metadata: Metadata = {
  title: "Glowleaf Creator Desk",
  description: "Upload a creator roster, hear back once: every collaboration confirmed or accounted for.",
};

function Leaf({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <defs>
        <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a9c4a5" />
          <stop offset="1" stopColor="#2f5d50" />
        </linearGradient>
      </defs>
      <path d="M27 4C14 4 5 10 5 20c0 4 2 7 4 8 1-7 6-13 13-16-6 4-10 9-11 16 10 1 17-8 16-24z" fill="url(#lg)" />
    </svg>
  );
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${fraunces.variable} ${jakarta.variable}`}>
      <body className="min-h-screen">
        <div className="relative z-10">
          <header className="mx-auto flex max-w-7xl items-center justify-between px-4 py-5 sm:px-8">
            <Link href="/" className="flex items-center gap-2.5">
              <Leaf className="h-8 w-8" />
              <div className="leading-none">
                <div className="font-display text-xl font-semibold tracking-tight text-forest">Glowleaf</div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-moss/70">Creator Desk</div>
              </div>
            </Link>
            <nav className="flex items-center gap-1 text-sm font-medium text-forest/80">
              <Link href="/" className="rounded-full px-3 py-1.5 hover:bg-mint">New campaign</Link>
              <Link href="/campaigns" className="rounded-full px-3 py-1.5 hover:bg-mint">History</Link>
              <Link href="/how" className="hidden rounded-full px-3 py-1.5 hover:bg-mint sm:inline">How it works</Link>
            </nav>
          </header>
          {children}
          <footer className="mx-auto max-w-7xl px-4 pb-10 pt-16 text-xs text-stone sm:px-8">
            Glowleaf Skincare · Mumbai — creator outreach that never pays above the approved rate.
          </footer>
        </div>
      </body>
    </html>
  );
}
