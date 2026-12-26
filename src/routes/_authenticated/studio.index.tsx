import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ArrowDown, ArrowUp, Bookmark, Eye, Music2, Plus } from "lucide-react";
import { toast } from "sonner";

import { AdminStorageWarning } from "@/components/studio/AdminStorageWarning";
import { SavedReadingList } from "@/components/studio/SavedReadingList";
import { StudioShell } from "@/components/studio/StudioShell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { COLLECTIONS, VISIBILITY, pieceDisplayTitle, type Collection, type Piece } from "@/lib/pieces";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/studio/")({
  head: () => ({
    meta: [
      { title: "My Studio — Marginalia" },
      { name: "description", content: "Your private desk for drafts and pieces in your Marginalia studio." },
      { property: "og:title", content: "My Studio — Marginalia" },
      { property: "og:description", content: "Your private desk for drafts and pieces in your Marginalia studio." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Studio,
});

type StudioTab = Collection | "saved";

function Studio() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<StudioTab>("own");

  const pieces = useQuery({
    queryKey: ["my-pieces", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const res = await apiFetch<{ pieces: Piece[] }>("/pieces/mine");
      return res.pieces;
    },
  });

  const list = tab === "saved" ? [] : (pieces.data ?? []).filter((p) => p.collection === tab);

  async function move(i: number, dir: -1 | 1) {
    const a = list[i];
    const b = list[i + dir];
    if (!a || !b) return;
    try {
      await apiFetch("/pieces/reorder", {
        method: "PATCH",
        body: { first_id: a.id, second_id: b.id },
      });
    } catch {
      toast.error("Couldn't reorder");
    }
    await queryClient.invalidateQueries({ queryKey: ["my-pieces"] });
    await queryClient.invalidateQueries({ queryKey: ["sequence"] });
  }

  return (
    <StudioShell
      title="My Studio"
      eyebrow="private desk"
      subtitle="Your drafts and published pieces, arranged in reading order."
    >
      <AdminStorageWarning />

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap rounded-full border border-border p-1 text-xs">
          {(["own", "loved"] as const).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setTab(c)}
              className={cn(
                "rounded-full px-4 py-1.5 transition-colors",
                tab === c ? "bg-paper text-ink" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {COLLECTIONS[c].label} ({(pieces.data ?? []).filter((p) => p.collection === c).length})
            </button>
          ))}
          <button
            type="button"
            onClick={() => setTab("saved")}
            className={cn(
              "inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 transition-colors",
              tab === "saved" ? "bg-paper text-ink" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Bookmark className="h-3 w-3" />
            saved
          </button>
        </div>
        <Button asChild>
          <Link to="/studio/new" search={{ collection: tab === "saved" ? "own" : tab }}>
            <Plus /> new piece
          </Link>
        </Button>
      </div>

      {tab === "saved" ? (
        <div className="mt-6">
          <SavedReadingList />
        </div>
      ) : (
        <>
          <p className="mt-6 text-xs text-muted-foreground">
            The order here is the order readers get when “in order” is on. Use the arrows to rearrange.
          </p>

          <ul className="mt-4 divide-y divide-border rounded-xl border border-border">
            {pieces.isLoading ? <li className="p-6 text-sm text-muted-foreground">loading…</li> : null}
            {!pieces.isLoading && list.length === 0 ? (
              <li className="p-10 text-center">
                <p className="font-serif text-xl italic">nothing here yet</p>
                <Link to="/studio/new" search={{ collection: tab }} className="mt-2 inline-block text-sm text-primary hover:underline">
                  add the first piece →
                </Link>
              </li>
            ) : null}
            {list.map((p, i) => (
              <Row key={p.id} piece={p} first={i === 0} last={i === list.length - 1} onMove={(d) => move(i, d)} />
            ))}
          </ul>
        </>
      )}
    </StudioShell>
  );
}

function Row({ piece, first, last, onMove }: { piece: Piece; first: boolean; last: boolean; onMove: (d: -1 | 1) => void }) {
  return (
    <li className="flex items-center gap-3 p-4">
      <div className="flex flex-col">
        <button type="button" disabled={first} onClick={() => onMove(-1)} aria-label="Move up" className="text-muted-foreground hover:text-foreground disabled:opacity-20">
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button type="button" disabled={last} onClick={() => onMove(1)} aria-label="Move down" className="text-muted-foreground hover:text-foreground disabled:opacity-20">
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
      </div>
      <Link to="/studio/$pieceId" params={{ pieceId: piece.id }} className="min-w-0 flex-1">
        <p className="truncate font-serif text-lg italic">{pieceDisplayTitle(piece)}</p>
        <p className="truncate text-xs text-muted-foreground">
          {piece.collection === "loved" && piece.original_author ? `${piece.original_author} · ` : ""}
          {piece.body.slice(0, 90)}
        </p>
      </Link>
      {piece.music_storage_path || piece.music_url ? <Music2 className="h-3.5 w-3.5 text-primary" aria-label="Has music" /> : null}
      <Badge variant={piece.visibility === "public" ? "secondary" : "outline"} className="font-normal">
        {VISIBILITY[piece.visibility].label}
      </Badge>
      <Link
        to="/p/$pieceId"
        params={{ pieceId: piece.id }}
        search={{
          order: undefined,
          writer: undefined,
          originalAuthor: undefined,
          tags: undefined,
          from: undefined,
        }}
        aria-label="View"
        className="text-muted-foreground hover:text-foreground"
      >
        <Eye className="h-4 w-4" />
      </Link>
    </li>
  );
}
