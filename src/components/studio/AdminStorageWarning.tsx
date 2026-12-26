import { useQuery } from "@tanstack/react-query";
import { AlertTriangle } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";

interface StorageStatusResponse {
  status: string;
  provider: "local" | "s3";
  used_bytes: number;
  quota_bytes: number;
  remaining_bytes: number;
  percent_used: number;
  warning_threshold: number | null;
}

function formatGb(bytes: number): string {
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Admin-only storage alert banner. Renders nothing for non-admins or while
 * total usage remains below the 80% warning threshold.
 */
export function AdminStorageWarning() {
  const { user, isAdmin } = useAuth();

  const statusQuery = useQuery({
    queryKey: ["admin-storage-status", user?.id],
    enabled: Boolean(user && isAdmin),
    staleTime: 60_000,
    queryFn: () => apiFetch<StorageStatusResponse>("/uploads/status"),
  });

  if (!user || !isAdmin || !statusQuery.data) return null;

  const { used_bytes, quota_bytes, percent_used, warning_threshold, provider } = statusQuery.data;
  if (!warning_threshold) return null;

  const critical = warning_threshold >= 90;

  return (
    <div
      role="alert"
      className={`mb-6 flex items-start gap-3 rounded-xl border px-4 py-3 text-xs ${
        critical
          ? "border-destructive/60 bg-destructive/10 text-destructive"
          : "border-primary/50 bg-primary/10 text-foreground"
      }`}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-0.5">
        <p className="font-medium">
          Storage warning ({warning_threshold}% threshold reached): {formatGb(used_bytes)} /{" "}
          {formatGb(quota_bytes)} used ({percent_used}%)
        </p>
        <p className="text-[11px] opacity-85">
          Provider: {provider}. New uploads pause automatically at 100% while existing pieces keep
          playing and direct audio links remain enabled.
        </p>
      </div>
    </div>
  );
}
