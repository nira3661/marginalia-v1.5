import { useEffect, useMemo, useRef, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { FileAudio, Globe, Link2, Lock, Music2, Trash2, Upload, Wand2, X, EyeOff, Sparkles } from "lucide-react";
import { toast } from "sonner";

import { UnsavedChangesGuard } from "@/components/UnsavedChangesGuard";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, apiUpload } from "@/lib/api";
import {
  MAX_RAW_AUDIO_BYTES,
  MAX_RAW_AUDIO_MB,
  compressAudioFile,
  formatFileSizeMb,
  shouldCompressAudio,
} from "@/lib/audio-compress";
import { MAX_AUDIO_BYTES, MAX_AUDIO_MB, isValidAudioUrl, resolveMusicSrc } from "@/lib/music";
import { COLLECTIONS, VISIBILITY, fetchFilterOptions, normalizeTags, type Collection, type Piece, type PiecePayload, type Visibility } from "@/lib/pieces";
import { READER_THEMES, parseReaderTheme, type ReaderTheme } from "@/lib/reader-themes";
import { cn } from "@/lib/utils";

type MusicMode = "none" | "upload" | "link";

type FormState = {
  collection: Collection;
  title: string;
  originalAuthor: string;
  source: string;
  body: string;
  tags: string[];
  theme: string;
  musicMode: MusicMode;
  musicUrl: string;
  musicTitle: string;
  notes: string;
  analysis: string;
  visibility: Visibility;
};

type Errors = Partial<Record<keyof FormState | "musicFile", string | undefined>>;

function initialState(existing: Piece | undefined, note: string, collection: Collection): FormState {
  return {
    collection: existing?.collection ?? collection,
    title: existing?.title ?? "",
    originalAuthor: existing?.original_author ?? "",
    source: existing?.source ?? "",
    body: existing?.body ?? "",
    tags: normalizeTags(existing?.tags ?? []),
    theme: parseReaderTheme(existing?.theme) ?? "",
    musicMode: existing?.music_storage_path ? "upload" : existing?.music_url ? "link" : "none",
    musicUrl: existing?.music_url ?? "",
    musicTitle: existing?.music_title ?? "",
    notes: note,
    analysis: existing?.analysis ?? "",
    visibility: existing?.visibility ?? "public",
  };
}

