import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { RETURN_KEY, useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

export function BookmarkButton({ pieceId }: { pieceId: string }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const statusQuery = useQuery({
    queryKey: ["bookmark-status", pieceId, user?.id],
    enabled: Boolean(user),
    queryFn: () =>
      apiFetch<{ status: string; bookmarked: boolean }>(
        `/bookmarks/${encodeURIComponent(pieceId)}`,
      ),
  });

  const bookmarked = Boolean(statusQuery.data?.bookmarked);

  const toggleMutation = useMutation({
    mutationFn: (next: boolean) =>
      apiFetch<{ status: string; bookmarked: boolean }>(
        `/bookmarks/${encodeURIComponent(pieceId)}`,
        { method: next ? "PUT" : "DELETE" },
      ),
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: ["bookmark-status", pieceId, user?.id] });
      const prev = queryClient.getQueryData<{ status: string; bookmarked: boolean }>([
        "bookmark-status",
        pieceId,
        user?.id,
      ]);
      queryClient.setQueryData(["bookmark-status", pieceId, user?.id], {
        status: "success",
        bookmarked: next,
      });
      return { prev };
    },
    onError: (_err, _next, context) => {
      if (context?.prev) {
        queryClient.setQueryData(["bookmark-status", pieceId, user?.id], context.prev);
      }
      toast.error("Couldn't update bookmark");
    },
    onSuccess: (res) => {
      toast.success(res.bookmarked ? "Saved to your reading list" : "Removed from reading list");
      void queryClient.invalidateQueries({ queryKey: ["bookmarks"] });
    },
  });

  const label = bookmarked ? "Remove bookmark" : "Save to reading list";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={() => {
            if (!user) {
              window.sessionStorage.setItem(RETURN_KEY, `/p/${pieceId}`);
              toast.info("Sign in to save pieces to your reading list");
              navigate({ to: "/auth" });
              return;
            }
            toggleMutation.mutate(!bookmarked);
          }}
          disabled={toggleMutation.isPending}
          aria-label={label}
          aria-pressed={bookmarked}
          className={cn(
            "pointer-events-auto inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
            bookmarked
              ? "text-primary hover:bg-primary/10"
              : "text-foreground/70 hover:bg-accent/50 hover:text-foreground",
          )}
        >
          <Bookmark className={cn("h-4 w-4", bookmarked && "fill-current")} />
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
