import { useState } from "react";
import { Minus, MoveHorizontal, Plus, Type } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export const READER_PREFS_STORAGE_KEY = "marginalia:reader_prefs";

export type ReaderWidth = "narrow" | "medium" | "wide";

export interface ReaderPrefs {
  /** Font scale index: 0 (small) .. 4 (xl), default 2. */
  fontScale: number;
  width: ReaderWidth;
}

export const DEFAULT_READER_PREFS: ReaderPrefs = {
  fontScale: 2,
  width: "medium",
};

export const FONT_SCALE_CLASSES = [
  "text-base leading-[1.7] sm:text-lg",
  "text-lg leading-[1.72] sm:text-[1.15rem]",
  "text-xl leading-[1.75] sm:text-[1.35rem]",
  "text-[1.3rem] leading-[1.75] sm:text-[1.5rem]",
  "text-[1.45rem] leading-[1.78] sm:text-[1.7rem]",
] as const;

export const WIDTH_CLASSES: Record<ReaderWidth, string> = {
  narrow: "max-w-xl",
  medium: "max-w-2xl",
  wide: "max-w-4xl",
};

export function loadReaderPrefs(): ReaderPrefs {
  if (typeof window === "undefined") return DEFAULT_READER_PREFS;
  try {
    const raw = window.localStorage.getItem(READER_PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_READER_PREFS;
    const parsed = JSON.parse(raw) as Partial<ReaderPrefs>;
    const fontScale =
      typeof parsed.fontScale === "number" && Number.isInteger(parsed.fontScale)
        ? Math.min(FONT_SCALE_CLASSES.length - 1, Math.max(0, parsed.fontScale))
        : DEFAULT_READER_PREFS.fontScale;
    const width: ReaderWidth =
      parsed.width === "narrow" || parsed.width === "medium" || parsed.width === "wide"
        ? parsed.width
        : DEFAULT_READER_PREFS.width;
    return { fontScale, width };
  } catch {
    return DEFAULT_READER_PREFS;
  }
}

export function saveReaderPrefs(prefs: ReaderPrefs): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(READER_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
}

export function ReaderTypographyControls({
  prefs,
  onChange,
}: {
  prefs: ReaderPrefs;
  onChange: (next: ReaderPrefs) => void;
}) {
  const [open, setOpen] = useState(false);

  const update = (patch: Partial<ReaderPrefs>) => {
    const next = { ...prefs, ...patch };
    saveReaderPrefs(next);
    onChange(next);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <Tooltip>
        <TooltipTrigger asChild>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Reading text settings"
              aria-expanded={open}
              className="pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-foreground/70 transition-colors hover:bg-accent/50 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            >
              <Type className="h-4 w-4" />
            </button>
          </PopoverTrigger>
        </TooltipTrigger>
        <TooltipContent
          side="bottom"
          sideOffset={8}
          className="rounded-full border border-border bg-card/95 px-2.5 py-1 text-[11px] font-medium text-foreground shadow-sm backdrop-blur-md"
        >
          Text size & width
        </TooltipContent>
      </Tooltip>

      <PopoverContent
        align="end"
        sideOffset={8}
        className="w-60 space-y-4 rounded-xl border border-border bg-card/95 p-3.5 text-xs shadow-panel backdrop-blur-md"
      >
        <div className="space-y-2">
          <div className="flex items-center justify-between text-muted-foreground">
            <span>Text size</span>
            <span className="font-mono text-[10px]">
              {Math.round((0.85 + prefs.fontScale * 0.1) * 100)}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Decrease text size"
              disabled={prefs.fontScale <= 0}
              onClick={() => update({ fontScale: Math.max(0, prefs.fontScale - 1) })}
              className="flex h-8 flex-1 items-center justify-center rounded-lg border border-border bg-background/60 transition-colors hover:border-paper/50 disabled:opacity-35"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              aria-label="Reset text size"
              onClick={() => update({ fontScale: DEFAULT_READER_PREFS.fontScale })}
              className="flex h-8 flex-1 items-center justify-center rounded-lg border border-border bg-background/60 font-serif text-sm italic transition-colors hover:border-paper/50"
            >
              Aa
            </button>
            <button
              type="button"
              aria-label="Increase text size"
              disabled={prefs.fontScale >= FONT_SCALE_CLASSES.length - 1}
              onClick={() =>
                update({
                  fontScale: Math.min(FONT_SCALE_CLASSES.length - 1, prefs.fontScale + 1),
                })
              }
              className="flex h-8 flex-1 items-center justify-center rounded-lg border border-border bg-background/60 transition-colors hover:border-paper/50 disabled:opacity-35"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <MoveHorizontal className="h-3 w-3" /> Line width
          </span>
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-border p-1">
            {(["narrow", "medium", "wide"] as const).map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={prefs.width === w}
                onClick={() => update({ width: w })}
                className={cn(
                  "rounded-md py-1 text-[11px] capitalize transition-colors",
                  prefs.width === w
                    ? "bg-paper text-ink"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {w}
              </button>
            ))}
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
