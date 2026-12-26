import { useEffect, useState } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface FullscreenToggleProps {
  className?: string;
}

/**
 * Minimal, theme-aware fullscreen toggle button using the native Fullscreen API.
 * Gracefully hides when `document.fullscreenEnabled` is false or unavailable.
 */
export function FullscreenToggle({ className }: FullscreenToggleProps) {
  const [isSupported, setIsSupported] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (typeof document === "undefined") return;
    const supported = Boolean(
      document.fullscreenEnabled && typeof document.documentElement?.requestFullscreen === "function",
    );
    setIsSupported(supported);
    if (!supported) return;

    const syncState = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };

    syncState();
    document.addEventListener("fullscreenchange", syncState);
    return () => {
      document.removeEventListener("fullscreenchange", syncState);
    };
  }, []);

  if (!isSupported) return null;

  const handleToggle = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Browser may block fullscreen transitions; keep UI synced via fullscreenchange.
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
  };

  const label = isFullscreen ? "Exit fullscreen" : "Enter fullscreen";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={handleToggle}
          aria-label={label}
          aria-pressed={isFullscreen}
          className={cn(
            "pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            className,
          )}
        >
          <svg
            viewBox="0 0 18 18"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
            className="h-4 w-4"
          >
            {isFullscreen ? (
              <>
                <path d="M6.5 2.5V5.5C6.5 6.05 6.05 6.5 5.5 6.5H2.5" />
                <path d="M15.5 6.5H12.5C11.95 6.5 11.5 6.05 11.5 5.5V2.5" />
                <path d="M11.5 15.5V12.5C11.5 11.95 11.95 11.5 12.5 11.5H15.5" />
                <path d="M2.5 11.5H5.5C6.05 11.5 6.5 11.95 6.5 12.5V15.5" />
              </>
            ) : (
              <>
                <path d="M2.5 6.5V3.5C2.5 2.95 2.95 2.5 3.5 2.5H6.5" />
                <path d="M11.5 2.5H14.5C15.05 2.5 15.5 2.95 15.5 3.5V6.5" />
                <path d="M15.5 11.5V14.5C15.5 15.05 15.05 15.5 14.5 15.5H11.5" />
                <path d="M6.5 15.5H3.5C2.95 15.5 2.5 15.05 2.5 14.5V11.5" />
              </>
            )}
          </svg>
        </button>
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        sideOffset={8}
        className="rounded-full border border-border bg-card/95 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-sm backdrop-blur-md"
      >
        {label}
      </TooltipContent>
    </Tooltip>
  );
}
