import { Link } from "@tanstack/react-router";
import { LogIn, LogOut, PenLine, User, UserCog } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/use-auth";
import { getProfileInitials, resolveAvatarUrl } from "@/lib/profile";
import { cn } from "@/lib/utils";

export interface HeaderAccountMenuProps {
  className?: string;
}

/**
 * Cohesive top-right account control for public reading-room headers.
 * - Signed out: quiet bordered "Sign in" pill aligned to h-8.
 * - Signed in: "My Studio" pill + compact circular avatar menu (Edit profile, View profile, Sign out).
 */
export function HeaderAccountMenu({ className }: HeaderAccountMenuProps) {
  const { user, signOut } = useAuth();

  if (!user) {
    return (
      <Link
        to="/auth"
        className={cn(
          "pointer-events-auto inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-background/40 px-3 text-xs font-medium text-foreground/85 backdrop-blur-sm transition-colors hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:px-3.5",
          className,
        )}
      >
        <LogIn className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
        <span>Sign in</span>
      </Link>
    );
  }

  const avatarSrc = resolveAvatarUrl(user.avatarUrl);
  const initials = getProfileInitials(user.displayName, user.username, user.email);
  const heading = (user.displayName || user.username || "Account").trim();
  const subheading = user.username ? `@${user.username}` : user.email;

  return (
    <div className={cn("pointer-events-auto flex shrink-0 items-center gap-2", className)}>
      <Link
        to="/studio"
        className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-background/40 px-3 text-xs font-medium text-foreground/85 backdrop-blur-sm transition-colors hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring sm:px-3.5"
      >
        <PenLine className="h-3.5 w-3.5 opacity-75" aria-hidden="true" />
        <span className="hidden sm:inline">My Studio</span>
        <span className="sm:hidden">Studio</span>
      </Link>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Account menu for ${heading}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-background/40 text-[11px] font-medium text-foreground/85 backdrop-blur-sm transition-colors hover:border-primary hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          >
            {avatarSrc ? (
              <img src={avatarSrc} alt="" className="h-full w-full object-cover" />
            ) : (
              <span aria-hidden="true">{initials}</span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={8}
          className="w-56 rounded-2xl border border-border bg-card/95 p-1.5 shadow-panel backdrop-blur-md"
        >
          <DropdownMenuLabel className="px-2.5 py-2 font-normal">
            <p className="truncate font-serif text-sm italic text-paper">{heading}</p>
            <p className="truncate text-[11px] text-muted-foreground">{subheading}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator className="my-1 bg-border/70" />
          <DropdownMenuItem asChild className="rounded-xl px-2.5 py-2 text-xs">
            <Link to="/studio" className="flex items-center gap-2.5">
              <PenLine className="h-3.5 w-3.5 text-muted-foreground" />
              <span>My Studio</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild className="rounded-xl px-2.5 py-2 text-xs">
            <Link to="/studio/profile" className="flex items-center gap-2.5">
              <UserCog className="h-3.5 w-3.5 text-muted-foreground" />
              <span>Edit profile</span>
            </Link>
          </DropdownMenuItem>
          {user.username ? (
            <DropdownMenuItem asChild className="rounded-xl px-2.5 py-2 text-xs">
              <Link
                to="/$username"
                params={{ username: user.username }}
                className="flex items-center gap-2.5"
              >
                <User className="h-3.5 w-3.5 text-muted-foreground" />
                <span>View profile</span>
              </Link>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator className="my-1 bg-border/70" />
          <DropdownMenuItem
            onSelect={() => signOut()}
            className="flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs text-muted-foreground focus:text-foreground"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
