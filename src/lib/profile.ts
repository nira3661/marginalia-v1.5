import { API_ORIGIN, apiFetch } from "./api";
import type { AuthUser, ProfileLink } from "@/hooks/use-auth";
import type { Collection, Piece } from "./pieces";

export type PublicUserProfile = {
  id: string;
  username: string | null;
  displayName: string;
  bio: string;
  avatarUrl: string;
  links: ProfileLink[];
  createdAt: string | null;
};

export type PublicUserPiece = Piece & {
  author: {
    id: string;
    username: string | null;
    displayName: string;
    avatarUrl: string;
  };
};

export type ProfileSortOrder = "newest" | "oldest";

export type PublicUserPiecesResponse = {
  status: string;
  collection: Collection;
  sort: ProfileSortOrder;
  count: number;
  availableTags: string[];
  pieces: PublicUserPiece[];
};

export type UpdateProfilePayload = {
  displayName?: string;
  username?: string;
  bio?: string;
  avatarUrl?: string;
  avatarStoragePath?: string;
  links?: ProfileLink[];
};

export const USERNAME_PATTERN = /^[a-z0-9_-]{3,30}$/;
export const RESERVED_USERNAMES = new Set([
  "me",
  "api",
  "auth",
  "admin",
  "forgot-password",
  "read",
  "reset-password",
  "settings",
  "studio",
  "uploads",
  "verify-email",
]);
export const MAX_BIO_LENGTH = 1000;
export const MAX_DISPLAY_NAME_LENGTH = 80;
export const MAX_PROFILE_LINKS = 10;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const ALLOWED_AVATAR_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
];

/** Resolves relative Express `/uploads/...` avatar paths against API_ORIGIN. */
export function resolveAvatarUrl(avatarUrl?: string | null): string {
  const trimmed = (avatarUrl ?? "").trim();
  if (!trimmed) return "";
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("/uploads/")) {
    return `${API_ORIGIN}${trimmed}`;
  }
  return trimmed;
}

/** Returns 1–2 uppercase initials for a fallback avatar circle. */
export function getProfileInitials(
  displayName?: string | null,
  username?: string | null,
  fallback?: string | null,
): string {
  const source = (displayName || username || fallback || "M").trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]?.[0] ?? ""}${parts[1]?.[0] ?? ""}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

/** Estimates reading time in minutes at ~200 words per minute. */
export function estimateReadingTime(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

/** Formats an ISO date string like "Jan 15, 2026". */
export function formatPublishDate(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

/** Formats a join date like "Joined January 2026". */
export function formatJoinDate(iso?: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `Joined ${new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
  }).format(date)}`;
}

export async function fetchPublicUser(username: string): Promise<PublicUserProfile> {
  const res = await apiFetch<{ status: string } & PublicUserProfile>(
    `/users/${encodeURIComponent(username)}`,
  );
  return {
    id: res.id,
    username: res.username ?? null,
    displayName: res.displayName ?? "",
    bio: res.bio ?? "",
    avatarUrl: res.avatarUrl ?? "",
    links: Array.isArray(res.links) ? res.links : [],
    createdAt: res.createdAt ?? null,
  };
}

export async function fetchPublicUserPieces(
  username: string,
  params: {
    collection?: Collection | undefined;
    sort?: ProfileSortOrder | undefined;
    tag?: string | undefined;
    q?: string | undefined;
  } = {},
): Promise<PublicUserPiecesResponse> {
  const qs = new URLSearchParams();
  qs.set("collection", params.collection ?? "own");
  if (params.sort) qs.set("sort", params.sort);
  if (params.tag?.trim()) qs.set("tag", params.tag.trim().toLowerCase());
  if (params.q?.trim()) qs.set("q", params.q.trim());

  const queryString = qs.toString();
  return apiFetch<PublicUserPiecesResponse>(
    `/users/${encodeURIComponent(username)}/pieces${queryString ? `?${queryString}` : ""}`,
  );
}

export async function updateMyProfile(
  payload: UpdateProfilePayload,
): Promise<{ status: string; user: AuthUser }> {
  return apiFetch<{ status: string; user: AuthUser }>("/profile/me", {
    method: "PATCH",
    body: payload,
  });
}
