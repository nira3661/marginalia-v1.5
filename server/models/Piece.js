import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import { cleanupUnreferencedMedia } from "../utils/storageQuota.js";
import {
  PIECE_COLLECTIONS,
  PIECE_THEMES,
  PIECE_VISIBILITIES,
  normalizeTags,
  normalizeTheme,
} from "./constants.js";
import { Bookmark } from "./Bookmark.js";
import { PieceMarginalia } from "./PieceMarginalia.js";
import { PieceNote } from "./PieceNote.js";

const pieceSchema = new mongoose.Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    author_id: { type: String, ref: "User", required: true },
    collection: {
      type: String,
      enum: PIECE_COLLECTIONS,
      default: "own",
      required: true,
    },
    title: { type: String, default: "", maxlength: 300 },
    original_author: {
      type: String,
      default: null,
      trim: true,
      maxlength: 300,
      required: [
        function () {
          return this.collection === "loved";
        },
        "original_author is required for 'loved' collection pieces",
      ],
      validate: {
        validator(value) {
          if (this.collection !== "loved") return true;
          return typeof value === "string" && value.trim().length > 0;
        },
        message: "original_author must be a non-empty string for 'loved' collection pieces",
      },
    },
    tags: {
      type: [String],
      default: [],
      set: normalizeTags,
    },
    source: { type: String, default: null },
    body: { type: String, default: "", maxlength: 60000 },
    music_url: { type: String, default: null },
    music_storage_path: { type: String, default: null },
    music_title: { type: String, default: null },
    recitation_url: { type: String, default: null },
    recitation_storage_path: { type: String, default: null },
    cover_image_url: { type: String, default: null },
    cover_image_storage_path: { type: String, default: null },
    origin_notes: { type: String, default: "" },
    origin_date: {
      type: String,
      default: null,
      match: [/^\d{4}-\d{2}-\d{2}$/, "origin_date must be formatted as YYYY-MM-DD"],
    },
    origin_location: { type: String, default: null },
    analysis: { type: String, default: "" },
    theme: {
      type: String,
      enum: PIECE_THEMES,
      default: "",
      set: normalizeTheme,
    },
    visibility: {
      type: String,
      enum: PIECE_VISIBILITIES,
      default: "public",
      required: true,
    },
    position: {
      type: Number,
      default: () => Date.now() / 1000,
      required: true,
    },
  },
  {
    collection: "pieces",
    suppressReservedKeysWarning: true, // Piece schema intentionally has a `collection` field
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

// Mirrors SQL indexes
pieceSchema.index({ collection: 1, position: 1 });
pieceSchema.index({ author_id: 1 });

// Compound indexes for public community discovery filtering and ordering
pieceSchema.index({ visibility: 1, collection: 1, created_at: -1 });
pieceSchema.index({ visibility: 1, collection: 1, tags: 1 });
pieceSchema.index({ visibility: 1, collection: 1, original_author: 1 });

// Sparse indexes for storage-object access lookups
pieceSchema.index({ music_storage_path: 1 }, { sparse: true });
pieceSchema.index({ recitation_storage_path: 1 }, { sparse: true });
pieceSchema.index({ cover_image_storage_path: 1 }, { sparse: true });

pieceSchema.pre("save", function normalizePieceFields(next) {
  this.tags = normalizeTags(this.tags);
  next();
});

// Mirrors SQL ON DELETE CASCADE + cleans up unreferenced uploaded media files (local or S3).
async function cascadeDeletePiece(doc) {
  if (!doc?._id) return;

  await Promise.all([
    Bookmark.deleteMany({ piece_id: doc._id }),
    PieceNote.deleteMany({ piece_id: doc._id }),
    PieceMarginalia.deleteMany({ piece_id: doc._id }),
    cleanupUnreferencedMedia("music", doc.music_storage_path, { PieceModel: Piece }),
    cleanupUnreferencedMedia("recitations", doc.recitation_storage_path, { PieceModel: Piece }),
    cleanupUnreferencedMedia("cover-art", doc.cover_image_storage_path, { PieceModel: Piece }),
  ]);
}

pieceSchema.post("findOneAndDelete", cascadeDeletePiece);
pieceSchema.post("deleteOne", { document: true, query: false }, cascadeDeletePiece);

/**
 * Helper to delete a piece with full cascade cleanup (DB children + local files).
 * Works cleanly even when callers only have the piece ID.
 */
pieceSchema.statics.deleteWithCascade = async function deleteWithCascade(pieceId) {
  const deleted = await this.findOneAndDelete({ _id: pieceId });
  return deleted;
};

export const Piece = mongoose.models.Piece ?? mongoose.model("Piece", pieceSchema);
