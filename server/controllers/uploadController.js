import { createHash } from "node:crypto";
import fs from "node:fs";
import { body, param } from "express-validator";
import { MediaObject, Piece, STORAGE_BUCKETS, User } from "../models/index.js";
import {
  MAX_AUDIO_BYTES,
  MAX_AVATAR_BYTES,
  MAX_COVER_BYTES,
  createMediaUpload,
  generateStorageFilename,
  getRelativeStoragePath,
  validateUploadMeta,
} from "../middlewares/upload.js";
import { AppError } from "../utils/AppError.js";
import { removeUploadedFile } from "../utils/files.js";
import { logger } from "../utils/logger.js";
import { isOwnedStoragePath } from "../utils/pieceAccess.js";
import {
  buildPublicObjectUrl,
  createPresignedPutUrl,
  deleteS3Object,
  getS3Config,
  headS3Object,
  isS3Enabled,
} from "../utils/s3.js";
import {
  assertStorageQuota,
  checkAndNotifyAdminStorageQuota,
  cleanupUnreferencedMedia,
  getStorageQuotaBytes,
  getTotalStoredBytes,
  getWarningThreshold,
} from "../utils/storageQuota.js";

const bucketUploaders = Object.fromEntries(
  STORAGE_BUCKETS.map((bucket) => [bucket, createMediaUpload(bucket).single("file")]),
);

const SHA256_REGEX = /^[a-f0-9]{64}$/i;

function computeFileSha256(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha256");
    const stream = fs.createReadStream(filePath);
    stream.on("data", (chunk) => hash.update(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(hash.digest("hex")));
  });
}

function buildUploadPayload(mediaDoc, { deduplicated = false } = {}) {
  return {
    status: "success",
    bucket: mediaDoc.bucket,
    storage_path: mediaDoc.storage_path,
    url: mediaDoc.public_url,
    original_name: mediaDoc.original_name,
    mime_type: mediaDoc.mime_type,
    size: mediaDoc.size,
    provider: mediaDoc.provider,
    deduplicated,
  };
}

export const bucketParamValidation = [
  param("bucket")
    .isIn(STORAGE_BUCKETS)
    .withMessage(`bucket must be one of: ${STORAGE_BUCKETS.join(", ")}`),
];

export const deleteUploadBodyValidation = [
  ...bucketParamValidation,
  body("storage_path")
    .optional()
    .isString()
    .withMessage("storage_path must be a string"),
];

export const presignUploadValidation = [
  ...bucketParamValidation,
  body("sha256")
    .isString()
    .matches(SHA256_REGEX)
    .withMessage("sha256 must be a 64-character hex string"),
  body("size")
    .isInt({ min: 1 })
    .withMessage("size must be a positive integer"),
  body("mime_type")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("mime_type is required"),
  body("original_name")
    .optional()
    .isString()
    .isLength({ max: 300 })
    .withMessage("original_name must be under 300 characters"),
];

export const completeUploadValidation = [
  ...presignUploadValidation,
  body("storage_path")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("storage_path is required"),
];

/**
 * Multer middleware dispatcher selecting the right bucket uploader (music, recitations, cover-art, avatars).
 */
export function runBucketUpload(req, res, next) {
  const { bucket } = req.params;
  const uploader = bucketUploaders[bucket];
  if (!uploader) {
    return next(new AppError(`Unsupported upload bucket: ${bucket}`, 400));
  }
  return uploader(req, res, next);
}

/**
 * GET /api/uploads/status
 * Admin-only: reports active storage provider, total usage, quota, warning threshold, and per-file caps.
 */
