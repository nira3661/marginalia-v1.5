import { randomUUID } from "node:crypto";
import { param } from "express-validator";
import { Bookmark, Piece } from "../models/index.js";
import { requireReadablePiece } from "../utils/pieceAccess.js";

export const bookmarkPieceIdValidation = [
  param("pieceId").isUUID().withMessage("pieceId must be a valid UUID"),
];

/**
 * GET /api/bookmarks
 * Lists bookmarked pieces for the authenticated user, newest bookmark first.
 */
export async function listBookmarks(req, res, next) {
  try {
    const bookmarks = await Bookmark.find({ user_id: req.user.id })
      .sort({ created_at: -1 })
      .lean();

    const pieceIds = bookmarks.map((b) => b.piece_id);
    if (pieceIds.length === 0) {
      return res.json({ status: "success", ids: [], pieces: [] });
    }

    const pieceDocs = await Piece.find({
      _id: { $in: pieceIds },
      $or: [
        { visibility: { $in: ["public", "unlisted"] } },
        { author_id: req.user.id },
      ],
    });

    const byId = new Map(pieceDocs.map((p) => [p._id, p.toJSON()]));
    const pieces = pieceIds.map((id) => byId.get(id)).filter(Boolean);

    return res.json({
      status: "success",
      ids: pieces.map((p) => p.id),
      pieces,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/bookmarks/:pieceId
 * Checks whether the current user has bookmarked a piece.
 */
export async function getBookmarkStatus(req, res, next) {
  try {
    const { pieceId } = req.params;
    const exists = Boolean(
      await Bookmark.exists({ user_id: req.user.id, piece_id: pieceId }),
    );
    return res.json({ status: "success", bookmarked: exists });
  } catch (err) {
    return next(err);
  }
}

/**
 * PUT /api/bookmarks/:pieceId
 * Adds a piece to the authenticated user's reading list (idempotent).
 */
export async function addBookmark(req, res, next) {
  try {
    const { pieceId } = req.params;
    await requireReadablePiece(pieceId, req.user.id);

    await Bookmark.findOneAndUpdate(
      { user_id: req.user.id, piece_id: pieceId },
      {
        $setOnInsert: {
          _id: randomUUID(),
          user_id: req.user.id,
          piece_id: pieceId,
          created_at: new Date(),
        },
      },
      { upsert: true, new: true },
    );

    return res.status(200).json({ status: "success", bookmarked: true });
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/bookmarks/:pieceId
 * Removes a piece from the authenticated user's reading list.
 */
export async function removeBookmark(req, res, next) {
  try {
    const { pieceId } = req.params;
    await Bookmark.findOneAndDelete({ user_id: req.user.id, piece_id: pieceId });
    return res.status(200).json({ status: "success", bookmarked: false });
  } catch (err) {
    return next(err);
  }
}
