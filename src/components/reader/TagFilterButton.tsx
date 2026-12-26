import { useMemo, useState } from "react";
import { Check, ChevronDown, Search, Tag, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { TagFacet } from "@/lib/pieces";
import { cn } from "@/lib/utils";

export interface TagFilterButtonProps {
  tagCounts: TagFacet[];
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
}

/**
 * Multi-select tag filter dropdown sorted highest-to-lowest usage count,
 * with prefix typing so entering "k" surfaces all tags starting with "k".
 */
export function TagFilterButton({
  tagCounts,
  selectedTags,
  onToggleTag,
  onClearTags,
}: TagFilterButtonProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const orderedTags = useMemo(
    () =>
      [...tagCounts].sort((a, b) =>
        b.count !== a.count
          ? b.count - a.count
          : a.tag.localeCompare(b.tag, undefined, { sensitivity: "base" }),
      ),
    [tagCounts],
  );

  const normalizedQuery = query.trim().toLowerCase();
  const visibleTags = useMemo(() => {
    if (!normalizedQuery) return orderedTags;
    return orderedTags.filter((entry) => entry.tag.toLowerCase().startsWith(normalizedQuery));
  }, [orderedTags, normalizedQuery]);

  return (
    <div className="grid gap-1.5 text-xs">
      <span className="text-muted-foreground">Tags / Genre</span>
      <Popover
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) setQuery("");
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-expanded={open}
            aria-label={
              selectedTags.length > 0
                ? `Filter by tags (${selectedTags.length} selected)`
                : "Filter by tags"
            }
            className={cn(
              "inline-flex h-9 w-full items-center justify-between gap-2 rounded-lg border bg-background/80 px-3 text-left text-xs outline-none transition-colors hover:border-paper/50 focus-visible:border-primary",
              selectedTags.length > 0
                ? "border-primary/70 text-foreground"
                : "border-border text-foreground",
            )}
          >
            <span className="inline-flex min-w-0 items-center gap-1.5 truncate">
              <Tag className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">
                {selectedTags.length === 0
                  ? "All tags"
                  : selectedTags.length === 1
                    ? selectedTags[0]
                    : `${selectedTags.length} tags selected`}
              </span>
            </span>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform",
                open && "rotate-180",
              )}
            />
          </button>
        </PopoverTrigger>

        <PopoverContent
          align="start"
          sideOffset={6}
          className="w-72 overflow-hidden rounded-xl border border-border bg-card/95 p-0 shadow-panel backdrop-blur-md"
        >
          {/* Prefix search input */}
          <div className="flex items-center gap-2 border-b border-border/70 px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type starting letters (e.g. k)…"
              aria-label="Search tags by starting letters"
              className="w-full bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear tag search"
                className="text-muted-foreground transition-colors hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>

          {/* Ranked tag list */}
          <div className="max-h-60 overflow-y-auto p-1.5" role="group" aria-label="Available tags">
            {visibleTags.length === 0 ? (
              <p className="px-2.5 py-6 text-center text-xs text-muted-foreground">
                {normalizedQuery
                  ? `No tags starting with “${query.trim()}”`
                  : "No tags available yet"}
              </p>
            ) : (
              visibleTags.map((entry) => {
                const active = selectedTags.includes(entry.tag);
                return (
                  <button
                    key={entry.tag}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onToggleTag(entry.tag)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors",
                      active
                        ? "bg-primary/15 text-foreground"
                        : "text-foreground/85 hover:bg-accent/60 hover:text-foreground",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className={cn(
                          "flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background/60",
                        )}
                      >
                        {active ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
                      </span>
                      <span className="truncate">{entry.tag}</span>
                    </span>
                    {entry.count > 0 ? (
                      <span className="shrink-0 font-mono text-[10px] tabular-nums text-muted-foreground">
                        {entry.count}
                      </span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>

          {selectedTags.length > 0 ? (
            <div className="flex items-center justify-between border-t border-border/70 bg-background/40 px-3 py-2 text-[11px]">
              <span className="text-muted-foreground">
                {selectedTags.length} selected
              </span>
              <button
                type="button"
                onClick={onClearTags}
                className="text-primary transition-colors hover:underline"
              >
                Clear tags
              </button>
            </div>
          ) : null}
        </PopoverContent>
      </Popover>
    </div>
  );
}
