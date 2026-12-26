import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { STORAGE_BUCKETS } from "./constants.js";

const mediaObjectSchema = new mongoose.Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    bucket: {
      type: String,
      enum: STORAGE_BUCKETS,
      required: true,
    },
    storage_path: {
      type: String,
      required: true,
    },
    sha256: {
      type: String,
      required: true,
      match: [/^[a-f0-9]{64}$/i, "sha256 must be a 64-character hex string"],
    },
    size: {
      type: Number,
      required: true,
      min: 0,
    },
    mime_type: {
      type: String,
      default: "application/octet-stream",
    },
    original_name: {
      type: String,
      default: "",
      maxlength: 300,
    },
    provider: {
      type: String,
      enum: ["local", "s3"],
      default: "local",
      required: true,
    },
    public_url: {
      type: String,
      required: true,
    },
    // Tracks every user who uploaded a file matching this SHA-256 so
    // cross-user deduplication stays authorized without exposing unshared files.
    owner_ids: {
      type: [String],
      default: [],
      required: true,
    },
  },
  {
    collection: "media_objects",
    timestamps: { createdAt: "created_at", updatedAt: "updated_at" },
    toJSON: {
      virtuals: true,
      versionKey: false,
      transform: (_doc, ret) => {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      versionKey: false,
      transform: (_doc, ret) => {
        ret.id = ret._id;
        delete ret._id;
        return ret;
      },
    },
  },
);

mediaObjectSchema.index({ bucket: 1, sha256: 1 }, { unique: true });
mediaObjectSchema.index({ bucket: 1, storage_path: 1 }, { unique: true });
mediaObjectSchema.index({ owner_ids: 1 });

export const MediaObject =
  mongoose.models.MediaObject ?? mongoose.model("MediaObject", mediaObjectSchema);
