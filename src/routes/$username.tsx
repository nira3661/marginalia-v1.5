import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useState, type MouseEvent } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Music2,
  Search,
  UserCog,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { Wordmark } from "@/components/Wordmark";
import { ThemeToggle } from "@/components/reader/ThemeToggle";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useTheme } from "@/hooks/use-theme";
import { ApiError, resolveUploadUrl } from "@/lib/api";
import { excerpt } from "@/lib/pieces";
import {
  estimateReadingTime,
  fetchPublicUser,
  fetchPublicUserPieces,
  formatJoinDate,
  formatPublishDate,
  getProfileInitials,
  resolveAvatarUrl,
  type ProfileSortOrder,
  type PublicUserPiece,
} from "@/lib/profile";
import { cn } from "@/lib/utils";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const Route = createFileRoute("/$username")({
  head: ({ params }) => ({
    meta: [
      { title: `@${params.username} — Marginalia` },
      {
        name: "description",
        content: `Read public writings by ${params.username} on Marginalia.`,
      },
      { property: "og:title", content: `@${params.username} — Marginalia` },
      {
        property: "og:description",
        content: `Read public writings by ${params.username} on Marginalia.`,
      },
      { property: "og:type", content: "profile" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PublicWriterProfilePage,
});

function PublicWriterProfilePage() {
  const { username } = Route.useParams();
  const navigate = useNavigate();
  const { user: authUser } = useAuth();
  const { theme, setGlobalTheme } = useTheme();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState<string>("");
  const [sort, setSort] = useState<ProfileSortOrder>("newest");
  const [copied, setCopied] = useState(false);

  // Reset local filters when navigating between different writer profiles.
  useEffect(() => {
    setSearchInput("");
    setDebouncedQuery("");
    setSelectedTag("");
    setSort("newest");
  }, [username]);

  // Short debounce for live search input.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const profileQuery = useQuery({
    queryKey: ["public-user", username],
    queryFn: () => fetchPublicUser(username),
    retry: (count, error) => {
      if (error instanceof ApiError && error.status === 404) return false;
      return count < 2;
    },
  });

  const profile = profileQuery.data;

  // If someone visits via a user UUID after the writer has claimed a username, replace the URL cleanly.
  useEffect(() => {
    if (profile?.username && UUID_REGEX.test(username)) {
      navigate({
        to: "/$username",
        params: { username: profile.username },
        replace: true,
      });
    }
  }, [profile?.username, username, navigate]);

  const piecesQuery = useQuery({
    queryKey: ["public-user-pieces", username, sort, selectedTag, debouncedQuery],
    enabled: profileQuery.isSuccess,
    placeholderData: keepPreviousData,
    queryFn: () =>
      fetchPublicUserPieces(username, {
        collection: "own",
        sort,
        tag: selectedTag || undefined,
        q: debouncedQuery || undefined,
      }),
  });

  const availableTags = piecesQuery.data?.availableTags ?? [];
  const pieces = piecesQuery.data?.pieces ?? [];

  const isOwnProfile = Boolean(
    authUser &&
      profile &&
      (authUser.id === profile.id ||
        (authUser.username &&
          profile.username &&
          authUser.username.toLowerCase() === profile.username.toLowerCase())),
  );

  const hasActiveFilters = Boolean(selectedTag || debouncedQuery || searchInput.trim());

  async function handleCopyProfileLink() {
    if (typeof window === "undefined") return;
    const handle = profile?.username || username;
    const url = `${window.location.origin}/${handle}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Profile link copied");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy link");
    }
  }

  function clearFilters() {
    setSearchInput("");
    setDebouncedQuery("");
    setSelectedTag("");
  }

  const displayName =
    profile?.displayName?.trim() ||
    (profile?.username ? `@${profile.username}` : "Writer");
  const avatarSrc = resolveAvatarUrl(profile?.avatarUrl);
  const initials = getProfileInitials(profile?.displayName, profile?.username);
  const joinLabel = formatJoinDate(profile?.createdAt);

  return (
    <div
      className={cn(
        "relative flex min-h-screen flex-col overflow-x-hidden transition-colors duration-500",
        `theme-${theme}`,
      )}
      data-theme={theme}
    >
      <div className="pointer-events-none fixed inset-0 vignette" />

      {/* Top header bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-border/60 bg-background/85 px-4 py-3.5 backdrop-blur sm:px-8">
        <div className="flex items-center gap-4">
          <Link to="/" aria-label="Home">
            <Wordmark className="text-2xl" />
          </Link>
          <Link
            to="/read/$collection"
            params={{ collection: "own" }}
            search={{ order: undefined, writer: undefined, originalAuthor: undefined, tags: undefined }}
            className="hidden text-xs text-muted-foreground transition-colors hover:text-foreground sm:inline"
          >
            archive
          </Link>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <ThemeToggle current={theme} onSelect={setGlobalTheme} iconOnly />
          {isOwnProfile ? (
            <Link
              to="/studio/profile"
              className="inline-flex items-center gap-1.5 rounded-full border border-border px-3 py-1.5 text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              <UserCog className="h-3.5 w-3.5" />
              Edit profile
            </Link>
          ) : authUser ? (
            <Link
              to="/studio"
              className="rounded-full border border-border px-3 py-1.5 text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              My Studio
            </Link>
          ) : (
            <Link
              to="/auth"
              className="rounded-full border border-border px-3 py-1.5 text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
            >
              sign in
            </Link>
          )}
        </div>
      </header>

      <main className="relative z-10 mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-8 sm:py-16">
        {profileQuery.isLoading ? (
          <ProfileSkeleton />
        ) : profileQuery.isError ? (
          <div className="py-20 text-center">
            <p className="font-mono text-[11px] uppercase tracking-[0.25em] text-muted-foreground">
              {profileQuery.error instanceof ApiError && profileQuery.error.status === 404
                ? "404"
                : "error"}
            </p>
            <h1 className="mt-3 font-serif text-4xl font-light italic text-paper">
              {profileQuery.error instanceof ApiError && profileQuery.error.status === 404
                ? "writer not found"
                : "couldn't load this profile"}
            </h1>
            <p className="mt-3 text-sm text-muted-foreground">
              {profileQuery.error instanceof ApiError && profileQuery.error.status === 404
                ? "This writer page doesn't exist or their handle may have changed."
                : "Please try again in a moment."}
            </p>
            <Link
              to="/"
              className="mt-6 inline-block text-sm text-primary hover:underline"
            >
              ← return to Marginalia
            </Link>
          </div>
        ) : profile ? (
          <>
            {/* Editorial author header */}
            <header className="border-b border-border/70 pb-10">
              <div className="flex flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                  <div className="h-20 w-20 shrink-0 overflow-hidden rounded-full border border-border bg-card sm:h-24 sm:w-24">
                    {avatarSrc ? (
                      <img
                        src={avatarSrc}
                        alt={displayName}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-serif text-3xl italic text-paper/80">
                        {initials}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0">
                    <h1 className="font-serif text-3xl font-light italic leading-tight text-paper sm:text-4xl">
                      {displayName}
                    </h1>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                      {profile.username ? (
                        <span className="font-mono">@{profile.username}</span>
                      ) : null}
                      {profile.username && joinLabel ? <span aria-hidden>·</span> : null}
                      {joinLabel ? <span>{joinLabel}</span> : null}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyProfileLink}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border px-3.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary hover:text-foreground"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-primary" />
                        Copied link
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy profile link
                      </>
                    )}
                  </button>
                </div>
              </div>

              {profile.bio ? (
                <p className="mt-6 max-w-2xl whitespace-pre-line font-serif text-lg leading-relaxed text-paper/85">
                  {profile.bio}
                </p>
              ) : null}

              {profile.links.length > 0 ? (
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
                  {profile.links.map((link, index) => (
                    <a
                      key={`${link.url}-${index}`}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-muted-foreground underline decoration-border underline-offset-4 transition-colors hover:text-primary hover:decoration-primary"
                    >
                      {link.label}
                      <ExternalLink className="h-3 w-3 opacity-70" />
                    </a>
                  ))}
                </div>
              ) : null}
            </header>

            {/* Compact search, sort & tag filter bar */}
            <section aria-label="Filter writings" className="mt-8 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                {/* Search input */}
                <div className="relative flex-1 sm:max-w-sm">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    placeholder="Search writings…"
                    aria-label="Search writings by title or words"
                    className="h-9 w-full rounded-full border border-border bg-background/70 pl-9 pr-9 text-xs text-foreground placeholder:text-muted-foreground outline-none transition-colors focus:border-primary"
                  />
                  {piecesQuery.isFetching && !piecesQuery.isLoading ? (
                    <Loader2 className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
                  ) : searchInput ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchInput("");
                        setDebouncedQuery("");
                      }}
                      aria-label="Clear search"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>

                {/* Order toggle */}
                <div
                  className="inline-flex self-start items-center gap-1 rounded-full border border-border p-1 text-xs sm:self-auto"
                  role="group"
                  aria-label="Sort order"
                >
                  {(
                    [
                      { value: "newest", label: "Newest first" },
                      { value: "oldest", label: "Oldest first" },
                    ] as const
                  ).map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={sort === option.value}
                      onClick={() => setSort(option.value)}
                      className={cn(
                        "rounded-full px-3 py-1 transition-colors",
                        sort === option.value
                          ? "bg-paper text-ink"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Tag filter pills */}
              {availableTags.length > 0 ? (
                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filter by tag">
                  <button
                    type="button"
                    aria-pressed={selectedTag === ""}
                    onClick={() => setSelectedTag("")}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      selectedTag === ""
                        ? "border-primary bg-primary text-primary-foreground"
                        : "border-border bg-background/40 text-muted-foreground hover:border-paper/50 hover:text-foreground",
                    )}
                  >
                    All
                  </button>
                  {availableTags.map((tag) => {
                    const active = selectedTag === tag;
                    return (
                      <button
                        key={tag}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setSelectedTag(active ? "" : tag)}
                        className={cn(
                          "rounded-full border px-3 py-1 text-xs transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background/40 text-muted-foreground hover:border-paper/50 hover:text-foreground",
                        )}
                      >
                        {tag}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </section>

            {/* Writings list */}
            <section className="mt-6" aria-label="Published writings">
              {piecesQuery.isLoading ? (
                <PiecesListSkeleton />
              ) : piecesQuery.isError ? (
                <div className="rounded-2xl border border-border p-12 text-center">
                  <p className="font-serif text-2xl italic">couldn't load writings</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    Please try again in a moment.
                  </p>
                </div>
              ) : pieces.length === 0 ? (
                <div className="rounded-2xl border border-border/80 bg-card/20 px-6 py-16 text-center">
                  <p className="font-serif text-2xl font-light italic text-paper">
                    {hasActiveFilters
                      ? "no writings match your filters"
                      : "no published writings yet"}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {hasActiveFilters
                      ? "Try another search term or clear the selected tag."
                      : isOwnProfile
                        ? "When you publish a public piece in your studio, it will appear here."
                        : "Check back later for new pieces."}
                  </p>
                  {hasActiveFilters ? (
                    <button
                      type="button"
                      onClick={clearFilters}
                      className="mt-5 text-xs text-primary hover:underline"
                    >
                      Clear filters
                    </button>
                  ) : isOwnProfile ? (
                    <Link
                      to="/studio/new"
                      search={{ collection: "own" }}
                      className="mt-5 inline-block text-xs text-primary hover:underline"
                    >
                      Write your first piece →
                    </Link>
                  ) : null}
                </div>
              ) : (
                <div className="divide-y divide-border/70 border-t border-border/70">
                  {pieces.map((piece) => (
                    <WritingRow
                      key={piece.id}
                      piece={piece}
                      selectedTag={selectedTag}
                      onTagClick={(tag) => setSelectedTag((prev) => (prev === tag ? "" : tag))}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        ) : null}
      </main>
    </div>
  );
}

function WritingRow({
  piece,
  selectedTag,
  onTagClick,
}: {
  piece: PublicUserPiece;
  selectedTag: string;
  onTagClick: (tag: string) => void;
}) {
  const publishDate = formatPublishDate(piece.created_at);
  const readMinutes = estimateReadingTime(piece.body);
  const hasMusic = Boolean(piece.music_storage_path || piece.music_url);
  const coverSrc = piece.cover_image_storage_path
    ? resolveUploadUrl("cover-art", piece.cover_image_storage_path)
    : resolveAvatarUrl(piece.cover_image_url);

  function handleTagClick(event: MouseEvent<HTMLButtonElement>, tag: string) {
    event.preventDefault();
    event.stopPropagation();
    onTagClick(tag);
  }

  return (
    <article className="py-7">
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
        className="group flex items-start justify-between gap-6"
      >
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-2xl font-light italic leading-snug text-paper transition-colors group-hover:text-primary sm:text-[1.65rem]">
            {piece.title || "untitled"}
          </h2>

          <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted-foreground sm:text-[15px]">
            {excerpt(piece.body, 210)}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
            {publishDate ? <span>{publishDate}</span> : null}
            {publishDate ? <span aria-hidden>·</span> : null}
            <span>{readMinutes} min read</span>
            {hasMusic ? (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex items-center gap-1 text-primary/90">
                  <Music2 className="h-3 w-3" aria-label="Has music" />
                </span>
              </>
            ) : null}

            {(piece.tags ?? []).length > 0 ? (
              <div className="flex flex-wrap gap-1.5 pt-0.5 sm:pt-0">
                {(piece.tags ?? []).slice(0, 4).map((tag) => {
                  const active = selectedTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={(e) => handleTagClick(e, tag)}
                      className={cn(
                        "rounded-full border px-2.5 py-0.5 text-[11px] transition-colors",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border/80 bg-background/40 text-muted-foreground hover:border-primary/60 hover:text-foreground",
                      )}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </div>

        {coverSrc ? (
          <img
            src={coverSrc}
            alt=""
            className="hidden h-24 w-28 shrink-0 rounded-lg border border-border/60 object-cover sm:block"
          />
        ) : null}
      </Link>
    </article>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-10">
      <div className="flex items-center gap-5 border-b border-border/70 pb-10">
        <Skeleton className="h-24 w-24 shrink-0 rounded-full" />
        <div className="flex-1 space-y-3">
          <Skeleton className="h-9 w-56" />
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-4 w-full max-w-md" />
        </div>
      </div>
      <PiecesListSkeleton />
    </div>
  );
}

function PiecesListSkeleton() {
  return (
    <div className="divide-y divide-border/70 border-t border-border/70">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="space-y-3 py-7">
          <Skeleton className="h-7 w-2/3" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
          <div className="flex items-center gap-2 pt-1">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-3.5 w-16" />
            <Skeleton className="h-5 w-14 rounded-full" />
          </div>
        </div>
      ))}
    </div>
  );
}
