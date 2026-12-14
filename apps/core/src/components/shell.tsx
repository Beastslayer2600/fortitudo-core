import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/auth";

const NAV = [
  { href: "/", label: "Today" },
  { href: "/chat", label: "Chat" },
  { href: "/drafts", label: "Drafts" },
  { href: "/review", label: "Review" },
  { href: "/jobs", label: "Jobs" },
  { href: "/signal", label: "Signal" },
];

/** The ambient room every Core page sits in: a warm light, slow rings and fine grain. Decorative only. */
export function CoreBackdrop() {
  return (
    <div className="core-bg" aria-hidden="true">
      <div className="core-bg-light" />
      <div className="core-bg-rings">
        <i />
        <i />
        <i />
      </div>
      <div className="core-bg-grain" />
    </div>
  );
}

export function Shell({ active, children }: { active: "today" | "chat" | "drafts" | "admin" | "jobs" | "review" | "signal"; children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col pb-[env(safe-area-inset-bottom)]">
      <CoreBackdrop />
      <header className="core-head">
        <Link href="/" className="core-brand" aria-label="Fortitudo, home">
          <span className="core-mark" aria-hidden="true">
            <i />
          </span>
          <span className="font-serif">Fortitudo</span>
          <span className="core-tag">Core</span>
        </Link>
        <nav className="core-nav" aria-label="Sections">
          {NAV.map((item) => {
            const on = item.label.toLowerCase() === active;
            return (
              <Link key={item.href} href={item.href} aria-current={on ? "page" : undefined} className="core-nav-i">
                {item.label}
              </Link>
            );
          })}
          <form
            action={async () => {
              "use server";
              await signOut({ redirectTo: "/login" });
            }}
          >
            <button type="submit" className="core-nav-i core-out" aria-label="Sign out" title="Sign out">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l5-5-5-5M15 12H4" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <span>Sign out</span>
            </button>
          </form>
        </nav>
      </header>
      <div className="core-page">{children}</div>
    </div>
  );
}
