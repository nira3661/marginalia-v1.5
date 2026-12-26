import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Bookmark, Music2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/api";
import { COLLECTIONS, pieceDisplayTitle, type Piece } from "@/lib/pieces";

export function SavedReadingList() {
  const queryClient = useQueryClient();

  const bookmarksQuery = useQuery({
    queryKey: ["bookmarks"],
    queryFn: async () => {
      const res = await apiFetch<{ status: string; pieces: Piece[] }>("/bookmarks");
      return res.pieces ?? [];
    },
  });

  async function remove(pieceId: string) {
    try {
      await apiFetch(`/bookmarks/${encodeURIComponent(pieceId)}`, { method: "DELETE" });
      await queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
      await queryClient.invalidateQueries({ queryKey: ["bookmark-status", pieceId] });
      toast.success("Removed from reading list");
    } catch {
      toast.error("Couldn't remove bookmark");
    }
  }

  const pieces = bookmarksQuery.data ?? [];

  if (bookmarksQuery.isLoading) {
    return <p className="text-sm text-muted-foreground">loading saved pieces…</p>;
  }

  if (pieces.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border p-12 text-center">
        <Bookmark className="mx-auto h-6 w-6 text-muted-foreground" />
        <p className="mt-3 font-serif text-xl italic text-muted-foreground">
          nothing saved yet
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Click the bookmark icon while reading any piece to keep it here.
        </p>
        <Link
          to="/read/$collection"
          params={{ collection: "own" }}
          search={{ order: "linear", writer: undefined, originalAuthor: undefined, tags: undefined }}
          className="mt-4 inline-block text-sm text-primary hover:underline"
        >
          browse the archive →
        </Link>
      </div>
    );
  }

  return (
    <ul className="divide-y divide-border rounded-xl border border-border">
      {pieces.map((piece) => (
        <li key={piece.id} className="flex items-center gap-3 px-4 py-3">
          <Link
            to="/p/$pieceId"
            params={{ pieceId: piece.id }}
            search={{
              order: "linear",
              writer: undefined,
              originalAuthor: undefined,
              tags: undefined,
              from: undefined,
            }}
            className="min-w-0 flex-1"
          >
            <p className="truncate font-serif text-lg italic">{pieceDisplayTitle(piece)}</p>
            <p className="truncate text-xs text-muted-foreground">
              {COLLECTIONS[piece.collection].label}
              {piece.collection === "loved" && piece.original_author
                ? ` · ${piece.original_author}`
                : ""}
            </p>
          </Link>
          {piece.music_storage_path || piece.music_url ? (
            <Music2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-label="Has music" />
          ) : null}
          <Badge variant="outline" className="font-normal">
            {piece.collection}
          </Badge>
          <button
            type="button"
            onClick={() => void remove(piece.id)}
            aria-label="Remove bookmark"
            className="text-muted-foreground transition-colors hover:text-destructive"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </li>
      ))}
    </ul>
  );
}