export function PieceForm({
  existing,
  existingNote = "",
  initialCollection = "own",
}: {
  existing?: Piece;
  existingNote?: string;
  initialCollection?: Collection;
}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const start = useMemo(() => initialState(existing, existingNote, initialCollection), [existing, existingNote, initialCollection]);
  const draftStorageKey = `marginalia:draft:${existing?.id ?? "new"}`;
  const [form, setForm] = useState<FormState>(start);
  const [tagInput, setTagInput] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [reusedUpload, setReusedUpload] = useState<{
    storage_path: string;
    url: string;
    original_name: string;
  } | null>(null);
  const [recoverableDraft, setRecoverableDraft] = useState<FormState | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [saving, setSaving] = useState(false);
  const [compressProgress, setCompressProgress] = useState<number | null>(null);
  const [drafting, setDrafting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const savedRef = useRef(false);

  const myUploadsQuery = useQuery({
    queryKey: ["my-uploads", "music", user?.id],
    enabled: Boolean(user && form.musicMode === "upload"),
    staleTime: 30_000,
    queryFn: async () => {
      const res = await apiFetch<{
        status: string;
        uploads: Array<{
          id: string;
          storage_path: string;
          url: string;
          original_name: string;
          size: number;
        }>;
      }>("/uploads/mine?bucket=music");
      return res.uploads ?? [];
    },
  });

  // Load any autosaved draft on mount (never overwrites silently).
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(draftStorageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<FormState>;
      if (parsed && typeof parsed.body === "string" && JSON.stringify(parsed) !== JSON.stringify(start)) {
        setRecoverableDraft({ ...start, ...parsed });
      }
    } catch {
      // ignore corrupted draft
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey]);

  // Autosave form changes quietly to localStorage.
  useEffect(() => {
    if (typeof window === "undefined" || savedRef.current) return;
    if (JSON.stringify(form) === JSON.stringify(start)) return;
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(draftStorageKey, JSON.stringify(form));
      } catch {
        // ignore storage quota errors
      }
    }, 600);
    return () => window.clearTimeout(t);
  }, [form, start, draftStorageKey]);

  function clearSavedDraft() {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(draftStorageKey);
    } catch {
      // ignore
    }
    setRecoverableDraft(null);
  }

  const filtersQuery = useQuery({
    queryKey: ["piece-filters", form.collection],
    queryFn: () => fetchFilterOptions(form.collection),
    staleTime: 60_000,
  });

  const suggestedTags = useMemo(() => {
    const ranked = filtersQuery.data?.tags ?? [];
    return ranked.filter((tag) => !form.tags.includes(tag)).slice(0, 8);
  }, [filtersQuery.data?.tags, form.tags]);

  const dirty =
    file !== null ||
    reusedUpload !== null ||
    tagInput.trim().length > 0 ||
    JSON.stringify(form) !== JSON.stringify(start);

  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
  }

  function addTagsFromInput(raw: string) {
    const incoming = raw.split(",");
    const next = normalizeTags([...form.tags, ...incoming]);
    set("tags", next);
    setTagInput("");
  }

  function removeTag(tag: string) {
    set("tags", form.tags.filter((t) => t !== tag));
  }

  function onTagKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      if (tagInput.trim()) addTagsFromInput(tagInput);
    } else if (e.key === "Backspace" && !tagInput && form.tags.length > 0) {
      const last = form.tags[form.tags.length - 1];
      if (last !== undefined) removeTag(last);
    }
  }

  // Preview of whatever music is currently chosen.
  const filePreview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (filePreview) URL.revokeObjectURL(filePreview); }, [filePreview]);
  const storedPreview = useQuery({
    queryKey: ["music-src-edit", existing?.music_storage_path, existing?.music_url],
    enabled: !!existing?.music_storage_path && form.musicMode === "upload" && !file,
    queryFn: () =>
      resolveMusicSrc({
        music_storage_path: existing!.music_storage_path,
        music_url: existing!.music_url ?? null,
      }),
  });
  const previewSrc =
    form.musicMode === "upload"
      ? filePreview ?? storedPreview.data ?? null
      : form.musicMode === "link" && isValidAudioUrl(form.musicUrl)
        ? form.musicUrl.trim()
        : null;

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("audio/")) {
      setErrors((e) => ({ ...e, musicFile: "That isn't an audio file (try mp3, m4a, wav, ogg)." }));
      return;
    }
    if (f.size > MAX_RAW_AUDIO_BYTES) {
      setErrors((e) => ({
        ...e,
        musicFile: `That file is over ${MAX_RAW_AUDIO_MB} MB even before compression. Try a shorter clip or paste a direct link.`,
      }));
      return;
    }
    setFile(f);
    setErrors((e) => ({ ...e, musicFile: undefined }));
    if (!form.musicTitle.trim()) set("musicTitle", f.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    pickFile(e.dataTransfer.files[0]);
  }

  function validate(): Errors {
    const e: Errors = {};
    if (!form.body.trim()) e.body = "The writing itself can't be empty.";
    if (form.body.length > 60000) e.body = "That's a little long (max 60,000 characters).";
    if (form.title.length > 300) e.title = "Keep the title under 300 characters.";
    if (form.collection === "loved" && !form.originalAuthor.trim()) {
      e.originalAuthor = "Original author is required for writings you love.";
    }
    const pendingTags = normalizeTags([...form.tags, ...tagInput.split(",")]);
    if (form.visibility === "public" && pendingTags.length === 0) {
      e.tags = "Add at least one tag before publishing publicly.";
    }
    if (form.musicMode === "link" && !isValidAudioUrl(form.musicUrl)) e.musicUrl = "Paste a full link starting with https://";
    if (form.musicMode === "upload" && !file && !reusedUpload && !existing?.music_storage_path) e.musicFile = "Choose an audio file, or pick another music option.";
    return e;
  }

  async function aiDraft() {
    if (!form.body.trim()) {
      setErrors((e) => ({ ...e, body: "Write something first, then the AI can respond to it." }));
      return;
    }
    setDrafting(true);
    try {
      const res = await apiFetch<{ text: string; error: string | null }>("/pieces/analysis/draft", {
        method: "POST",
        body: {
          title: form.title,
          body: form.body,
          collection: form.collection,
          ...(form.originalAuthor.trim() ? { originalAuthor: form.originalAuthor.trim() } : {}),
        },
      });
      if (res.error) toast.error(res.error);
      else set("analysis", res.text);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't draft a note right now");
    } finally {
      setDrafting(false);
    }
  }

  async function save() {
    if (!user) return;
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error("A few things need a look before saving");
      document.querySelector("[data-invalid=true]")?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSaving(true);
    try {
      let storagePath: string | null = null;
      let musicUrl: string | null = null;
      if (form.musicMode === "upload") {
        storagePath = reusedUpload?.storage_path ?? existing?.music_storage_path ?? null;
        musicUrl = reusedUpload
          ? isValidAudioUrl(reusedUpload.url)
            ? reusedUpload.url
            : null
          : existing?.music_storage_path && existing?.music_url && isValidAudioUrl(existing.music_url)
            ? existing.music_url
            : null;
        if (file) {
          let fileToUpload = file;
          if (shouldCompressAudio(file)) {
            setCompressProgress(0);
            const result = await compressAudioFile(file, {
              onProgress: (pct) => setCompressProgress(pct),
            });
            setCompressProgress(null);
            fileToUpload = result.file;
            if (result.compressed) {
              toast.info(
                `Compressed audio: ${formatFileSizeMb(result.originalBytes)} → ${formatFileSizeMb(result.finalBytes)}`,
              );
            }
          }

          if (fileToUpload.size > MAX_AUDIO_BYTES) {
            setErrors((e) => ({
              ...e,
              musicFile: `After compression, this file is still ${formatFileSizeMb(fileToUpload.size)} (max ${MAX_AUDIO_MB} MB). Trim it or paste a direct link.`,
            }));
            setSaving(false);
            return;
          }

          const uploaded = await apiUpload("music", fileToUpload);
          storagePath = uploaded.storage_path;
          musicUrl = isValidAudioUrl(uploaded.url) ? uploaded.url : null;
          if (uploaded.deduplicated) {
            toast.info("Matched an existing track — reused without using extra storage");
          }
        }
      } else if (form.musicMode === "link") {
        musicUrl = form.musicUrl.trim();
      }

      const finalTags = normalizeTags([...form.tags, ...tagInput.split(",")]);
      if (tagInput.trim()) {
        set("tags", finalTags);
        setTagInput("");
      }

      const payload: PiecePayload = {
        collection: form.collection,
        title: form.title.trim(),
        original_author: form.collection === "loved" ? form.originalAuthor.trim() || null : null,
        source: form.collection === "loved" ? form.source.trim() || null : null,
        body: form.body,
        tags: finalTags,
        theme: form.theme,
        music_storage_path: storagePath,
        music_url: musicUrl,
        music_title: form.musicMode === "none" ? null : form.musicTitle.trim() || null,
        analysis: form.analysis.trim(),
        visibility: form.visibility,
      };

      let id = existing?.id;
      if (existing) {
        // Server automatically deletes any replaced uploaded file path.
        await apiFetch<{ piece: Piece }>(`/pieces/${encodeURIComponent(existing.id)}`, {
          method: "PATCH",
          body: payload,
        });
      } else {
        const res = await apiFetch<{ piece: Piece }>("/pieces", {
          method: "POST",
          body: payload,
        });
        id = res.piece.id;
      }
      if (!id) throw new Error("Saved, but couldn't find the piece");

      if (form.notes !== start.notes) {
        try {
          await apiFetch(`/pieces/${encodeURIComponent(id)}/notes`, {
            method: "PUT",
            body: { body: form.notes },
          });
        } catch {
          toast.error("The piece saved, but your private notes didn't");
        }
      }

      savedRef.current = true;
      clearSavedDraft();
      await queryClient.invalidateQueries();
      toast.success(existing ? "Changes saved" : "Piece added to the archive");
      navigate({
        to: "/p/$pieceId",
        params: { pieceId: id },
        search: {
          order: undefined,
          writer: undefined,
          originalAuthor: undefined,
          tags: undefined,
          from: undefined,
        },
      });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't save");
    } finally {
      setCompressProgress(null);
      setSaving(false);
    }
  }

  async function remove() {
    if (!existing) return;
    try {
      // Server cascades deletion of piece_notes, piece_marginalia, and uploaded files.
      await apiFetch(`/pieces/${encodeURIComponent(existing.id)}`, {
        method: "DELETE",
      });
    } catch {
      toast.error("Couldn't delete");
      return;
    }
    savedRef.current = true;
    await queryClient.invalidateQueries();
    toast.success("Piece deleted");
    navigate({ to: "/studio" });
  }

  const words = form.body.trim() ? form.body.trim().split(/\s+/).length : 0;

  return (
    <form
      className="space-y-12 pb-28"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      noValidate
    >
      <UnsavedChangesGuard
        when={dirty}
        bypassRef={savedRef}
        title={existing ? "Leave without saving changes?" : "Leave without saving this piece?"}
        description={
          existing
            ? "You have unsaved edits to this piece. If you leave now, your changes will be lost."
            : "You've started writing a new piece. If you leave now, your draft will be lost."
        }
      />
      {recoverableDraft ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/40 bg-primary/5 px-4 py-3 text-xs">
          <span className="text-foreground/90">
            Found an unsaved local draft from earlier.
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setForm(recoverableDraft);
                setRecoverableDraft(null);
                toast.info("Draft restored");
              }}
            >
              Restore draft
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={clearSavedDraft}>
              Discard
            </Button>
          </div>
        </div>
      ) : null}

      {/* 01 */}
      <Section n="01" title="the piece">
        <div className="grid gap-2">
          <Label>Which collection?</Label>
          <div className="grid gap-3 sm:grid-cols-2">
            {(["own", "loved"] as const).map((c) => (
              <ChoiceCard
                key={c}
                selected={form.collection === c}
                onSelect={() => set("collection", c)}
                title={COLLECTIONS[c].label}
                hint={COLLECTIONS[c].blurb}
              />
            ))}
          </div>
        </div>

        <Field label="Title" error={errors.title} htmlFor="title" hint="Optional — it shows as “untitled” otherwise.">
          <Input id="title" value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. the year the river froze" className="font-serif text-lg" />
        </Field>

        {form.collection === "loved" ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Original Author" required error={errors.originalAuthor} htmlFor="author">
              <Input
                id="author"
                required
                aria-required="true"
                aria-invalid={!!errors.originalAuthor}
                value={form.originalAuthor}
                onChange={(e) => set("originalAuthor", e.target.value)}
                placeholder="e.g. Mary Oliver"
              />
            </Field>
            <Field label="Source" htmlFor="source" hint="Book, site, or link — optional.">
              <Input id="source" value={form.source} onChange={(e) => set("source", e.target.value)} placeholder="e.g. Devotions, 2017" />
            </Field>
          </div>
        ) : null}

        <Field
          label="Tags / Genre"
          required={form.visibility === "public"}
          error={errors.tags}
          htmlFor="tags"
          hint={
            form.visibility === "public"
              ? "Press Enter or comma to add tags — saved lowercase and trimmed."
              : "Optional for private/unlisted drafts — required before publishing publicly."
          }
        >
          <div
            className={cn(
              "flex flex-wrap items-center gap-2 rounded-md border bg-transparent px-3 py-2 focus-within:ring-1 focus-within:ring-ring",
              errors.tags ? "border-destructive" : "border-input",
            )}
          >
            {form.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs text-secondary-foreground"
              >
                {tag}
                <button
                  type="button"
                  onClick={() => removeTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <input
              id="tags"
              type="text"
              required={form.tags.length === 0}
              aria-required="true"
              aria-invalid={!!errors.tags}
              value={tagInput}
              onChange={(e) => {
                const val = e.target.value;
                if (errors.tags && val.trim()) {
                  setErrors((prev) => ({ ...prev, tags: undefined }));
                }
                if (val.includes(",")) {
                  addTagsFromInput(val);
                } else {
                  setTagInput(val);
                }
              }}
              onKeyDown={onTagKeyDown}
              onBlur={() => {
                if (tagInput.trim()) addTagsFromInput(tagInput);
              }}
              placeholder={form.tags.length === 0 ? "e.g. poetry, letter, rain, reflection" : "add another tag…"}
              className="min-w-[140px] flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          {suggestedTags.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5 pt-1" aria-label="Popular tag suggestions">
              <span className="mr-1 text-[11px] text-muted-foreground">Popular:</span>
              {suggestedTags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => set("tags", normalizeTags([...form.tags, tag]))}
                  className="rounded-full border border-border bg-background/40 px-2.5 py-0.5 text-[11px] text-muted-foreground transition-colors hover:border-primary/60 hover:text-foreground"
                >
                  + {tag}
                </button>
              ))}
            </div>
          ) : null}
        </Field>

        <Field label="The writing" required error={errors.body} htmlFor="body" hint={`${words} word${words === 1 ? "" : "s"} · line breaks are kept exactly as you type them`}>
          <Textarea
            id="body"
            value={form.body}
            onChange={(e) => set("body", e.target.value)}
            rows={16}
            placeholder="write or paste here…"
            className="font-serif text-lg leading-relaxed"
          />
        </Field>
      </Section>

      {/* 02 */}
      <Section n="02" title="music">
        <div className="grid gap-3 sm:grid-cols-3">
          <ChoiceCard selected={form.musicMode === "none"} onSelect={() => set("musicMode", "none")} title="No music" hint="Silence suits it." icon={<X className="h-4 w-4" />} />
          <ChoiceCard selected={form.musicMode === "upload"} onSelect={() => set("musicMode", "upload")} title="Upload a file" hint={`auto-compressed to MP3 · max ${MAX_AUDIO_MB} MB stored`} icon={<Upload className="h-4 w-4" />} />
          <ChoiceCard selected={form.musicMode === "link"} onSelect={() => set("musicMode", "link")} title="Paste a link" hint="Direct audio links, e.g. Catbox" icon={<Link2 className="h-4 w-4" />} />
        </div>

        {form.musicMode === "upload" ? (
          <div data-invalid={!!errors.musicFile}>
            <div
              role="button"
              tabIndex={0}
              onClick={() => fileInput.current?.click()}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") fileInput.current?.click(); }}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={onDrop}
              className={cn(
                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed p-8 text-center transition-colors",
                dragOver ? "border-primary bg-primary/10" : "border-border hover:border-paper/50",
                errors.musicFile && "border-destructive",
              )}
            >
              <FileAudio className="h-6 w-6 text-primary" />
              {file ? (
                <p className="text-sm">
                  {file.name} <span className="text-muted-foreground">· {formatFileSizeMb(file.size)}</span>
                  {shouldCompressAudio(file) ? (
                    <span className="block text-xs text-muted-foreground">
                      Will be auto-compressed to 128 kbps MP3 on save
                    </span>
                  ) : null}
                </p>
              ) : reusedUpload ? (
                <p className="text-sm">
                  Reusing: {reusedUpload.original_name || reusedUpload.storage_path}
                </p>
              ) : existing?.music_storage_path ? (
                <p className="text-sm">A file is already attached. Drop a new one to replace it.</p>
              ) : (
                <p className="text-sm">Drop an audio file here, or click to choose</p>
              )}
              <input ref={fileInput} type="file" accept="audio/*" className="hidden" onChange={(e) => { setReusedUpload(null); pickFile(e.target.files?.[0]); }} />
            </div>
            {errors.musicFile ? <p className="mt-2 text-xs text-destructive">{errors.musicFile}</p> : null}
            {(myUploadsQuery.data ?? []).length > 0 ? (
              <div className="mt-3 space-y-1.5">
                <p className="text-[11px] text-muted-foreground">Or reuse a track you already uploaded:</p>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {(myUploadsQuery.data ?? []).slice(0, 12).map((u) => {
                    const active = reusedUpload?.storage_path === u.storage_path;
                    return (
                      <button
                        key={u.id}
                        type="button"
                        onClick={() => {
                          setFile(null);
                          setReusedUpload({
                            storage_path: u.storage_path,
                            url: u.url,
                            original_name: u.original_name,
                          });
                          setErrors((prev) => ({ ...prev, musicFile: undefined }));
                          if (!form.musicTitle.trim() && u.original_name) {
                            set("musicTitle", u.original_name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
                          }
                        }}
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] transition-colors",
                          active
                            ? "border-primary bg-primary text-primary-foreground"
                            : "border-border bg-background/50 text-muted-foreground hover:border-primary/60 hover:text-foreground",
                        )}
                      >
                        <Music2 className="h-3 w-3" />
                        <span className="max-w-[180px] truncate">
                          {u.original_name || "uploaded track"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {form.musicMode === "link" ? (
          <Field label="Audio link" error={errors.musicUrl} htmlFor="musicUrl" hint="Use a link that points straight at the audio file, like https://files.catbox.moe/abc123.mp3">
            <Input id="musicUrl" type="url" value={form.musicUrl} onChange={(e) => set("musicUrl", e.target.value)} placeholder="https://files.catbox.moe/…" />
          </Field>
        ) : null}

        {form.musicMode !== "none" ? (
          <>
            <Field label="Track name" htmlFor="musicTitle" hint="Shown next to the player, e.g. “Nils Frahm — Says”.">
              <Input id="musicTitle" value={form.musicTitle} onChange={(e) => set("musicTitle", e.target.value)} placeholder="artist — song" />
            </Field>
            {previewSrc ? (
              <div className="flex items-center gap-3 rounded-xl border border-border p-3">
                <Music2 className="h-4 w-4 shrink-0 text-primary" />
                <audio controls src={previewSrc} className="h-9 w-full" preload="metadata" />
              </div>
            ) : null}
          </>
        ) : null}
      </Section>

      {/* 03 */}
      <Section n="03" title="atmosphere">
        <div className="grid gap-2">
          <Label>Curated reading environment</Label>
          <p className="text-xs text-muted-foreground">
            Choose the author-curated default palette for this piece. Readers can always toggle environments instantly.
          </p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <ChoiceCard
              selected={!form.theme || form.theme === "none"}
              onSelect={() => set("theme", "")}
              title="Reader's Default"
              hint="Inherits each reader's last chosen global environment"
              icon={<Sparkles className="h-4 w-4 text-muted-foreground" />}
            />
            {READER_THEMES.map((t) => (
              <ChoiceCard
                key={t.value}
                selected={form.theme === t.value}
                onSelect={() => set("theme", t.value)}
                title={t.label}
                hint={t.description}
                icon={
                  <div
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-border shadow-xs"
                    style={{ backgroundColor: t.bgHex }}
                  >
                    <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: t.accentHex }} />
                  </div>
                }
              />
            ))}
          </div>
        </div>
      </Section>

      {/* 04 */}
      <Section n="04" title="notes">
        <Field label="Private notes" htmlFor="notes" hint="Only you ever see these. They open from the left side of the piece." icon={<Lock className="h-3 w-3" />}>
          <Textarea id="notes" value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={5} placeholder="where it came from, what you'd change…" className="font-serif text-base" />
        </Field>
        <Field label="Public analysis note" htmlFor="analysis" hint="Everyone can read this. It slides up from the bottom of the piece." icon={<Globe className="h-3 w-3" />}>
          <Textarea id="analysis" value={form.analysis} onChange={(e) => set("analysis", e.target.value)} rows={6} placeholder="a close reading, or feedback…" className="font-serif text-base" />
          <div className="flex justify-end">
            <Button type="button" variant="outline" size="sm" onClick={aiDraft} disabled={drafting}>
              <Wand2 /> {drafting ? "drafting…" : form.analysis ? "redraft with AI" : "draft with AI"}
            </Button>
          </div>
        </Field>
      </Section>

      {/* 05 */}
      <Section n="05" title="who can see it">
        <div className="grid gap-3 sm:grid-cols-3">
          {(["public", "unlisted", "private"] as const).map((v) => (
            <ChoiceCard
              key={v}
              selected={form.visibility === v}
              onSelect={() => set("visibility", v)}
              title={VISIBILITY[v].label}
              hint={VISIBILITY[v].hint}
              icon={v === "public" ? <Globe className="h-4 w-4" /> : v === "unlisted" ? <EyeOff className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            />
          ))}
        </div>
      </Section>

      {/* actions */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3 sm:px-8">
          {existing ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="ghost" size="sm" className="text-destructive hover:text-destructive">
                  <Trash2 /> delete
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete this piece?</AlertDialogTitle>
                  <AlertDialogDescription>
                    “{existing.title || "untitled"}”, its music file and your private notes will be removed for good.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep it</AlertDialogCancel>
                  <AlertDialogAction onClick={remove}>Delete</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
          <span className="ml-auto text-xs text-muted-foreground">{dirty ? "unsaved changes" : "no changes"}</span>
          <Button type="submit" disabled={saving}>
            {compressProgress !== null
              ? `compressing… ${compressProgress}%`
              : saving
                ? "saving…"
                : existing
                  ? "save changes"
                  : "add to archive"}
          </Button>
        </div>
      </div>
    </form>
  );
}

function Section({ n, title, children }: { n: string; title: string; children: ReactNode }) {
  return (
    <section className="space-y-5">
      <div className="flex items-baseline gap-3 border-b border-border pb-2">
        <span className="text-xs text-primary">{n}</span>
        <h2 className="font-serif text-2xl italic">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  htmlFor,
  error,
  hint,
  icon,
  required,
  children,
}: {
  label: string;
  htmlFor: string;
  error?: string | undefined;
  hint?: string;
  icon?: ReactNode;
  required?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-2" data-invalid={!!error}>
      <Label htmlFor={htmlFor} className="flex items-center gap-1.5">
        {icon}
        <span>
          {label}
          {required ? (
            <span className="ml-0.5 text-destructive" aria-hidden="true">
              *
            </span>
          ) : null}
        </span>
      </Label>
      {children}
      {error ? <p className="text-xs text-destructive">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

function ChoiceCard({
  selected,
  onSelect,
  title,
  hint,
  icon,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  hint: string;
  icon?: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={cn(
        "flex flex-col items-start gap-1 rounded-xl border p-4 text-left transition-colors",
        selected ? "border-primary bg-primary/10" : "border-border hover:border-paper/40",
      )}
    >
      <span className="flex items-center gap-2 text-sm">
        {icon}
        {title}
      </span>
      <span className="text-xs text-muted-foreground">{hint}</span>
    </button>
  );
}
