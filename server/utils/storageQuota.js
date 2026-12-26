import mongoose from "mongoose";
import { MediaObject } from "../models/MediaObject.js";
import { User } from "../models/User.js";
import { UserRole } from "../models/UserRole.js";
import { AppError } from "./AppError.js";
import { removeUploadedFile } from "./files.js";
import { logger } from "./logger.js";
import { deleteS3Object, isS3Enabled } from "./s3.js";
import { sendEmail } from "./sendEmail.js";

// Default 9.5 GB cap leaves headroom inside the 10 GB free tiers of Backblaze B2 / Cloudflare R2.
export const DEFAULT_STORAGE_QUOTA_BYTES = Math.floor(9.5 * 1024 * 1024 * 1024);

export const STORAGE_WARNING_THRESHOLDS = [80, 90];

const storageAlertStateSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true },
    last_threshold_notified: { type: Number, default: 0 },
    updated_at: { type: Date, default: Date.now },
  },
  {
    collection: "storage_alert_state",
    versionKey: false,
    timestamps: false,
  },
);

const StorageAlertState =
  mongoose.models.StorageAlertState ??
  mongoose.model("StorageAlertState", storageAlertStateSchema);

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

export function getWarningThreshold(usedBytes, quotaBytes) {
  if (quotaBytes <= 0) return null;
  const pct = (usedBytes / quotaBytes) * 100;
  let reached = null;
  for (const t of STORAGE_WARNING_THRESHOLDS) {
    if (pct >= t) reached = t;
  }
  return reached;
}

function formatGb(bytes) {
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Fires once per threshold crossing (80%, 90%) and emails every admin via EMAIL_WEBHOOK_URL.
 * Resets automatically when usage drops back below 75%.
 */
export async function checkAndNotifyAdminStorageQuota() {
  try {
    const [usedBytes, quotaBytes] = await Promise.all([
      getTotalStoredBytes(),
      Promise.resolve(getStorageQuotaBytes()),
    ]);
    if (quotaBytes <= 0) return;

    const pct = (usedBytes / quotaBytes) * 100;
    const threshold = getWarningThreshold(usedBytes, quotaBytes);
    const state = await StorageAlertState.findById("global").lean();
    const lastNotified = state?.last_threshold_notified ?? 0;

    if (pct < 75 && lastNotified > 0) {
      await StorageAlertState.findOneAndUpdate(
        { _id: "global" },
        { $set: { last_threshold_notified: 0, updated_at: new Date() } },
        { upsert: true },
      );
      return;
    }

    if (!threshold || threshold <= lastNotified) return;

    await StorageAlertState.findOneAndUpdate(
      { _id: "global" },
      { $set: { last_threshold_notified: threshold, updated_at: new Date() } },
      { upsert: true },
    );

    const adminRoles = await UserRole.find({ role: "admin" }).select("user_id -_id").lean();
    const adminIds = adminRoles.map((r) => r.user_id);
    if (adminIds.length === 0) return;

    const admins = await User.find({ _id: { $in: adminIds } }).select("email -_id").lean();
    const subject = `Marginalia storage warning: ${threshold}% used (${formatGb(usedBytes)} / ${formatGb(quotaBytes)})`;
    const html = `
      <div style="font-family: Georgia, serif; max-width: 560px; margin: 0 auto; color: #222;">
        <h2 style="font-style: italic; font-weight: normal;">Marginalia storage alert</h2>
        <p>Your archive storage has reached <strong>${pct.toFixed(1)}%</strong> of its free-tier quota guard.</p>
        <p style="font-family: monospace; font-size: 13px; background: #f4f4f5; padding: 12px 14px; border-radius: 8px;">
          Used: ${formatGb(usedBytes)} / ${formatGb(quotaBytes)}<br />
          Threshold: ${threshold}%
        </p>
        <p style="font-size: 13px; color: #555;">
          Once storage reaches 100%, new uploads will pause gracefully while existing pieces continue playing and direct audio links stay enabled.
        </p>
      </div>
    `;

    await Promise.allSettled(
      admins
        .filter((a) => typeof a.email === "string" && a.email.trim())
        .map((admin) => sendEmail({ to: admin.email, subject, html })),
    );
  } catch (err) {
    logger.warn("Admin storage quota alert check failed", { error: err.message });
  }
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
    void checkAndNotifyAdminStorageQuota();
  }

  return deleted;
}
