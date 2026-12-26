import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, ListOrdered, Music2, Search, Shuffle, SlidersHorizontal, X } from "lucide-react";

import { AmbientDust } from "@/components/AmbientDust";
import { Wordmark } from "@/components/Wordmark";
import { FullscreenToggle } from "@/components/FullscreenToggle";
import { HeaderAccountMenu } from "@/components/HeaderAccountMenu";
import { ThemeToggle } from "@/components/reader/ThemeToggle";
import { TagFilterButton } from "@/components/reader/TagFilterButton";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";
import {
  PUBLIC_COLLECTIONS,
  excerpt,
  fetchDiscoverPage,
  fetchFilterOptions,
  normalizeTags,
  parseCollection,
  pieceDisplayTitle,
  type Collection,
  type DiscoveredPiece,
} from "@/lib/pieces";
import { parseOrder, type ReadingOrder } from "@/lib/sequence";
import { cn } from "@/lib/utils";

function cleanParam(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

export const Route = createFileRoute("/read/$collection")({
  validateSearch: (search: Record<string, unknown>) => ({
    order: parseOrder(search["order"]),
    writer: cleanParam(search["writer"]),
    originalAuthor: cleanParam(search["originalAuthor"]),
    tags: cleanParam(search["tags"]),
  }),
  head: ({ params }) => {
    const c = parseCollection(params.collection);
    const label = c ? PUBLIC_COLLECTIONS[c].label : "the archive";
    return {
      meta: [
        { title: `${label} — Marginalia` },
        {
          name: "description",
          content: `Browse ${label} in Marginalia, filter by writer or genre, and read each piece with its own music.`,
        },
        { property: "og:title", content: `${label} — Marginalia` },
        {
          property: "og:description",
          content: `Browse ${label} in Marginalia, filter by writer or genre, and read each piece with its own music.`,
        },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
    };
  },
  component: CommunityFeedPage,
});

function CommunityFeedPage() {
  const { collection: raw } = Route.useParams();
  const collection = parseCollection(raw);
  if (!collection) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
        <Link to="/">
          <Wordmark className="text-4xl" />
        </Link>
        <p className="font-serif text-2xl italic">no such collection</p>
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">
          ← back
        </Link>
      </div>
    );
  }
  return <CommunityFeed collection={collection} />;
}

const DISCOVER_PAGE_SIZE = 12;