export async function handleStorageStatus(_req, res, next) {
  try {
    const cfg = getS3Config();
    const usedBytes = await getTotalStoredBytes();
    const quotaBytes = getStorageQuotaBytes();
    const percentUsed = quotaBytes > 0 ? Math.min(100, (usedBytes / quotaBytes) * 100) : 0;
    const warningThreshold = getWarningThreshold(usedBytes, quotaBytes);
    return res.json({
      status: "success",
      provider: cfg.provider,
      used_bytes: usedBytes,
      quota_bytes: quotaBytes,
      remaining_bytes: Math.max(0, quotaBytes - usedBytes),
      percent_used: Math.round(percentUsed * 10) / 10,
      warning_threshold: warningThreshold,
      max_audio_bytes: MAX_AUDIO_BYTES,
      max_cover_bytes: MAX_COVER_BYTES,
      max_avatar_bytes: MAX_AVATAR_BYTES,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/uploads/mine?bucket=music
 * Authenticated: lists uploaded files owned by (or deduplicated for) the signed-in user
 * so writers can reuse previously uploaded audio without re-uploading from disk.
 */
export async function handleListMyUploads(req, res, next) {
  try {
    const rawBucket = typeof req.query.bucket === "string" ? req.query.bucket.trim() : "music";
    if (!STORAGE_BUCKETS.includes(rawBucket)) {
      return next(new AppError(`bucket must be one of: ${STORAGE_BUCKETS.join(", ")}`, 400));
    }

    const docs = await MediaObject.find({
      bucket: rawBucket,
      owner_ids: req.user.id,
    })
      .sort({ created_at: -1 })
      .limit(50)
      .lean();

    return res.json({
      status: "success",
      bucket: rawBucket,
      uploads: docs.map((doc) => ({
        id: doc._id,
        bucket: doc.bucket,
        storage_path: doc.storage_path,
        url: doc.public_url,
        original_name: doc.original_name,
        mime_type: doc.mime_type,
        size: doc.size,
        provider: doc.provider,
        created_at: doc.created_at,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/uploads/:bucket/presign
 * Writer-only: checks size limit, SHA-256 deduplication, and total storage quota.
 * - If duplicate exists: registers caller in owner_ids and returns mode="deduplicated".
 * - If S3 (Backblaze B2 / Cloudflare R2) is configured: returns mode="presigned" + direct PUT URL.
 * - Otherwise (local disk mode): returns mode="local" so client posts to POST /api/uploads/:bucket.
 */
export async function handlePresignUpload(req, res, next) {
  try {
    const { bucket } = req.params;
    const sha256 = req.body.sha256.trim().toLowerCase();
    const originalName = typeof req.body.original_name === "string" ? req.body.original_name.trim() : "";

    const { mimeType, size } = validateUploadMeta(bucket, {
      mimeType: req.body.mime_type,
      size: req.body.size,
    });

    const existing = await MediaObject.findOneAndUpdate(
      { bucket, sha256 },
      { $addToSet: { owner_ids: req.user.id } },
      { new: true },
    ).lean();

    if (existing) {
      logger.info("Media deduplicated (presign)", {
        bucket,
        storagePath: existing.storage_path,
        userId: req.user.id,
      });
      return res.json({
        mode: "deduplicated",
        ...buildUploadPayload(existing, { deduplicated: true }),
      });
    }

    await assertStorageQuota(size);

    if (!isS3Enabled()) {
      return res.json({
        mode: "local",
        status: "success",
        bucket,
        max_bytes: size,
      });
    }

    const filename = generateStorageFilename(originalName, bucket);
    const storagePath = `${req.user.id}/${filename}`;
    const presigned = createPresignedPutUrl({
      bucket,
      storagePath,
      contentType: mimeType,
      expiresIn: 300,
    });

    return res.json({
      mode: "presigned",
      status: "success",
      bucket,
      storage_path: storagePath,
      upload_url: presigned.uploadUrl,
      url: presigned.publicUrl,
      headers: presigned.headers,
      expires_in: presigned.expiresIn,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/uploads/:bucket/complete
 * Writer-only: verifies a direct S3 upload completed cleanly and records MediaObject metadata.
 */
export async function handleCompleteUpload(req, res, next) {
  try {
    if (!isS3Enabled()) {
      return next(new AppError("Direct S3 uploads are not enabled on this server", 400));
    }

    const { bucket } = req.params;
    const storagePath = req.body.storage_path.trim();
    const sha256 = req.body.sha256.trim().toLowerCase();
    const originalName = typeof req.body.original_name === "string" ? req.body.original_name.trim() : "";

    if (!isOwnedStoragePath(storagePath, req.user.id)) {
      return next(new AppError("Forbidden: storage_path does not belong to you", 403));
    }

    const { mimeType, size: declaredSize } = validateUploadMeta(bucket, {
      mimeType: req.body.mime_type,
      size: req.body.size,
    });

    const existingByHash = await MediaObject.findOneAndUpdate(
      { bucket, sha256 },
      { $addToSet: { owner_ids: req.user.id } },
      { new: true },
    ).lean();

    if (existingByHash) {
      if (existingByHash.storage_path !== storagePath) {
        await deleteS3Object(bucket, storagePath).catch(() => {});
      }
      return res.status(200).json(buildUploadPayload(existingByHash, { deduplicated: true }));
    }

    const head = await headS3Object(bucket, storagePath);
    if (!head?.exists) {
      return next(new AppError("Uploaded file was not found in object storage", 400));
    }

    const actualSize = head.size > 0 ? head.size : declaredSize;
    try {
      validateUploadMeta(bucket, { mimeType, size: actualSize });
      await assertStorageQuota(actualSize);
    } catch (err) {
      await deleteS3Object(bucket, storagePath).catch(() => {});
      throw err;
    }

    const publicUrl = buildPublicObjectUrl(bucket, storagePath);
    const created = await MediaObject.create({
      bucket,
      storage_path: storagePath,
      sha256,
      size: actualSize,
      mime_type: mimeType,
      original_name: originalName.slice(0, 300),
      provider: "s3",
      public_url: publicUrl,
      owner_ids: [req.user.id],
    });

    logger.info("S3 media upload recorded", {
      bucket,
      storagePath,
      size: actualSize,
      userId: req.user.id,
    });

    void checkAndNotifyAdminStorageQuota();
    return res.status(201).json(buildUploadPayload(created));
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/uploads/:bucket
 * Writer-only: saves uploaded file to server/uploads/<bucket>/<userId>/<uuid>.<ext>,
 * deduplicates by SHA-256, enforces quota, and returns storage_path plus URL.
 */
export async function handleUpload(req, res, next) {
  const { bucket } = req.params;
  const storagePath = getRelativeStoragePath(req, req.file);
  try {
    if (!req.file) {
      return next(new AppError("No file provided (use multipart field name 'file')", 400));
    }
    if (!storagePath) {
      return next(new AppError("Failed to determine storage path", 500));
    }

    const sha256 = await computeFileSha256(req.file.path);

    const existing = await MediaObject.findOneAndUpdate(
      { bucket, sha256 },
      { $addToSet: { owner_ids: req.user.id } },
      { new: true },
    ).lean();

    if (existing) {
      await removeUploadedFile(bucket, storagePath);
      logger.info("Media deduplicated (local upload)", {
        bucket,
        storagePath: existing.storage_path,
        userId: req.user.id,
      });
      return res.status(200).json(buildUploadPayload(existing, { deduplicated: true }));
    }

    try {
      await assertStorageQuota(req.file.size);
    } catch (err) {
      await removeUploadedFile(bucket, storagePath);
      throw err;
    }

    const publicUrl = `/uploads/${bucket}/${storagePath}`;
    const created = await MediaObject.create({
      bucket,
      storage_path: storagePath,
      sha256,
      size: req.file.size,
      mime_type: req.file.mimetype,
      original_name: (req.file.originalname || "").slice(0, 300),
      provider: "local",
      public_url: publicUrl,
      owner_ids: [req.user.id],
    });

    logger.info("Media uploaded", {
      bucket,
      storagePath,
      size: req.file.size,
      userId: req.user.id,
    });

    void checkAndNotifyAdminStorageQuota();
    return res.status(201).json(buildUploadPayload(created));
  } catch (err) {
    if (storagePath) {
      await removeUploadedFile(bucket, storagePath).catch(() => {});
    }
    return next(err);
  }
}

/**
 * DELETE /api/uploads/:bucket/*  (or DELETE /api/uploads/:bucket with body { storage_path })
 * Writer-only: verifies ownership and deletes the file only when unreferenced.
 */
export async function handleDeleteUpload(req, res, next) {
  try {
    const { bucket } = req.params;
    const rawPath = req.params[0] || req.body?.storage_path || req.query?.storage_path;

    if (!rawPath || typeof rawPath !== "string") {
      return next(new AppError("storage_path is required", 400));
    }

    const isDirectOwner = isOwnedStoragePath(rawPath, req.user.id);
    const isSharedOwner = !isDirectOwner
      ? Boolean(await MediaObject.exists({ bucket, storage_path: rawPath, owner_ids: req.user.id }))
      : false;

    if (!isDirectOwner && !isSharedOwner) {
      return next(new AppError("Forbidden: you can only delete your own uploads", 403));
    }

    const deleted = await cleanupUnreferencedMedia(bucket, rawPath, {
      PieceModel: Piece,
      UserModel: User,
    });
    return res.json({ status: "success", deleted });
  } catch (err) {
    return next(err);
  }
}
