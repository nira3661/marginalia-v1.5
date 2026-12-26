import { Link, useRouterState } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { HeaderAccountMenu } from "@/components/HeaderAccountMenu";
import { ProfileDust } from "@/components/ProfileDust";
import { ThemeToggle } from "@/components/reader/ThemeToggle";
import { Wordmark } from "@/components/Wordmark";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";
import { cn } from "@/lib/utils";

const STUDIO_TABS = [
  { to: "/studio", label: "My Studio" },
  { to: "/studio/profile", label: "Edit profile" },
] as const;

/** Frame for authenticated user's private studio desk, styled cohesively with /read/:collection. */
export function StudioShell({
  children,
  title,
  eyebrow = "private desk",
  subtitle,
}: {
  children: ReactNode;
  title: string;
  eyebrow?: string;
  subtitle?: string;
}) {
  const { loading } = useAuth();
  const { theme, setGlobalTheme } = useTheme();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const normalizedPath = pathname.replace(/\/+$/, "");
  const isProfile = normalizedPath.startsWith("/studio/profile");
  const isStudioHome = normalizedPath === "/studio";

  return (
    <div className="relative isolate flex min-h-screen flex-col overflow-x-hidden transition-colors duration-500">
      {isProfile || isStudioHome ? <ProfileDust /> : null}
      <div className="pointer-events-none fixed inset-0 vignette" />

      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border/60 bg-background/85 px-4 py-4 backdrop-blur sm:grid sm:grid-cols-[1fr_auto_1fr] sm:px-8">
        <Link to="/" aria-label="Home" className="justify-self-start">
          <Wordmark className="text-2xl" />
        </Link>

        <nav
          className="hidden items-center gap-1 justify-self-center rounded-full border border-border p-1 text-xs sm:flex"
          aria-label="Studio"
        >
          {STUDIO_TABS.map((tab) => {
            const active = tab.to === "/studio/profile" ? isProfile : !isProfile;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={cn(
                  "rounded-full px-3.5 py-1.5 transition-colors",
                  active ? "bg-paper text-ink" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 justify-self-end text-xs">
          <ThemeToggle current={theme} onSelect={setGlobalTheme} iconOnly />
          <HeaderAccountMenu showStudioLink={false} />
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-8">
        {/* mobile studio switcher */}
        <nav
          className="mb-6 flex items-center gap-1 rounded-full border border-border p-1 text-xs sm:hidden"
          aria-label="Studio"
        >
          {STUDIO_TABS.map((tab) => {
            const active = tab.to === "/studio/profile" ? isProfile : !isProfile;
            return (
              <Link
                key={tab.to}
                to={tab.to}
                className={cn(
                  "flex-1 rounded-full px-3 py-1.5 text-center transition-colors",
                  active ? "bg-paper text-ink" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>

        {/* page heading matching /read/:collection */}
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-muted-foreground">
            {eyebrow}
          </p>
          <h1 className="mt-2 font-serif text-4xl font-light italic text-paper sm:text-5xl">
            {title}
          </h1>
          {subtitle ? <p className="mt-2 text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>

        <div className="mt-8">
          {loading ? (
            <p className="text-sm text-muted-foreground">loading…</p>
          ) : (
            children
          )}
        </div>
      </main>
    </div>
  );
}
