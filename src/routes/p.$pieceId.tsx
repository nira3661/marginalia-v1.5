import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, ArrowRight, ListOrdered, MessageCircle, MessageSquarePlus, NotebookPen, ScrollText, Shuffle, PenLine } from "lucide-react";

import { AmbientDust } from "@/components/AmbientDust";
import { Wordmark } from "@/components/Wordmark";
import { AnalysisPanel } from "@/components/reader/AnalysisPanel";
import { BookmarkButton } from "@/components/reader/BookmarkButton";
import { ChatPanel, InkMark } from "@/components/reader/ChatPanel";
import { MarginaliaPanel } from "@/components/reader/MarginaliaPanel";
import { ReadingProgressBar } from "@/components/reader/ReadingProgressBar";
import {
  DEFAULT_READER_PREFS,
  FONT_SCALE_CLASSES,
  ReaderTypographyControls,
  WIDTH_CLASSES,
  loadReaderPrefs,
  type ReaderPrefs,
} from "@/components/reader/ReaderTypographyControls";
import { FullscreenToggle } from "@/components/FullscreenToggle";
import { ThemeToggle } from "@/components/reader/ThemeToggle";
import { MusicPlayer } from "@/components/reader/MusicPlayer";
import { NotesPanel } from "@/components/reader/NotesPanel";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { RETURN_KEY, useAuth } from "@/hooks/use-auth";
import { useTheme, resolveInitialReadingTheme } from "@/hooks/use-theme";
import { ApiError, apiFetch } from "@/lib/api";
import {
  PUBLIC_COLLECTIONS,
  excerpt,
  fetchDiscoverPieces,
  fetchSequence,
  normalizeTags,
  type Collection,
  type Piece,
  type PieceMarginalia,
} from "@/lib/pieces";
import { getPublicPiece } from "@/lib/pieces.functions";
import { DEFAULT_READER_THEME, parseReaderTheme, type ReaderTheme } from "@/lib/reader-themes";
import { parseOrder, pickNext, type ReadingOrder } from "@/lib/sequence";
import { cn } from "@/lib/utils";

const publicPieceQuery = (id: string) =>
  queryOptions({ queryKey: ["piece", id], queryFn: () => getPublicPiece({ data: { id } }) });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cleanSearchParam(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

export const Route = createFileRoute("/p/$pieceId")({
  validateSearch: (search: Record<string, unknown>) => ({
    order: parseOrder(search["order"]),
    writer: cleanSearchParam(search["writer"]),
    originalAuthor: cleanSearchParam(search["originalAuthor"]),
    tags: cleanSearchParam(search["tags"]),
    from: search["from"] === "discover" ? ("discover" as const) : undefined,
  }),
  loader: async ({ context, params }) => {
    if (!UUID.test(params.pieceId)) return null;
    return context.queryClient.ensureQueryData(publicPieceQuery(params.pieceId));
  },
  head: ({ loaderData }) => {
    const piece = loaderData ?? null;
    const title = piece ? `${piece.title || "untitled"} — Marginalia` : "A piece — Marginalia";
    const description = piece
      ? excerpt(piece.body) || "A piece from the Marginalia archive."
      : "A piece from the Marginalia writing archive.";
    return {
      meta: [
        { title },
        { name: "description", content: description },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        { property: "og:type", content: "article" },
        { name: "twitter:card", content: "summary_large_image" },
        ...(piece ? [] : [{ name: "robots", content: "noindex" }]),
      ],
    };
  },
  component: PiecePage,
});

function usePiece(id: string) {
  const valid = UUID.test(id);
  const { user, loading } = useAuth();
  const publicPiece = useQuery({ ...publicPieceQuery(id), enabled: valid });
  // Private pieces aren't visible to the server render; the owner loads them with their session.
  const ownPiece = useQuery({
    queryKey: ["piece-private", id, user?.id],
    queryFn: async () => {
      try {
        const res = await apiFetch<{ piece: Piece }>(`/pieces/${encodeURIComponent(id)}`);
        return res.piece;
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null;
        throw err;
      }
    },
    enabled: valid && !!user && publicPiece.isSuccess && publicPiece.data === null,
  });
  const piece: Piece | null = publicPiece.data ?? ownPiece.data ?? null;
  const settled =
    !valid ||
    (publicPiece.isSuccess && (publicPiece.data !== null || (!loading && (!user || !ownPiece.isLoading))));
  return { piece, settled };
}

function PiecePage() {
  const { pieceId } = Route.useParams();
  const { piece, settled } = usePiece(pieceId);

  if (!piece) {
    if (!settled) return <Loading />;
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
        <Link to="/"><Wordmark className="text-4xl" /></Link>
        <p className="font-serif text-2xl italic">this piece isn't here, or isn't public.</p>
        <Link to="/" className="text-sm text-muted-foreground hover:text-foreground">← back to the start</Link>
      </div>
    );
  }
  return <Reader key={piece.id} piece={piece} />;
}

