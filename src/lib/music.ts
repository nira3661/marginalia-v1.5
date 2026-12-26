import { resolveUploadUrl } from "./api";
import type { StorageBucket } from "./pieces";

export const MAX_AUDIO_MB = 15;
export const MAX_AUDIO_BYTES = MAX_AUDIO_MB * 1024 * 1024;
export const MAX_COVER_BYTES = 10 * 1024 * 1024;

export function isValidAudioUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

async function resolveStoredUrl(
  bucket: StorageBucket,
  path: string | null,
  externalUrl: string | null,
): Promise<string | null> {
  // Prefer full http(s) URLs (direct B2/R2 CDN links or pasted audio links) over local /uploads paths.
  if (externalUrl?.trim() && isValidAudioUrl(externalUrl)) {
    return externalUrl.trim();
  }
  if (path) {
    return resolveUploadUrl(bucket, path);
  }
  return null;
}

/** Resolves uploaded music paths (or S3/CDN/external URLs) to a playable audio URL. */
export function resolveMusicSrc(piece: {
  music_storage_path: string | null;
  music_url: string | null;
}): Promise<string | null> {
  return resolveStoredUrl("music", piece.music_storage_path, piece.music_url);
}

export function resolveRecitationSrc(piece: {
  recitation_storage_path: string | null;
  recitation_url: string | null;
}): Promise<string | null> {
  return resolveStoredUrl("recitations", piece.recitation_storage_path, piece.recitation_url);
}

export function resolveCoverSrc(piece: {
  cover_image_storage_path: string | null;
  cover_image_url: string | null;
}): Promise<string | null> {
  return resolveStoredUrl("cover-art", piece.cover_image_storage_path, piece.cover_image_url);
}
