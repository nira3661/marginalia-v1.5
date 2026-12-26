import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  ImagePlus,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";

import { StudioShell } from "@/components/studio/StudioShell";
import { UnsavedChangesGuard } from "@/components/UnsavedChangesGuard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth, type ProfileLink } from "@/hooks/use-auth";
import { ApiError, apiUpload } from "@/lib/api";
import {
  ALLOWED_AVATAR_TYPES,
  MAX_AVATAR_BYTES,
  MAX_BIO_LENGTH,
  MAX_DISPLAY_NAME_LENGTH,
  MAX_PROFILE_LINKS,
  RESERVED_USERNAMES,
  USERNAME_PATTERN,
  getProfileInitials,
  resolveAvatarUrl,
  updateMyProfile,
} from "@/lib/profile";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/studio/profile")({
  head: () => ({
    meta: [
      { title: "Edit profile — Marginalia" },
      { name: "description", content: "Manage your public writer profile on Marginalia." },
      { property: "og:title", content: "Edit profile — Marginalia" },
      { property: "og:description", content: "Manage your public writer profile on Marginalia." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: EditProfilePage,
});

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function EditProfilePage() {
  const { user, updateUser } = useAuth();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const initializedForUser = useRef<string | null>(null);

  const [origin, setOrigin] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarStoragePath, setAvatarStoragePath] = useState("");
  const [links, setLinks] = useState<ProfileLink[]>([]);

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [linksError, setLinksError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [baseline, setBaseline] = useState<string | null>(null);

  const serializeProfile = (values: {
    displayName: string;
    username: string;
    bio: string;
    avatarUrl: string;
    avatarStoragePath: string;
    links: ProfileLink[];
  }) =>
    JSON.stringify({
      displayName: values.displayName,
      username: values.username,
      bio: values.bio,
      avatarUrl: values.avatarUrl,
      avatarStoragePath: values.avatarStoragePath,
      links: values.links.map((item) => ({ label: item.label, url: item.url })),
    });

  useEffect(() => {
    if (typeof window !== "undefined") {
      setOrigin(window.location.origin);
    }
  }, []);

  useEffect(() => {
    if (!user || initializedForUser.current === user.id) return;
    initializedForUser.current = user.id;
    const initial = {
      displayName: user.displayName ?? "",
      username: user.username ?? "",
      bio: user.bio ?? "",
      avatarUrl: user.avatarUrl ?? "",
      avatarStoragePath: user.avatarStoragePath ?? "",
      links: Array.isArray(user.links)
        ? user.links.map((item) => ({ label: item.label, url: item.url }))
        : [],
    };
    setDisplayName(initial.displayName);
    setUsername(initial.username);
    setBio(initial.bio);
    setAvatarUrl(initial.avatarUrl);
    setAvatarStoragePath(initial.avatarStoragePath);
    setLinks(initial.links);
    setBaseline(serializeProfile(initial));
  }, [user]);

  const dirty =
    baseline !== null &&
    serializeProfile({ displayName, username, bio, avatarUrl, avatarStoragePath, links }) !==
      baseline;

  const normalizedUsername = username.trim().toLowerCase();
  const usernameReserved =
    normalizedUsername.length > 0 && RESERVED_USERNAMES.has(normalizedUsername);
  const usernameInvalid =
    normalizedUsername.length > 0 && !USERNAME_PATTERN.test(normalizedUsername);
  const usernameHasError = usernameInvalid || usernameReserved;
  const shareHandle =
    normalizedUsername && !usernameHasError ? normalizedUsername : "";
  const relativeProfilePath = shareHandle ? `/${shareHandle}` : "";
  const shareableUrl = relativeProfilePath
    ? origin
      ? `${origin}${relativeProfilePath}`
      : relativeProfilePath
    : "";
  const savedProfileHandle = user?.username || "";
  const resolvedAvatar = resolveAvatarUrl(avatarUrl);
  const initials = getProfileInitials(displayName, normalizedUsername, user?.email);

  async function handleCopyLink() {
    if (!shareableUrl) return;
    try {
      await navigator.clipboard.writeText(shareableUrl);
      setCopied(true);
      toast.success("Profile link copied");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Couldn't copy link");
    }
  }

  async function handleAvatarChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!ALLOWED_AVATAR_TYPES.includes(file.type.toLowerCase())) {
      toast.error("Please choose a JPEG, PNG, WebP, GIF, or AVIF image.");
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      toast.error("Avatar images must be 5 MB or smaller.");
      return;
    }

    setUploadingAvatar(true);
    setSavedAt(null);
    try {
      const res = await apiUpload("avatars", file);
      setAvatarStoragePath(res.storage_path);
      setAvatarUrl(res.url);
      toast.success("Avatar uploaded — remember to save changes");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to upload avatar");
    } finally {
      setUploadingAvatar(false);
    }
  }

  function handleRemoveAvatar() {
    setAvatarUrl("");
    setAvatarStoragePath("");
    setSavedAt(null);
  }

  function handleAddLink() {
    if (links.length >= MAX_PROFILE_LINKS) return;
    setLinks((prev) => [...prev, { label: "", url: "" }]);
    setLinksError(null);
    setSavedAt(null);
  }

  function handleLinkChange(index: number, field: keyof ProfileLink, value: string) {
    setLinks((prev) =>
      prev.map((item, i) => (i === index ? { ...item, [field]: value } : item)),
    );
    setLinksError(null);
    setSavedAt(null);
  }

  function handleRemoveLink(index: number) {
    setLinks((prev) => prev.filter((_, i) => i !== index));
    setLinksError(null);
    setSavedAt(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setUsernameError(null);
    setLinksError(null);
    setSavedAt(null);

    if (usernameInvalid) {
      setUsernameError(
        "Use 3–30 characters: lowercase letters, numbers, hyphens, or underscores.",
      );
      return;
    }
    if (usernameReserved) {
      setUsernameError("That username is reserved. Please pick another.");
      return;
    }

    const cleanedLinks: ProfileLink[] = [];
    for (const item of links) {
      const label = item.label.trim();
      const url = item.url.trim();
      if (!label && !url) continue;
      if (!label) {
        setLinksError("Each link needs a label (e.g. Website or Substack).");
        return;
      }
      if (!isValidHttpUrl(url)) {
        setLinksError("Each link URL must start with http:// or https://");
        return;
      }
      cleanedLinks.push({ label, url });
    }

    setSaving(true);
    try {
      const previousUsername = user?.username ?? null;
      const res = await updateMyProfile({
        displayName: displayName.trim(),
        username: normalizedUsername,
        bio: bio.trim(),
        avatarUrl,
        avatarStoragePath,
        links: cleanedLinks,
      });

      const nextLinks = Array.isArray(res.user.links)
        ? res.user.links.map((item) => ({ label: item.label, url: item.url }))
        : [];
      updateUser(res.user);
      setDisplayName(res.user.displayName ?? "");
      setUsername(res.user.username ?? "");
      setBio(res.user.bio ?? "");
      setAvatarUrl(res.user.avatarUrl ?? "");
      setAvatarStoragePath(res.user.avatarStoragePath ?? "");
      setLinks(nextLinks);
      setBaseline(
        serializeProfile({
          displayName: res.user.displayName ?? "",
          username: res.user.username ?? "",
          bio: res.user.bio ?? "",
          avatarUrl: res.user.avatarUrl ?? "",
          avatarStoragePath: res.user.avatarStoragePath ?? "",
          links: nextLinks,
        }),
      );
      setSavedAt(Date.now());

      const handlesToInvalidate = new Set(
        [previousUsername, res.user.username, res.user.id].filter(Boolean) as string[],
      );
      await Promise.all([
        ...Array.from(handlesToInvalidate).flatMap((handle) => [
          queryClient.invalidateQueries({ queryKey: ["public-user", handle] }),
          queryClient.invalidateQueries({ queryKey: ["public-user-pieces", handle] }),
        ]),
        queryClient.invalidateQueries({ queryKey: ["piece-filters"] }),
        queryClient.invalidateQueries({ queryKey: ["discover-pieces"] }),
      ]);

      toast.success("Profile saved");
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setUsernameError("That username is already taken.");
      }
      toast.error(err instanceof Error ? err.message : "Could not save profile");
    } finally {
      setSaving(false);
    }
  }

  return (
    <StudioShell
      title="Edit profile"
      eyebrow="writer profile"
      subtitle="Shape how your name, portrait, and notes appear on your public writer page."
    >
      <UnsavedChangesGuard
        when={dirty}
        title="Leave without saving profile?"
        description="You have unsaved changes to your profile. If you leave now, your edits will be lost."
      />

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Avatar */}
        <section className="flex flex-col gap-5 rounded-2xl border border-border bg-card/35 p-6 sm:flex-row sm:items-center">
          <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-full border border-border bg-muted">
            {resolvedAvatar ? (
              <img
                src={resolvedAvatar}
                alt={displayName || "Profile avatar"}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-serif text-2xl italic text-paper/80">
                {initials}
              </div>
            )}
            {uploadingAvatar ? (
              <div className="absolute inset-0 flex items-center justify-center bg-background/70">
                <Loader2 className="h-5 w-5 animate-spin text-foreground" />
              </div>
            ) : null}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <p className="font-serif text-lg italic text-paper">Portrait</p>
            <p className="text-xs text-muted-foreground">
              JPEG, PNG, WebP, GIF, or AVIF — up to 5 MB.
            </p>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <input
                ref={fileInputRef}
                type="file"
                accept={ALLOWED_AVATAR_TYPES.join(",")}
                className="sr-only"
                onChange={handleAvatarChange}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {resolvedAvatar ? "Replace photo" : "Upload photo"}
              </Button>
              {resolvedAvatar ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={uploadingAvatar}
                  onClick={handleRemoveAvatar}
                  className="text-muted-foreground hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                  Remove
                </Button>
              ) : null}
            </div>
          </div>
        </section>

        {/* Identity fields */}
        <section className="space-y-6 rounded-2xl border border-border bg-card/35 p-6">
          <div className="grid gap-2">
            <Label htmlFor="displayName" className="text-xs uppercase tracking-[0.15em] text-muted-foreground font-mono">
              Display name
            </Label>
            <Input
              id="displayName"
              value={displayName}
              maxLength={MAX_DISPLAY_NAME_LENGTH}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setSavedAt(null);
              }}
              placeholder="e.g. Nira Sen"
              className="bg-background/70"
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="username" className="text-xs uppercase tracking-[0.15em] text-muted-foreground font-mono">
              Username / handle
            </Label>
            <div className="relative flex items-center">
              <span className="pointer-events-none absolute left-3 text-sm text-muted-foreground">
                @
              </span>
              <Input
                id="username"
                value={username}
                maxLength={30}
                onChange={(e) => {
                  setUsername(e.target.value.toLowerCase());
                  setUsernameError(null);
                  setSavedAt(null);
                }}
                placeholder="your-handle"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                className={cn(
                  "bg-background/70 pl-7 font-mono text-sm",
                  (usernameHasError || usernameError) && "border-destructive focus-visible:ring-destructive",
                )}
              />
            </div>

            {usernameError ? (
              <p className="select-text text-xs text-destructive">{usernameError}</p>
            ) : usernameReserved ? (
              <p className="select-text text-xs text-destructive">
                That username is reserved. Please pick another.
              </p>
            ) : usernameInvalid ? (
              <p className="select-text text-xs text-destructive">
                Use 3–30 characters: lowercase letters, numbers, hyphens, or underscores.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                3–30 characters: letters, numbers, hyphens, or underscores.
              </p>
            )}

            {shareableUrl ? (
              <div className="mt-1 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/80 bg-background/50 px-3 py-2 text-xs">
                <span className="min-w-0 select-text truncate font-mono text-muted-foreground">
                  {shareableUrl}
                </span>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleCopyLink}
                    className="h-7 px-2.5 text-xs"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-primary" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy link
                      </>
                    )}
                  </Button>
                  {savedProfileHandle && savedProfileHandle === normalizedUsername ? (
                    <Link
                      to="/$username"
                      params={{ username: savedProfileHandle }}
                      className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs text-muted-foreground transition-colors hover:text-foreground"
                      title="Open your public profile"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">View</span>
                    </Link>
                  ) : null}
                </div>
              </div>
            ) : !usernameHasError ? (
              <p className="mt-1 text-xs text-muted-foreground">
                Claim a username above to get your shareable link (e.g.{" "}
                <span className="font-mono">{origin ? `${origin}/your-handle` : "/your-handle"}</span>
                ).
              </p>
            ) : null}
          </div>

          <div className="grid gap-2">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor="bio" className="text-xs uppercase tracking-[0.15em] text-muted-foreground font-mono">
                About / bio
              </Label>
              <span
                className={cn(
                  "font-mono text-[11px]",
                  bio.length >= MAX_BIO_LENGTH ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {bio.length} / {MAX_BIO_LENGTH}
              </span>
            </div>
            <Textarea
              id="bio"
              value={bio}
              maxLength={MAX_BIO_LENGTH}
              rows={4}
              onChange={(e) => {
                setBio(e.target.value);
                setSavedAt(null);
              }}
              placeholder="A brief note about what you write, read, or keep coming back to…"
              className="resize-y bg-background/70 font-serif text-base leading-relaxed"
            />
          </div>
        </section>

        {/* Optional links */}
        <section className="space-y-4 rounded-2xl border border-border bg-card/35 p-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg italic text-paper">Links</h2>
              <p className="text-xs text-muted-foreground">
                Optional website, newsletter, or social links shown on your profile.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={links.length >= MAX_PROFILE_LINKS}
              onClick={handleAddLink}
            >
              <Plus className="h-3.5 w-3.5" />
              Add link
            </Button>
          </div>

          {links.length > 0 ? (
            <div className="space-y-3 pt-1">
              {links.map((item, index) => (
                <div key={index} className="grid gap-2 sm:grid-cols-[160px_1fr_auto] sm:items-center">
                  <Input
                    value={item.label}
                    maxLength={50}
                    onChange={(e) => handleLinkChange(index, "label", e.target.value)}
                    placeholder="Label (e.g. Website)"
                    aria-label={`Link ${index + 1} label`}
                    className="bg-background/70 text-sm"
                  />
                  <Input
                    value={item.url}
                    maxLength={500}
                    onChange={(e) => handleLinkChange(index, "url", e.target.value)}
                    placeholder="https://example.com"
                    aria-label={`Link ${index + 1} URL`}
                    className="bg-background/70 text-sm"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => handleRemoveLink(index)}
                    aria-label={`Remove link ${index + 1}`}
                    className="text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs italic text-muted-foreground">No links added yet.</p>
          )}

          {linksError ? <p className="select-text text-xs text-destructive">{linksError}</p> : null}
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
          <Link
            to="/studio"
            className="text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            ← Back to My Studio
          </Link>

          <div className="flex items-center gap-3">
            {savedAt ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-primary">
                <Check className="h-3.5 w-3.5" />
                Saved
              </span>
            ) : null}
            <Button type="submit" disabled={saving || uploadingAvatar || usernameHasError}>
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving…
                </>
              ) : (
                "Save changes"
              )}
            </Button>
          </div>
        </div>
      </form>
    </StudioShell>
  );
}
