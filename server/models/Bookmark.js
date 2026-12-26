import { randomUUID } from "node:crypto";
import mongoose from "mongoose";

const bookmarkSchema = new mongoose.Schema(
  {
    _id: { type: String, default: () => randomUUID() },
    user_id: { type: String, ref: "User", required: true, index: true },
    piece_id: { type: String, ref: "Piece", required: true, index: true },
  },
  {
    collection: "bookmarks",
    timestamps: { createdAt: "created_at", updatedAt: false },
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

bookmarkSchema.index({ user_id: 1, piece_id: 1 }, { unique: true });

export const Bookmark =
  mongoose.models.Bookmark ?? mongoose.model("Bookmark", bookmarkSchema);
