import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { apiFetch } from "@/lib/api";
import type { PieceMarginalia } from "@/lib/pieces";

/**
 * Private line-anchored marginalia editor backed by /api/pieces/:pieceId/marginalia.
 */
export function MarginaliaPanel({
  pieceId,
  userId,
  activeLine,
  onClearActiveLine,
}: {
  pieceId: string;
  userId: string;
  activeLine: { index: number; text: string } | null;
  onClearActiveLine: () => void;
}) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState("");

  const listQuery = useQuery({
    queryKey: ["marginalia", pieceId, userId],
    queryFn: async () => {
      const res = await apiFetch<{ status: string; marginalia: PieceMarginalia[] }>(
        `/pieces/${encodeURIComponent(pieceId)}/marginalia`,
      );
      return res.marginalia ?? [];
    },
  });

  const items = listQuery.data ?? [];

  useEffect(() => {
    if (!activeLine) {
      setDraft("");
      return;
    }
    const existing = items.find((m) => m.line_index === activeLine.index);
    setDraft(existing?.body ?? "");
  }, [activeLine, items]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!activeLine) return;
      return apiFetch<{ status: string; marginalia: PieceMarginalia }>(
        `/pieces/${encodeURIComponent(pieceId)}/marginalia/${activeLine.index}`,
        {
          method: "PUT",
          body: {
            line_text: activeLine.text.slice(0, 2000),
            body: draft.trim(),
          },
        },
      );
    },
    onSuccess: async () => {
      toast.success("Line note saved");
      await queryClient.invalidateQueries({ queryKey: ["marginalia", pieceId, userId] });
      onClearActiveLine();
    },
    onError: () => {
      toast.error("Couldn't save line note");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (lineIndex: number) =>
      apiFetch(`/pieces/${encodeURIComponent(pieceId)}/marginalia/${lineIndex}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      toast.success("Line note deleted");
      await queryClient.invalidateQueries({ queryKey: ["marginalia", pieceId, userId] });
    },
    onError: () => {
      toast.error("Couldn't delete line note");
    },
  });

  return (
    <div className="flex h-full flex-col gap-4 overflow-hidden">
      {activeLine ? (
        <div className="space-y-2.5 rounded-xl border border-primary/40 bg-primary/5 p-3">
          <div className="flex items-start justify-between gap-2">
            <p className="line-clamp-2 border-l-2 border-primary/60 pl-2 font-serif text-sm italic text-paper/85">
              “{activeLine.text || `Line ${activeLine.index + 1}`}”
            </p>
            <button
              type="button"
              onClick={onClearActiveLine}
              className="shrink-0 text-[11px] text-muted-foreground hover:text-foreground"
            >
              cancel
            </button>
          </div>
          <Textarea
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={4}
            placeholder="write a private margin note on this line…"
            className="font-serif text-sm"
          />
          <div className="flex justify-end">
            <Button
              size="sm"
              disabled={!draft.trim() || saveMutation.isPending}
              onClick={() => saveMutation.mutate()}
            >
              {saveMutation.isPending ? "saving…" : "save line note"}
            </Button>
          </div>
        </div>
      ) : (
        <p className="text-xs text-muted-foreground">
          Hover any line in the piece and click the margin icon to anchor a private note.
        </p>
      )}

      <div className="flex-1 space-y-3 overflow-y-auto pr-1">
        {listQuery.isLoading ? (
          <p className="text-xs text-muted-foreground">loading line notes…</p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border p-8 text-center">
            <Bookmark className="h-4 w-4 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">No line notes yet.</p>
          </div>
        ) : (
          items.map((item) => (
            <div key={item.id} className="space-y-2 rounded-xl border border-border bg-card/50 p-3">
              <div className="flex items-start justify-between gap-2">
                <p className="line-clamp-2 border-l-2 border-primary/50 pl-2 font-serif text-xs italic text-muted-foreground">
                  {item.line_text ? `“${item.line_text}”` : `Line ${item.line_index + 1}`}
                </p>
                <button
                  type="button"
                  onClick={() => deleteMutation.mutate(item.line_index)}
                  aria-label="Delete line note"
                  className="shrink-0 text-muted-foreground transition-colors hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <p className="select-text whitespace-pre-wrap font-serif text-sm leading-relaxed text-paper/90">
                {item.body}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
