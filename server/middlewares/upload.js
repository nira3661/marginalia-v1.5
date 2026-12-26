import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import multer from "multer";
import { AppError } from "../utils/AppError.js";
import { getBucketDir } from "../utils/files.js";

// Mirrors limits from src/lib/music.ts (default 15 MB per audio file to fit free tiers).
const DEFAULT_MAX_AUDIO_BYTES = 15 * 1024 * 1024;
const envMaxAudio = Number(process.env.MAX_AUDIO_BYTES);
export const MAX_AUDIO_BYTES =
  Number.isFinite(envMaxAudio) && envMaxAudio > 0
    ? Math.floor(envMaxAudio)
    : DEFAULT_MAX_AUDIO_BYTES;
export const MAX_COVER_BYTES = 10 * 1024 * 1024;
export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;

const ALLOWED_AVATAR_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

function formatMegabytes(bytes) {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

export const BUCKET_RULES = {
  music: {
    maxBytes: MAX_AUDIO_BYTES,
    mimePrefix: "audio/",
    defaultExt: "mp3",
    errorMessage: "Only audio files are allowed (mp3, m4a, wav, ogg).",
    sizeMessage: `Audio files must be ${formatMegabytes(MAX_AUDIO_BYTES)} or smaller. Try compressing to MP3/M4A (128 kbps) or paste a direct link.`,
  },
  recitations: {
    maxBytes: MAX_AUDIO_BYTES,
    mimePrefix: "audio/",
    defaultExt: "mp3",
    errorMessage: "Only audio files are allowed (mp3, m4a, wav, ogg).",
    sizeMessage: `Audio files must be ${formatMegabytes(MAX_AUDIO_BYTES)} or smaller. Try compressing to MP3/M4A (128 kbps) or paste a direct link.`,
  },
  "cover-art": {
    maxBytes: MAX_COVER_BYTES,
    mimePrefix: "image/",
    defaultExt: "jpg",
    errorMessage: "Only image files are allowed for cover artwork.",
    sizeMessage: `Cover images must be ${formatMegabytes(MAX_COVER_BYTES)} or smaller.`,
  },
  avatars: {
    maxBytes: MAX_AVATAR_BYTES,
    allowedMimeTypes: ALLOWED_AVATAR_MIME_TYPES,
    defaultExt: "jpg",
    errorMessage: "Only JPEG, PNG, WebP, GIF, or AVIF image files are allowed for avatars.",
    sizeMessage: `Avatars must be ${formatMegabytes(MAX_AVATAR_BYTES)} or smaller.`,
  },
};

export function getBucketRule(bucket) {
  return BUCKET_RULES[bucket] || null;
}

export function generateStorageFilename(originalName, bucket) {
  const rule = getBucketRule(bucket);
  const defaultExt = rule?.defaultExt || "bin";
  const rawExt = path.extname(originalName || "").slice(1).toLowerCase();
  const safeExt = rawExt.replace(/[^a-z0-9]/g, "") || defaultExt;
  return `${randomUUID()}.${safeExt}`;
}

export function validateUploadMeta(bucket, { mimeType, size }) {
  const rule = getBucketRule(bucket);
  if (!rule) {
    throw new AppError(`Unsupported upload bucket: ${bucket}`, 400);
  }
  const normalizedMime = typeof mimeType === "string" ? mimeType.trim().toLowerCase() : "";
  if (!normalizedMime) {
    throw new AppError(rule.errorMessage, 400);
  }
  if (rule.allowedMimeTypes) {
    if (!rule.allowedMimeTypes.has(normalizedMime)) {
      throw new AppError(rule.errorMessage, 400);
    }
  } else if (!normalizedMime.startsWith(rule.mimePrefix)) {
    throw new AppError(rule.errorMessage, 400);
  }

  const numericSize = Number(size);
  if (!Number.isFinite(numericSize) || numericSize <= 0) {
    throw new AppError("File size must be greater than 0 bytes.", 400);
  }
  if (numericSize > rule.maxBytes) {
    throw new AppError(rule.sizeMessage, 413);
  }

  return { rule, mimeType: normalizedMime, size: Math.floor(numericSize) };
}

/**
 * Creates a multer instance storing files at:
 *   server/uploads/<bucket>/<userId>/<uuid>.<ext>
 * matching the existing storage path convention.
 */
export function createMediaUpload(bucket) {
  const rule = getBucketRule(bucket);
  if (!rule) {
    throw new Error(`Unsupported upload bucket: ${bucket}`);
  }

  const storage = multer.diskStorage({
    destination(req, _file, cb) {
      const userId = req.user?.id;
      if (!userId) {
        return cb(new AppError("Authentication required before uploading files", 401));
      }
      const userDir = path.join(getBucketDir(bucket), userId);
      fs.mkdir(userDir, { recursive: true }, (err) => {
        if (err) return cb(err);
        return cb(null, userDir);
      });
    },
    filename(_req, file, cb) {
      cb(null, generateStorageFilename(file.originalname, bucket));
    },
  });

  const fileFilter = (_req, file, cb) => {
    if (!file.mimetype) {
      return cb(new AppError(rule.errorMessage, 400));
    }
    if (rule.allowedMimeTypes) {
      if (!rule.allowedMimeTypes.has(file.mimetype.toLowerCase())) {
        return cb(new AppError(rule.errorMessage, 400));
      }
      return cb(null, true);
    }
    if (!file.mimetype.startsWith(rule.mimePrefix)) {
      return cb(new AppError(rule.errorMessage, 400));
    }
    return cb(null, true);
  };

  return multer({
    storage,
    fileFilter,
    limits: {
      fileSize: rule.maxBytes,
    },
  });
}

/**
 * Converts a multer file written under `<bucket>/<userId>/<filename>` into
 * the relative storage path `<userId>/<filename>`.
 */
export function getRelativeStoragePath(req, file) {
  if (!req.user?.id || !file?.filename) return null;
  return `${req.user.id}/${file.filename}`;
}
