import { MediaObject } from "../models/MediaObject.js";
import { AppError } from "./AppError.js";
import { removeUploadedFile } from "./files.js";
import { logger } from "./logger.js";
import { deleteS3Object, isS3Enabled } from "./s3.js";

// Default 9.5 GB cap leaves headroom inside the 10 GB free tiers of Backblaze B2 / Cloudflare R2.
export const DEFAULT_STORAGE_QUOTA_BYTES = Math.floor(9.5 * 1024 * 1024 * 1024);

export function getStorageQuotaBytes() {
  const raw = Number(process.env.STORAGE_QUOTA_BYTES);
  if (Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return DEFAULT_STORAGE_QUOTA_BYTES;
}

export async function getTotalStoredBytes() {
  const result = await MediaObject.aggregate([
    {
      $group: {
        _id: null,
        total: { $sum: "$size" },
      },
    },
  ]);
  return result[0]?.total ?? 0;
}

export async function assertStorageQuota(incomingBytes) {
  const quotaBytes = getStorageQuotaBytes();
  const usedBytes = await getTotalStoredBytes();
  if (usedBytes + incomingBytes > quotaBytes) {
    throw new AppError(
      "Archive storage is currently full. You can still attach music by pasting a direct audio link.",
      507,
    );
  }
  return { usedBytes, quotaBytes };
}

/**
 * Deletes a stored media object from local disk or S3 only when no Piece or User
 * document still references it. Prevents accidental deletion of deduplicated files.
 */
export async function cleanupUnreferencedMedia(bucket, storagePath, { PieceModel, UserModel } = {}) {
  if (!storagePath || typeof storagePath !== "string") return false;

  const bucketFieldMap = {
    music: { model: "piece", field: "music_storage_path" },
    recitations: { model: "piece", field: "recitation_storage_path" },
    "cover-art": { model: "piece", field: "cover_image_storage_path" },
    avatars: { model: "user", field: "avatar_url" },
  };

  const refInfo = bucketFieldMap[bucket];
  if (refInfo?.model === "piece" && PieceModel) {
    const remaining = await PieceModel.countDocuments({ [refInfo.field]: storagePath });
    if (remaining > 0) {
      logger.debug("Keeping deduplicated media object (still referenced)", {
        bucket,
        storagePath,
        remaining,
      });
      return false;
    }
  } else if (refInfo?.model === "user" && UserModel) {
    const avatarSuffix = `/uploads/avatars/${storagePath}`;
    const remaining = await UserModel.countDocuments({
      $or: [
        { avatar_storage_path: storagePath },
        { avatar_url: avatarSuffix },
      ],
    });
    if (remaining > 0) return false;
  }

  const mediaDoc = await MediaObject.findOne({ bucket, storage_path: storagePath }).lean();
  let deleted = false;

  if (mediaDoc?.provider === "s3" || (!mediaDoc && isS3Enabled())) {
    try {
      deleted = await deleteS3Object(bucket, storagePath);
    } catch (err) {
      logger.warn("Failed to delete S3 object", {
        bucket,
        storagePath,
        error: err.message,
      });
    }
  } else {
    deleted = await removeUploadedFile(bucket, storagePath);
  }

  if (mediaDoc) {
    await MediaObject.deleteOne({ _id: mediaDoc._id });
  }

  return deleted;
}