function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <p className="animate-pulse font-serif text-xl italic text-muted-foreground">the next piece is almost ready…</p>
    </div>
  );
}

type Panel = "notes" | "chat" | "analysis" | null;

function Reader({ piece }: { piece: Piece }) {
  const search = Route.useSearch();
  const order: ReadingOrder = search.order ?? "linear";
  const navigate = useNavigate();
  const router = useRouter();
  const { user, loading } = useAuth();
  const isAuthor = !!user && user.id === piece.author_id;
  const [panel, setPanel] = useState<Panel>(null);
  const [notesTab, setNotesTab] = useState<"general" | "lines">("general");
  const [activeLine, setActiveLine] = useState<{ index: number; text: string } | null>(null);
  const [readerPrefs, setReaderPrefs] = useState<ReaderPrefs>(DEFAULT_READER_PREFS);

  useEffect(() => {
    setReaderPrefs(loadReaderPrefs());
  }, []);

  const marginaliaQuery = useQuery({
    queryKey: ["marginalia", piece.id, user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const res = await apiFetch<{ status: string; marginalia: PieceMarginalia[] }>(
        `/pieces/${encodeURIComponent(piece.id)}/marginalia`,
      );
      return res.marginalia ?? [];
    },
  });

  const annotatedLines = useMemo(
    () => new Set((marginaliaQuery.data ?? []).map((m) => m.line_index)),
    [marginaliaQuery.data],
  );

  const pieceLines = useMemo(() => piece.body.split(/\r?\n/), [piece.body]);

  const { globalTheme, hydrated, setGlobalTheme, setPageTheme, hasSessionOverride } = useTheme();

  const [theme, setTheme] = useState<ReaderTheme>(() =>
    resolveInitialReadingTheme({
      pieceTheme: piece.theme,
      globalTheme,
      hasSessionOverride,
    }),
  );

  useEffect(() => {
    if (!hydrated) return;
    const resolved = resolveInitialReadingTheme({
      pieceTheme: piece.theme,
      globalTheme,
      hasSessionOverride,
    });
    setTheme(resolved);
    setPageTheme(resolved);
  }, [hydrated, piece.id, piece.theme, globalTheme, hasSessionOverride, setPageTheme]);

  function handleThemeSelect(selected: ReaderTheme) {
    setTheme(selected);
    setGlobalTheme(selected);
  }

  const discoveryTags = useMemo(
    () => (search.tags ? normalizeTags(search.tags.split(",")) : []),
    [search.tags],
  );
  const useDiscoveryQueue = Boolean(
    search.from === "discover" || search.writer || search.originalAuthor || discoveryTags.length > 0,
  );

  const discoveryQueue = useQuery({
    queryKey: [
      "discover-queue",
      piece.collection,
      search.writer ?? "",
      piece.collection === "loved" ? (search.originalAuthor ?? "") : "",
      discoveryTags.join(","),
      order,
    ],
    queryFn: () =>
      fetchDiscoverPieces({
        collection: piece.collection,
        writer: search.writer,
        originalAuthor: piece.collection === "loved" ? search.originalAuthor : undefined,
        tags: discoveryTags,
        order: order === "random" ? "random" : "in_order",
      }),
    enabled: useDiscoveryQueue,
    staleTime: Infinity,
  });

  const sequence = useQuery({
    queryKey: ["sequence", piece.collection, user?.id ?? null],
    queryFn: () => fetchSequence(piece.collection, user?.id ?? null),
    enabled: !loading && !useDiscoveryQueue,
  });

  const discoveredCurrent = useMemo(
    () => (discoveryQueue.data ?? []).find((p) => p.id === piece.id) ?? null,
    [discoveryQueue.data, piece.id],
  );

  const ids = useMemo(
    () => (useDiscoveryQueue ? (discoveryQueue.data ?? []).map((p) => p.id) : (sequence.data ?? [])),
    [useDiscoveryQueue, discoveryQueue.data, sequence.data],
  );
  const index = ids.indexOf(piece.id);

  const sharedQueueSearch = useMemo(
    () => ({
      order,
      writer: search.writer,
      originalAuthor: piece.collection === "loved" ? search.originalAuthor : undefined,
      tags: search.tags,
      from: useDiscoveryQueue ? ("discover" as const) : undefined,
    }),
    [order, search.writer, search.originalAuthor, search.tags, piece.collection, useDiscoveryQueue],
  );

  const go = useCallback(
    (direction: 1 | -1) => {
      if (order === "random" && direction === -1) {
        router.history.back();
        return;
      }
      const next = pickNext(ids, piece.id, order, direction);
      if (next && next !== piece.id) {
        navigate({ to: "/p/$pieceId", params: { pieceId: next }, search: sharedQueueSearch });
      }
    },
    [ids, piece.id, order, navigate, router, sharedQueueSearch],
  );

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (panel) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      if (e.key === "ArrowRight") go(1);
      if (e.key === "ArrowLeft") go(-1);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, panel]);

  const otherCollection: Collection = piece.collection === "own" ? "loved" : "own";

  return (
    <div className="relative isolate min-h-screen transition-colors duration-500">
      <ReadingProgressBar />
      <AmbientDust />
      <div className="pointer-events-none fixed inset-0 z-35 vignette" />

      {/* top bar */}
      <header className="fixed inset-x-0 top-0 z-30 flex items-center justify-between gap-3 bg-gradient-to-b from-background via-background/80 to-transparent px-4 py-4 sm:px-8">
        <Link to="/" aria-label="Home"><Wordmark className="text-2xl" /></Link>

        <div className="flex items-center gap-2 text-xs">
          <BookmarkButton pieceId={piece.id} />
          <ReaderTypographyControls prefs={readerPrefs} onChange={setReaderPrefs} />
          <FullscreenToggle />
          <ThemeToggle current={theme} onSelect={handleThemeSelect} iconOnly />
          <Link
            to="/p/$pieceId"
            params={{ pieceId: piece.id }}
            search={{ ...sharedQueueSearch, order: order === "linear" ? "random" : "linear" }}
            replace
            className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            title="Change how the next piece is picked"
          >
            {order === "linear" ? <ListOrdered className="h-3.5 w-3.5" /> : <Shuffle className="h-3.5 w-3.5" />}
            {order === "linear" ? "in order" : "shuffle"}
          </Link>
          {isAuthor ? (
            <Link
              to="/studio/$pieceId"
              params={{ pieceId: piece.id }}
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-muted-foreground hover:text-foreground"
            >
              <PenLine className="h-3.5 w-3.5" /> edit
            </Link>
          ) : null}
        </div>
      </header>

      {/* the piece */}
      <main
        className={cn(
          "relative z-10 mx-auto px-6 pb-48 pt-16 sm:px-8 sm:pt-18",
          WIDTH_CLASSES[readerPrefs.width],
        )}
      >
        <p className="animate-rise text-[11px] tracking-[0.25em] text-muted-foreground">
          <Link
            to="/read/$collection"
            params={{ collection: piece.collection }}
            search={{
              order,
              writer: search.writer,
              originalAuthor: piece.collection === "loved" ? search.originalAuthor : undefined,
              tags: search.tags,
            }}
            className="transition-colors hover:text-foreground"
          >
            {PUBLIC_COLLECTIONS[piece.collection].label}
          </Link>
          {index >= 0 && ids.length > 0 ? ` · ${index + 1} / ${ids.length}` : ""}
          {piece.visibility !== "public" ? ` · ${piece.visibility}` : ""}
        </p>
        <h1 className="animate-rise mt-4 font-serif text-4xl font-light italic leading-tight text-paper [animation-delay:80ms] sm:text-5xl">
          {piece.title || "untitled"}
        </h1>
        {piece.collection === "loved" && (piece.original_author || piece.source || discoveredCurrent?.author) ? (
          <div className="animate-rise mt-3 space-y-0.5 [animation-delay:140ms]">
            {piece.original_author || piece.source ? (
              <p className="select-text text-sm text-primary">
                by {[piece.original_author, piece.source].filter(Boolean).join(", ")}
              </p>
            ) : null}
            {discoveredCurrent?.author ? (
              <p className="select-text text-xs text-muted-foreground">
                Curated by {discoveredCurrent.author.displayName}
              </p>
            ) : null}
          </div>
        ) : discoveredCurrent?.author ? (
          <p className="animate-rise mt-3 select-text text-xs text-muted-foreground [animation-delay:140ms]">
            by {discoveredCurrent.author.displayName}
          </p>
        ) : null}
        <div
          className={cn(
            "animate-rise mt-10 cursor-text select-text font-serif text-paper/90 [animation-delay:220ms]",
            FONT_SCALE_CLASSES[readerPrefs.fontScale],
          )}
        >
          {pieceLines.map((line, lineIndex) => {
            const hasNote = annotatedLines.has(lineIndex);
            const isBlank = !line.trim();
            if (isBlank) {
              return <div key={lineIndex} className="h-[0.9em]" aria-hidden="true" />;
            }
            return (
              <div key={lineIndex} className="group relative pr-7">
                <p className="whitespace-pre-wrap">{line}</p>
                {user ? (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveLine({ index: lineIndex, text: line });
                      setNotesTab("lines");
                      setPanel("notes");
                    }}
                    aria-label={hasNote ? `View note on line ${lineIndex + 1}` : `Add note on line ${lineIndex + 1}`}
                    className={cn(
                      "absolute right-0 top-1 inline-flex h-5 w-5 items-center justify-center rounded-full transition-opacity",
                      hasNote
                        ? "text-primary opacity-90 hover:opacity-100"
                        : "text-muted-foreground/60 opacity-0 hover:text-primary group-hover:opacity-100 focus-visible:opacity-100",
                    )}
                  >
                    <MessageSquarePlus className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="mt-16 flex items-center justify-between border-t border-border pt-6 text-xs text-muted-foreground">
          <Link
            to="/read/$collection"
            params={{ collection: otherCollection }}
            search={{ order, writer: undefined, originalAuthor: undefined, tags: undefined }}
            className="hover:text-foreground"
          >
            switch to {PUBLIC_COLLECTIONS[otherCollection].label} →
          </Link>
        </div>
      </main>

      {/* edge handles */}
      <EdgeHandle side="left" label="my notes" icon={<NotebookPen className="h-3.5 w-3.5" />} onClick={() => setPanel("notes")} />
      <EdgeHandle side="right" label="ask the reader" icon={<MessageCircle className="h-3.5 w-3.5" />} onClick={() => setPanel("chat")} />

      {/* bottom bar */}
      <div className="fixed inset-x-0 bottom-0 z-30 flex items-end justify-between gap-3 bg-gradient-to-t from-background via-background/85 to-transparent px-4 pb-4 pt-10 sm:px-8">
        <div className="min-w-0 flex-1"><MusicPlayer piece={piece} /></div>
        <button
          type="button"
          onClick={() => setPanel("analysis")}
          className="inline-flex shrink-0 items-center gap-2 rounded-t-xl border border-b-0 border-border bg-card/80 px-4 py-2 text-xs text-muted-foreground backdrop-blur transition-colors hover:text-foreground"
        >
          <ScrollText className="h-3.5 w-3.5" /> analysis
        </button>
        <div className="flex flex-1 justify-end gap-2">
          <button
            type="button"
            onClick={() => go(-1)}
            disabled={ids.length < 2}
            aria-label="Previous piece"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:border-paper hover:text-foreground disabled:opacity-30"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            disabled={ids.length < 2}
            className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm text-primary-foreground transition-transform hover:scale-[1.03] disabled:opacity-30"
          >
            next <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* panels */}
      <Sheet open={panel === "notes"} onOpenChange={(o) => setPanel(o ? "notes" : null)}>
        <SheetContent side="left" className="flex w-full flex-col sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="font-serif text-2xl font-normal italic">my notes</SheetTitle>
            <SheetDescription className="text-xs">on “{piece.title || "untitled"}”</SheetDescription>
          </SheetHeader>
          {user ? (
            <div className="flex min-h-0 flex-1 flex-col gap-4 pt-2">
              <div className="inline-flex w-fit rounded-full border border-border p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setNotesTab("general")}
                  className={cn(
                    "rounded-full px-3 py-1 transition-colors",
                    notesTab === "general"
                      ? "bg-paper text-ink"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  general note
                </button>
                <button
                  type="button"
                  onClick={() => setNotesTab("lines")}
                  className={cn(
                    "rounded-full px-3 py-1 transition-colors",
                    notesTab === "lines"
                      ? "bg-paper text-ink"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  line notes{annotatedLines.size > 0 ? ` (${annotatedLines.size})` : ""}
                </button>
              </div>
              <div className="min-h-0 flex-1">
                {notesTab === "general" ? (
                  <NotesPanel pieceId={piece.id} userId={user.id} />
                ) : (
                  <MarginaliaPanel
                    pieceId={piece.id}
                    userId={user.id}
                    activeLine={activeLine}
                    onClearActiveLine={() => setActiveLine(null)}
                  />
                )}
              </div>
            </div>
          ) : loading ? null : (
            <div className="flex flex-1 flex-col items-start justify-center gap-4">
              <p className="font-serif text-xl italic leading-relaxed">
                jot down your own thoughts as you read — only you will ever see them.
              </p>
              <p className="text-xs text-muted-foreground">Sign in so your notes are kept safe and follow you between visits.</p>
              <Button
                onClick={() => {
                  window.sessionStorage.setItem(RETURN_KEY, `/p/${piece.id}`);
                  navigate({ to: "/auth" });
                }}
              >
                sign in to keep notes
              </Button>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={panel === "chat"} onOpenChange={(o) => setPanel(o ? "chat" : null)}>
        <SheetContent side="right" className="flex w-full flex-col sm:max-w-md">
          <SheetHeader className="flex-row items-center gap-3 space-y-0">
            <InkMark className="h-8 w-8" />
            <div>
              <SheetTitle className="font-serif text-2xl font-normal italic">the reader</SheetTitle>
              <SheetDescription className="text-xs">an AI companion for this piece</SheetDescription>
            </div>
          </SheetHeader>
          {piece.visibility === "private" ? (
            <p className="text-sm text-muted-foreground">AI chat is available once a piece is public or unlisted.</p>
          ) : (
            <ChatPanel piece={piece} />
          )}
        </SheetContent>
      </Sheet>

      <Sheet open={panel === "analysis"} onOpenChange={(o) => setPanel(o ? "analysis" : null)}>
        <SheetContent side="bottom" className="max-h-[75vh] overflow-y-auto">
          <SheetHeader className="mx-auto w-full max-w-2xl">
            <SheetTitle className="font-serif text-2xl font-normal italic">analysis</SheetTitle>
            <SheetDescription className="text-xs">a reading of “{piece.title || "untitled"}”</SheetDescription>
          </SheetHeader>
          <div className="mt-4 pb-6">
            <AnalysisPanel piece={piece} canEdit={isAuthor} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

function EdgeHandle({
  side,
  label,
  icon,
  onClick,
}: {
  side: "left" | "right";
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "fixed top-1/2 z-30 flex -translate-y-1/2 items-center gap-2 border border-border bg-card/80 px-2 py-4 text-xs text-muted-foreground backdrop-blur transition-colors hover:text-foreground",
        "[writing-mode:vertical-rl]",
        side === "left" ? "left-0 rotate-180 rounded-l-xl border-r-0" : "right-0 rounded-l-xl border-r-0",
      )}
    >
      <span className="rotate-90">{icon}</span>
      {label}
    </button>
  );
}