function CommunityFeed({ collection }: { collection: Collection }) {
  const search = Route.useSearch();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { theme, setGlobalTheme } = useTheme();
  const [shuffleSeed, setShuffleSeed] = useState(0);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  const order: ReadingOrder = search.order ?? "linear";
  const selectedTags = useMemo(
    () => (search.tags ? normalizeTags(search.tags.split(",")) : []),
    [search.tags],
  );

  const filtersQuery = useQuery({
    queryKey: ["piece-filters", collection],
    queryFn: () => fetchFilterOptions(collection),
  });

  const piecesQuery = useInfiniteQuery({
    queryKey: [
      "discover-pieces",
      collection,
      search.writer ?? "",
      collection === "loved" ? (search.originalAuthor ?? "") : "",
      selectedTags.join(","),
      debouncedQuery,
      order,
      shuffleSeed,
    ],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchDiscoverPage({
        collection,
        writer: search.writer,
        originalAuthor: collection === "loved" ? search.originalAuthor : undefined,
        tags: selectedTags,
        q: debouncedQuery || undefined,
        order: order === "random" ? "random" : "in_order",
        limit: order === "random" ? 50 : DISCOVER_PAGE_SIZE,
        page: pageParam,
      }),
    getNextPageParam: (lastPage) =>
      order === "linear" && lastPage.hasMore ? lastPage.page + 1 : undefined,
  });

  const filterOptions = filtersQuery.data;
  const pieces = useMemo(
    () => piecesQuery.data?.pages.flatMap((page) => page.pieces) ?? [],
    [piecesQuery.data],
  );
  const totalCount = piecesQuery.data?.pages[0]?.total ?? pieces.length;
  const hasFilters = Boolean(
    search.writer ||
      (collection === "loved" && search.originalAuthor) ||
      selectedTags.length > 0 ||
      debouncedQuery,
  );

  function updateSearch(patch: {
    order?: ReadingOrder;
    writer?: string | undefined;
    originalAuthor?: string | undefined;
    tags?: string | undefined;
  }) {
    navigate({
      to: "/read/$collection",
      params: { collection },
      search: {
        order: patch.order ?? order,
        writer: "writer" in patch ? patch.writer : search.writer,
        originalAuthor: "originalAuthor" in patch ? patch.originalAuthor : search.originalAuthor,
        tags: "tags" in patch ? patch.tags : search.tags,
      },
      replace: true,
    });
  }

  function toggleTag(tag: string) {
    const next = selectedTags.includes(tag)
      ? selectedTags.filter((t) => t !== tag)
      : [...selectedTags, tag];
    updateSearch({ tags: next.length > 0 ? next.join(",") : undefined });
  }

  function clearFilters() {
    setSearchInput("");
    setDebouncedQuery("");
    updateSearch({ writer: undefined, originalAuthor: undefined, tags: undefined });
  }

  function selectOrder(nextOrder: ReadingOrder) {
    if (nextOrder === "random" && order === "random") {
      setShuffleSeed((s) => s + 1);
    }
    updateSearch({ order: nextOrder });
  }

  return (
    <div className="relative isolate flex min-h-screen flex-col overflow-x-hidden transition-colors duration-500">
      <AmbientDust />
      <div className="pointer-events-none fixed inset-0 vignette" />

      {/* top nav */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border/60 bg-background/85 px-4 py-4 backdrop-blur sm:px-8">
        <Link to="/" aria-label="Home">
          <Wordmark className="text-2xl" />
        </Link>

        <nav
          className="hidden items-center gap-1 rounded-full border border-border p-1 text-xs sm:flex"
          aria-label="Collection"
        >
          {(["own", "loved"] as const).map((c) => (
            <Link
              key={c}
              to="/read/$collection"
              params={{ collection: c }}
              search={{ order, writer: undefined, originalAuthor: undefined, tags: undefined }}
              className={cn(
                "rounded-full px-3.5 py-1.5 transition-colors",
                collection === c
                  ? "bg-paper text-ink"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {PUBLIC_COLLECTIONS[c].label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2 text-xs">
          <FullscreenToggle />
          <ThemeToggle current={theme} onSelect={setGlobalTheme} iconOnly />
          <HeaderAccountMenu />
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-5xl flex-1 px-4 py-10 sm:px-8 sm:py-14">
        {/* mobile collection switcher */}
        <nav
          className="mb-6 flex items-center gap-1 rounded-full border border-border p-1 text-xs sm:hidden"
          aria-label="Collection"
        >
          {(["own", "loved"] as const).map((c) => (
            <Link
              key={c}
              to="/read/$collection"
              params={{ collection: c }}
              search={{ order, writer: undefined, originalAuthor: undefined, tags: undefined }}
              className={cn(
                "flex-1 rounded-full px-3 py-1.5 text-center transition-colors",
                collection === c
                  ? "bg-paper text-ink"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {PUBLIC_COLLECTIONS[c].label}
            </Link>
          ))}
        </nav>

        {/* page heading */}
        <div className="max-w-2xl">
          <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-muted-foreground">
            community archive
          </p>
          <h1 className="mt-2 font-serif text-4xl font-light italic text-paper sm:text-5xl">
            {PUBLIC_COLLECTIONS[collection].label}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {PUBLIC_COLLECTIONS[collection].blurb}
          </p>
        </div>

        {/* 2-step filter + order bar */}
        <section
          aria-label="Filter and order pieces"
          className="mt-8 overflow-hidden rounded-2xl border border-border bg-card/40 backdrop-blur-sm"
        >
          {/* Step 1: Filters */}
          <div className="space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-muted-foreground">
                <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />
                filter
              </span>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                  clear filters
                </button>
              ) : null}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search title, words, author, or source…"
                aria-label="Search pieces"
                className="h-9 w-full rounded-lg border border-border bg-background/80 pl-9 pr-8 text-xs text-foreground outline-none transition-colors placeholder:text-muted-foreground focus:border-primary"
              />
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setDebouncedQuery("");
                  }}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              ) : null}
            </div>

            <div
              className={cn(
                "grid gap-3 sm:grid-cols-2",
                collection === "loved" ? "lg:grid-cols-3 lg:max-w-4xl" : "lg:max-w-2xl",
              )}
            >
              {collection === "loved" ? (
                <label className="grid gap-1.5 text-xs">
                  <span className="text-muted-foreground">Original Author</span>
                  <select
                    value={search.originalAuthor ?? ""}
                    onChange={(e) =>
                      updateSearch({ originalAuthor: e.target.value || undefined })
                    }
                    className="h-9 rounded-lg border border-border bg-background/80 px-3 text-xs text-foreground outline-none transition-colors focus:border-primary"
                  >
                    <option value="">All authors</option>
                    {(filterOptions?.originalAuthors ?? []).map((author) => (
                      <option key={author} value={author}>
                        {author}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}

              <label className="grid gap-1.5 text-xs">
                <span className="text-muted-foreground">
                  {collection === "loved" ? "Shared By (Curator)" : "Writer"}
                </span>
                <select
                  value={search.writer ?? ""}
                  onChange={(e) => updateSearch({ writer: e.target.value || undefined })}
                  className="h-9 rounded-lg border border-border bg-background/80 px-3 text-xs text-foreground outline-none transition-colors focus:border-primary"
                >
                  <option value="">
                    {collection === "loved" ? "All curators" : "All writers"}
                  </option>
                  {(filterOptions?.writers ?? []).map((writer) => (
                    <option key={writer.id} value={writer.id}>
                      {writer.displayName}
                    </option>
                  ))}
                </select>
              </label>

              <TagFilterButton
                tagCounts={filterOptions?.tagCounts ?? []}
                selectedTags={selectedTags}
                onToggleTag={toggleTag}
                onClearTags={() => updateSearch({ tags: undefined })}
              />
            </div>

            {selectedTags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {selectedTags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => toggleTag(tag)}
                    aria-label={`Remove tag filter ${tag}`}
                    className="inline-flex items-center gap-1 rounded-full border border-primary bg-primary px-3 py-1 text-xs text-primary-foreground transition-colors hover:bg-primary/90"
                  >
                    {tag}
                    <X className="h-3 w-3" />
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          {/* Step 2: Order toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-background/40 px-4 py-3 sm:px-5">
            <span className="text-xs text-muted-foreground">
              {piecesQuery.isLoading
                ? "loading pieces…"
                : pieces.length < totalCount
                  ? `showing ${pieces.length} of ${totalCount} pieces`
                  : `${totalCount} ${totalCount === 1 ? "piece" : "pieces"}`}
            </span>

            <div className="inline-flex items-center gap-1 rounded-full border border-border p-1 text-xs">
              <button
                type="button"
                aria-pressed={order === "linear"}
                onClick={() => selectOrder("linear")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors",
                  order === "linear"
                    ? "bg-paper text-ink"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <ListOrdered className="h-3.5 w-3.5" />
                In Order
              </button>
              <button
                type="button"
                aria-pressed={order === "random"}
                onClick={() => selectOrder("random")}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full px-3 py-1 transition-colors",
                  order === "random"
                    ? "bg-paper text-ink"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                <Shuffle className="h-3.5 w-3.5" />
                Random
              </button>
            </div>
          </div>
        </section>

        {/* Results */}
        <section className="mt-8" aria-label="Pieces">
          {piecesQuery.isError ? (
            <div className="rounded-2xl border border-border p-10 text-center">
              <p className="font-serif text-2xl italic">couldn't open the archive</p>
              <p className="mt-2 text-xs text-muted-foreground">
                Please try again in a moment.
              </p>
            </div>
          ) : piecesQuery.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="h-48 animate-pulse rounded-2xl border border-border bg-card/30"
                />
              ))}
            </div>
          ) : pieces.length === 0 ? (
            <div className="rounded-2xl border border-border p-12 text-center">
              <p className="font-serif text-2xl italic">
                {hasFilters
                  ? "no pieces match those filters"
                  : `nothing in ${PUBLIC_COLLECTIONS[collection].label} yet`}
              </p>
              <div className="mt-4 flex justify-center gap-4 text-sm">
                {hasFilters ? (
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="text-primary hover:underline"
                  >
                    clear filters
                  </button>
                ) : user ? (
                  <Link
                    to="/studio/new"
                    search={{ collection }}
                    className="text-primary hover:underline"
                  >
                    add the first piece →
                  </Link>
                ) : null}
              </div>
            </div>
          ) : (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                {pieces.map((piece) => (
                  <PieceCard
                    key={piece.id}
                    piece={piece}
                    collection={collection}
                    order={order}
                    writer={search.writer}
                    originalAuthor={collection === "loved" ? search.originalAuthor : undefined}
                    tags={selectedTags.length > 0 ? selectedTags.join(",") : undefined}
                  />
                ))}
              </div>
              {piecesQuery.hasNextPage ? (
                <div className="mt-8 flex justify-center">
                  <button
                    type="button"
                    disabled={piecesQuery.isFetchingNextPage}
                    onClick={() => void piecesQuery.fetchNextPage()}
                    className="rounded-full border border-border bg-card/60 px-6 py-2 text-xs text-foreground transition-colors hover:border-primary hover:bg-primary/10 disabled:opacity-50"
                  >
                    {piecesQuery.isFetchingNextPage
                      ? "loading more…"
                      : `load more (${totalCount - pieces.length} left)`}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </section>
      </main>
    </div>
  );
}

function PieceCard({
  piece,
  collection,
  order,
  writer,
  originalAuthor,
  tags,
}: {
  piece: DiscoveredPiece;
  collection: Collection;
  order: ReadingOrder;
  writer?: string | undefined;
  originalAuthor?: string | undefined;
  tags?: string | undefined;
}) {
  const hasMusic = Boolean(piece.music_storage_path || piece.music_url);

  return (
    <Link
      to="/p/$pieceId"
      params={{ pieceId: piece.id }}
      search={{
        order,
        writer,
        originalAuthor,
        tags,
        from: "discover",
      }}
      className={cn(
        "group flex h-full flex-col justify-between rounded-2xl border border-border bg-card/35 p-6 transition-all",
        "hover:border-primary/60 hover:bg-card/65",
      )}
    >
      <div>
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-serif text-2xl font-light italic leading-snug text-paper transition-colors group-hover:text-primary">
            {pieceDisplayTitle(piece)}
          </h2>
          <ArrowRight className="mt-1.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary" />
        </div>

        {/* Attributions */}
        {collection === "loved" ? (
          <div className="mt-2 space-y-0.5">
            {piece.original_author ? (
              <p className="text-sm text-primary">by {piece.original_author}</p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              Curated by {piece.author.displayName}
            </p>
          </div>
        ) : (
          <p className="mt-2 text-xs text-muted-foreground">
            by {piece.author.displayName}
          </p>
        )}

        <p className="mt-4 line-clamp-3 font-serif text-base leading-relaxed text-paper/80">
          {excerpt(piece.body, 180)}
        </p>
      </div>

      <div className="mt-5 flex items-center justify-between gap-2 pt-3">
        <div className="flex flex-wrap gap-1.5">
          {(piece.tags ?? []).slice(0, 4).map((tag) => (
            <span
              key={tag}
              className="rounded-full border border-border/80 px-2.5 py-0.5 text-[11px] text-muted-foreground"
            >
              {tag}
            </span>
          ))}
        </div>
        {hasMusic ? (
          <Music2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="Has music" />
        ) : null}
      </div>
    </Link>
  );
}
