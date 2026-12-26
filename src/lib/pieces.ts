import { apiFetch } from "./api";

export type AppRole = "admin" | "writer";
export type Collection = "own" | "loved";
export type Visibility = "public" | "unlisted" | "private";
export type StorageBucket = "music" | "recitations" | "cover-art" | "avatars";

export type Piece = {
  id: string;
  author_id: string;
  collection: Collection;
  title: string;
  original_author: string | null;
  source: string | null;
  body: string;
  music_url: string | null;
  music_storage_path: string | null;
  music_title: string | null;
  recitation_url: string | null;
  recitation_storage_path: string | null;
  cover_image_url: string | null;
  cover_image_storage_path: string | null;
  origin_notes: string;
  origin_date: string | null;
  origin_location: string | null;
  analysis: string;
  tags: string[];
  theme: string;
  visibility: Visibility;
  position: number;
  created_at: string;
  updated_at: string;
};

export type DiscoverOrder = "in_order" | "random";

export type PublicAuthor = {
  id: string;
  displayName: string;
};

export type DiscoveredPiece = Piece & {
  author: PublicAuthor;
};

export type DiscoverPiecesParams = {
  collection?: Collection | undefined;
  writer?: string | undefined;
  originalAuthor?: string | undefined;
  tags?: string[] | undefined;
  q?: string | undefined;
  order?: DiscoverOrder | undefined;
  limit?: number | undefined;
  page?: number | undefined;
};

export type DiscoverPiecesPage = {
  pieces: DiscoveredPiece[];
  total: number;
  page: number;
  hasMore: boolean;
};

export type TagFacet = {
  tag: string;
  count: number;
};

export type FilterOptions = {
  collection: Collection;
  tags: string[];
  tagCounts: TagFacet[];
  writers: PublicAuthor[];
  originalAuthors: string[];
};

export type PiecePayload = {
  collection: Collection;
  title: string;
  original_author: string | null;
  source: string | null;
  body: string;
  tags: string[];
  theme: string;
  music_storage_path: string | null;
  music_url: string | null;
  music_title: string | null;
  analysis: string;
  visibility: Visibility;
};

export type PieceNote = {
  id: string;
  piece_id: string;
  user_id: string;
  body: string;
  created_at: string;
  updated_at: string;
};

export type PieceMarginalia = {
  id: string;
  piece_id: string;
  user_id: string;
  line_index: number;
  line_text: string;
  body: string;
  created_at: string;
  updated_at: string;
};

export const SITE_NAME = "Marginalia";

export const COLLECTIONS: Record<Collection, { label: string; short: string; blurb: string }> = {
  own: { label: "my writing", short: "mine", blurb: "notes, drafts and finished things I wrote" },
  loved: {
    label: "writings i love",
    short: "loved",
    blurb: "other people's words I keep coming back to",
  },
};

export const PUBLIC_COLLECTIONS: Record<Collection, { label: string; blurb: string }> = {
  own: {
    label: "Our Writing",
    blurb: "original pieces shared by writers in the room",
  },
  loved: {
    label: "Writings We Love",
    blurb: "other people's words our community keeps coming back to",
  },
};

export const VISIBILITY: Record<Visibility, { label: string; hint: string }> = {
  public: { label: "Public", hint: "Shown in the archive for everyone." },
  unlisted: {
    label: "Unlisted",
    hint: "Hidden from the archive; anyone with the link can read it.",
  },
  private: { label: "Private", hint: "Only you can see it." },
};

export function parseCollection(value: string): Collection | null {
  return value === "own" || value === "loved" ? value : null;
}

export function normalizeTags(values: string[]): string[] {
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (const raw of values) {
    const tag = raw.trim().toLowerCase();
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    normalized.push(tag);
  }
  return normalized;
}

/** Ordered ids that belong in the reading sequence for a collection. */
export async function fetchSequence(
  collection: Collection,
  _userId: string | null,
): Promise<string[]> {
  const res = await apiFetch<{ status: string; collection: Collection; ids: string[] }>(
    `/pieces/sequence?collection=${encodeURIComponent(collection)}`,
  );
  return res.ids ?? [];
}

/** Public community discovery page with pagination metadata. */
export async function fetchDiscoverPage(
  params: DiscoverPiecesParams = {},
): Promise<DiscoverPiecesPage> {
  const qs = new URLSearchParams();
  if (params.collection) qs.set("collection", params.collection);
  if (params.writer?.trim()) qs.set("writer", params.writer.trim());
  if (params.originalAuthor?.trim()) qs.set("originalAuthor", params.originalAuthor.trim());
  if (params.q?.trim()) qs.set("q", params.q.trim());
  const normalizedTags = params.tags ? normalizeTags(params.tags) : [];
  if (normalizedTags.length > 0) qs.set("tags", normalizedTags.join(","));
  if (params.order) qs.set("order", params.order);
  if (typeof params.limit === "number") qs.set("limit", String(params.limit));
  if (typeof params.page === "number") qs.set("page", String(params.page));

  const queryString = qs.toString();
  const path = queryString ? `/pieces/discover?${queryString}` : "/pieces/discover";
  const res = await apiFetch<{
    status: string;
    collection: Collection;
    order: DiscoverOrder;
    count: number;
    total?: number;
    page?: number;
    hasMore?: boolean;
    pieces: DiscoveredPiece[];
  }>(path);
  const pieces = res.pieces ?? [];
  return {
    pieces,
    total: res.total ?? pieces.length,
    page: res.page ?? 1,
    hasMore: Boolean(res.hasMore),
  };
}

/** Public community discovery pieces. Always scoped to visibility: "public" by the server. */
export async function fetchDiscoverPieces(
  params: DiscoverPiecesParams = {},
): Promise<DiscoveredPiece[]> {
  const page = await fetchDiscoverPage(params);
  return page.pieces;
}

/** Public filter facets (tags ordered by popularity, writers, originalAuthors) for a collection. */
export async function fetchFilterOptions(collection: Collection): Promise<FilterOptions> {
  const res = await apiFetch<{ status: string } & Partial<FilterOptions>>(
    `/pieces/filters?collection=${encodeURIComponent(collection)}`,
  );
  const tags = res.tags ?? [];
  const tagCounts =
    Array.isArray(res.tagCounts) && res.tagCounts.length > 0
      ? res.tagCounts
      : tags.map((tag) => ({ tag, count: 0 }));
  return {
    collection: res.collection ?? collection,
    tags,
    tagCounts,
    writers: res.writers ?? [],
    originalAuthors: res.originalAuthors ?? [],
  };
}

export function excerpt(text: string, length = 160): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > length ? `${clean.slice(0, length - 1)}…` : clean;
}

/**
 * Display heading for archive/profile/studio cards: uses the piece title when set,
 * otherwise falls back to the opening words of the piece before "untitled".
 */
export function pieceDisplayTitle(piece: Pick<Piece, "title" | "body">, maxLength = 48): string {
  const title = piece.title.trim();
  if (title) return title;
  const firstLine = (piece.body || "").split(/\r?\n/).find((line) => line.trim())?.trim() ?? "";
  if (!firstLine) return "untitled";
  return firstLine.length > maxLength ? `${firstLine.slice(0, maxLength - 1).trimEnd()}…` : firstLine;
}
