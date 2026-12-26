import { body, param, query } from "express-validator";
import {
  MediaObject,
  PIECE_COLLECTIONS,
  PIECE_THEMES,
  PIECE_VISIBILITIES,
  Piece,
  User,
  normalizeTags,
  normalizeTheme,
} from "../models/index.js";
import { AppError } from "../utils/AppError.js";
import { logger } from "../utils/logger.js";
import { cleanupUnreferencedMedia } from "../utils/storageQuota.js";
import {
  canReadPiece,
  isOwnedStoragePath,
  isValidHttpUrl,
} from "../utils/pieceAccess.js";

const ALLOWED_THEMES_WITH_LEGACY = [...PIECE_THEMES, "classic"];

const UPDATABLE_PIECE_FIELDS = [
  "collection",
  "title",
  "original_author",
  "source",
  "body",
  "tags",
  "music_url",
  "music_storage_path",
  "music_title",
  "recitation_url",
  "recitation_storage_path",
  "cover_image_url",
  "cover_image_storage_path",
  "origin_notes",
  "origin_date",
  "origin_location",
  "analysis",
  "theme",
  "visibility",
  "position",
];

const MEDIA_PATH_FIELDS = [
  { field: "music_storage_path", bucket: "music" },
  { field: "recitation_storage_path", bucket: "recitations" },
  { field: "cover_image_storage_path", bucket: "cover-art" },
];

const optionalHttpUrl = (field) =>
  body(field)
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null || val === "") return true;
      if (!isValidHttpUrl(val)) {
        throw new Error(`${field} must be a valid http:// or https:// URL`);
      }
      return true;
    });

const optionalStoragePath = (field) =>
  body(field)
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null || val === "") return true;
      if (typeof val !== "string" || val.includes("..") || val.includes("\\")) {
        throw new Error(`${field} is invalid`);
      }
      const parts = val.split("/");
      if (parts.length !== 2 || !parts[0] || !parts[1]) {
        throw new Error(`${field} must follow <userId>/<filename>`);
      }
      return true;
    });

export const pieceIdValidation = [
  param("pieceId").isUUID().withMessage("pieceId must be a valid UUID"),
];

export const sequenceValidation = [
  query("collection")
    .isIn(PIECE_COLLECTIONS)
    .withMessage("collection must be 'own' or 'loved'"),
];

export const discoverValidation = [
  query("collection")
    .optional()
    .isIn(PIECE_COLLECTIONS)
    .withMessage("collection must be 'own' or 'loved'"),
  query("writer")
    .optional()
    .isUUID()
    .withMessage("writer must be a valid user ID"),
  query("originalAuthor")
    .optional()
    .isString()
    .withMessage("originalAuthor must be a string")
    .trim()
    .isLength({ max: 300 })
    .withMessage("Keep originalAuthor under 300 characters"),
  query("tags")
    .optional()
    .custom((val) => typeof val === "string" || Array.isArray(val))
    .withMessage("tags must be a comma-separated string"),
  query("order")
    .optional()
    .isIn(["in_order", "random"])
    .withMessage("order must be 'in_order' or 'random'"),
  query("limit")
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage("limit must be an integer between 1 and 100")
    .toInt(),
  query("page")
    .optional()
    .isInt({ min: 1 })
    .withMessage("page must be a positive integer")
    .toInt(),
  query("q")
    .optional()
    .isString()
    .withMessage("q must be a string")
    .trim()
    .isLength({ max: 200 })
    .withMessage("Keep search query under 200 characters"),
];

export const filtersValidation = [
  query("collection")
    .isIn(PIECE_COLLECTIONS)
    .withMessage("collection must be 'own' or 'loved'"),
];

export const mineValidation = [
  query("collection")
    .optional()
    .isIn(PIECE_COLLECTIONS)
    .withMessage("collection must be 'own' or 'loved'"),
];

const requiredCreateTagsValidation = [
  body("tags")
    .optional()
    .isArray()
    .withMessage("tags must be an array of strings"),
  body("tags.*")
    .if(body("tags").isArray())
    .isString()
    .withMessage("Each tag must be a string")
    .trim()
    .toLowerCase(),
];

const requiredUpdateTagsValidation = [
  body("tags")
    .optional()
    .isArray()
    .withMessage("tags must be an array of strings"),
  body("tags.*")
    .if(body("tags").isArray())
    .isString()
    .withMessage("Each tag must be a string")
    .trim()
    .toLowerCase(),
];

const originalAuthorBaseValidation = body("original_author")
  .optional({ nullable: true })
  .isString()
  .withMessage("original_author must be a string")
  .isLength({ max: 300 })
  .withMessage("Keep original_author under 300 characters");

const lovedOriginalAuthorValidation = body("original_author")
  .if((_val, { req }) => req.body.collection === "loved")
  .custom((val, { req }) => {
    // On PATCH, omitted original_author is checked against the existing document in the controller.
    if (req.method === "PATCH" && val === undefined) return true;
    if (typeof val !== "string" || val.trim().length === 0) {
      throw new Error("original_author is required and cannot be empty for 'loved' collection pieces");
    }
    return true;
  });

export const createPieceValidation = [
  body("collection")
    .optional()
    .isIn(PIECE_COLLECTIONS)
    .withMessage("collection must be 'own' or 'loved'"),
  body("title")
    .optional()
    .isString()
    .withMessage("title must be a string")
    .isLength({ max: 300 })
    .withMessage("Keep the title under 300 characters"),
  originalAuthorBaseValidation,
  lovedOriginalAuthorValidation,
  body("source")
    .optional({ nullable: true })
    .isString()
    .withMessage("source must be a string"),
  body("body")
    .isString()
    .withMessage("body must be a string")
    .custom((val) => val.trim().length > 0)
    .withMessage("The writing itself can't be empty")
    .isLength({ max: 60000 })
    .withMessage("Body must be at most 60,000 characters"),
  ...requiredCreateTagsValidation,
  optionalHttpUrl("music_url"),
  optionalStoragePath("music_storage_path"),
  body("music_title")
    .optional({ nullable: true })
    .isString()
    .withMessage("music_title must be a string"),
  optionalHttpUrl("recitation_url"),
  optionalStoragePath("recitation_storage_path"),
  optionalHttpUrl("cover_image_url"),
  optionalStoragePath("cover_image_storage_path"),
  body("origin_notes")
    .optional()
    .isString()
    .withMessage("origin_notes must be a string"),
  body("origin_date")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null || val === "") return true;
      if (typeof val !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        throw new Error("origin_date must be formatted as YYYY-MM-DD");
      }
      return true;
    }),
  body("origin_location")
    .optional({ nullable: true })
    .isString()
    .withMessage("origin_location must be a string"),
  body("analysis")
    .optional()
    .isString()
    .withMessage("analysis must be a string"),
  body("theme")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null) return true;
      if (!ALLOWED_THEMES_WITH_LEGACY.includes(val)) {
        throw new Error("Invalid theme value");
      }
      return true;
    }),
  body("visibility")
    .optional()
    .isIn(PIECE_VISIBILITIES)
    .withMessage("visibility must be 'public', 'unlisted', or 'private'"),
  body("position")
    .optional()
    .isFloat()
    .withMessage("position must be a valid number")
    .toFloat(),
];

export const updatePieceValidation = [
  ...pieceIdValidation,
  body("collection")
    .optional()
    .isIn(PIECE_COLLECTIONS)
    .withMessage("collection must be 'own' or 'loved'"),
  body("title")
    .optional()
    .isString()
    .withMessage("title must be a string")
    .isLength({ max: 300 })
    .withMessage("Keep the title under 300 characters"),
  originalAuthorBaseValidation,
  lovedOriginalAuthorValidation,
  body("source")
    .optional({ nullable: true })
    .isString()
    .withMessage("source must be a string"),
  body("body")
    .optional()
    .isString()
    .withMessage("body must be a string")
    .custom((val) => val.trim().length > 0)
    .withMessage("The writing itself can't be empty")
    .isLength({ max: 60000 })
    .withMessage("Body must be at most 60,000 characters"),
  ...requiredUpdateTagsValidation,
  optionalHttpUrl("music_url"),
  optionalStoragePath("music_storage_path"),
  body("music_title")
    .optional({ nullable: true })
    .isString()
    .withMessage("music_title must be a string"),
  optionalHttpUrl("recitation_url"),
  optionalStoragePath("recitation_storage_path"),
  optionalHttpUrl("cover_image_url"),
  optionalStoragePath("cover_image_storage_path"),
  body("origin_notes")
    .optional()
    .isString()
    .withMessage("origin_notes must be a string"),
  body("origin_date")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null || val === "") return true;
      if (typeof val !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        throw new Error("origin_date must be formatted as YYYY-MM-DD");
      }
      return true;
    }),
  body("origin_location")
    .optional({ nullable: true })
    .isString()
    .withMessage("origin_location must be a string"),
  body("analysis")
    .optional()
    .isString()
    .withMessage("analysis must be a string"),
  body("theme")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null) return true;
      if (!ALLOWED_THEMES_WITH_LEGACY.includes(val)) {
        throw new Error("Invalid theme value");
      }
      return true;
    }),
  body("visibility")
    .optional()
    .isIn(PIECE_VISIBILITIES)
    .withMessage("visibility must be 'public', 'unlisted', or 'private'"),
  body("position")
    .optional()
    .isFloat()
    .withMessage("position must be a valid number")
    .toFloat(),
];

export const updateAnalysisValidation = [
  ...pieceIdValidation,
  body("analysis")
    .isString()
    .withMessage("analysis must be a string"),
];

export const updateOriginValidation = [
  ...pieceIdValidation,
  body("origin_notes")
    .optional()
    .isString()
    .withMessage("origin_notes must be a string"),
  body("origin_date")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null || val === "") return true;
      if (typeof val !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        throw new Error("origin_date must be formatted as YYYY-MM-DD");
      }
      return true;
    }),
  body("origin_location")
    .optional({ nullable: true })
    .isString()
    .withMessage("origin_location must be a string"),
  optionalHttpUrl("cover_image_url"),
  optionalStoragePath("cover_image_storage_path"),
];

export const reorderPiecesValidation = [
  body("first_id").optional().isUUID().withMessage("first_id must be a valid UUID"),
  body("second_id").optional().isUUID().withMessage("second_id must be a valid UUID"),
  body("items").optional().isArray({ min: 1 }).withMessage("items must be a non-empty array"),
  body("items.*.id").optional().isUUID().withMessage("Each item id must be a valid UUID"),
  body("items.*.position")
    .optional()
    .isFloat()
    .withMessage("Each item position must be a valid number")
    .toFloat(),
];

function sanitizeNullableString(value) {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed || null;
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function parseTagQuery(raw) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const parts = list.flatMap((entry) => (typeof entry === "string" ? entry.split(",") : []));
  return normalizeTags(parts);
}

function dedupeAndSortStrings(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    if (typeof value !== "string") continue;
    const trimmed = value.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(trimmed);
  }
  return result.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

function getPublicAuthorDisplayName(user) {
  if (!user) return "Anonymous writer";
  const explicit =
    (typeof user.display_name === "string" && user.display_name.trim()) ||
    (typeof user.displayName === "string" && user.displayName.trim()) ||
    (typeof user.username === "string" && user.username.trim()) ||
    (typeof user.name === "string" && user.name.trim());
  if (explicit) return explicit;
  // User schema currently has no username/display_name field; use only the local-part so email is never exposed.
  if (typeof user.email === "string" && user.email.includes("@")) {
    const localPart = user.email.split("@")[0]?.trim();
    if (localPart) return localPart;
  }
  return `writer-${String(user._id ?? user.id ?? "").slice(0, 8)}`;
}

async function loadPublicAuthorsMap(authorIds) {
  const uniqueIds = [...new Set(authorIds.filter(Boolean))];
  if (uniqueIds.length === 0) return new Map();

  const users = await User.find({ _id: { $in: uniqueIds } })
    .select("_id email display_name displayName username name")
    .lean();

  const map = new Map();
  for (const user of users) {
    map.set(user._id, {
      id: user._id,
      displayName: getPublicAuthorDisplayName(user),
    });
  }
  return map;
}

function serializePublicPiece(doc, authorMap) {
  const plain = typeof doc.toJSON === "function" ? doc.toJSON() : { ...doc };
  if (!plain.id && plain._id) {
    plain.id = plain._id;
  }
  delete plain._id;
  delete plain.__v;
  plain.author = authorMap.get(plain.author_id) ?? {
    id: plain.author_id,
    displayName: "Anonymous writer",
  };
  return plain;
}

async function buildPiecePayload(bodyData, userId, existing = null) {
  const payload = {};

  for (const field of UPDATABLE_PIECE_FIELDS) {
    if (!(field in bodyData)) continue;
    const raw = bodyData[field];

    if (field === "title") {
      payload.title = String(raw ?? "").trim();
    } else if (field === "body") {
      payload.body = String(raw ?? "");
    } else if (field === "analysis" || field === "origin_notes") {
      payload[field] = String(raw ?? "");
    } else if (field === "theme") {
      payload.theme = normalizeTheme(raw);
    } else if (field === "tags") {
      payload.tags = normalizeTags(raw);
    } else if (
      field === "original_author" ||
      field === "source" ||
      field === "music_url" ||
      field === "music_title" ||
      field === "recitation_url" ||
      field === "cover_image_url" ||
      field === "origin_date" ||
      field === "origin_location"
    ) {
      payload[field] = sanitizeNullableString(raw);
    } else if (
      field === "music_storage_path" ||
      field === "recitation_storage_path" ||
      field === "cover_image_storage_path"
    ) {
      const normalized = sanitizeNullableString(raw);
      if (normalized && !isOwnedStoragePath(normalized, userId)) {
        const bucket = MEDIA_PATH_FIELDS.find((item) => item.field === field)?.bucket;
        const isShared = bucket
          ? Boolean(await MediaObject.exists({ bucket, storage_path: normalized, owner_ids: userId }))
          : false;
        if (!isShared) {
          throw new AppError(`Forbidden: ${field} does not belong to you`, 403);
        }
      }
      payload[field] = normalized;
    } else {
      payload[field] = raw;
    }
  }

  const effectiveCollection = payload.collection ?? existing?.collection ?? "own";
  const rawEffectiveAuthor =
    "original_author" in payload ? payload.original_author : existing?.original_author ?? null;
  const effectiveAuthor = sanitizeNullableString(rawEffectiveAuthor);

  if (effectiveCollection === "loved" && !effectiveAuthor) {
    throw new AppError("original_author is required for 'loved' collection pieces", 400);
  }

  const effectiveVisibility = payload.visibility ?? existing?.visibility ?? "public";
  const effectiveTags = "tags" in payload ? payload.tags : normalizeTags(existing?.tags ?? []);
  if (effectiveVisibility === "public" && effectiveTags.length === 0) {
    throw new AppError("Add at least one tag before publishing a public piece", 400);
  }

  return payload;
}

async function cleanupReplacedMedia(previousDoc, updates) {
  const removals = [];
  for (const { field, bucket } of MEDIA_PATH_FIELDS) {
    if (!(field in updates)) continue;
    const oldPath = previousDoc[field];
    const newPath = updates[field];
    if (oldPath && oldPath !== newPath) {
      removals.push(cleanupUnreferencedMedia(bucket, oldPath, { PieceModel: Piece }));
    }
  }
  if (removals.length > 0) {
    await Promise.all(removals);
  }
}

/**
 * GET /api/pieces/sequence?collection=own|loved
 * Mirrors src/lib/pieces.ts fetchSequence: returns ordered IDs visible in the archive sequence
 * (public pieces + authenticated author's own pieces; excludes other authors' unlisted pieces).
 */
export async function getSequence(req, res, next) {
  try {
    const { collection } = req.query;
    const userId = req.user?.id ?? null;

    const filter = userId
      ? { collection, $or: [{ visibility: "public" }, { author_id: userId }] }
      : { collection, visibility: "public" };

    const docs = await Piece.find(filter)
      .sort({ position: 1 })
      .select("_id")
      .lean();

    return res.status(200).json({
      status: "success",
      collection,
      ids: docs.map((d) => d._id),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/pieces/discover
 * Public community discovery endpoint. Always enforces visibility: 'public'.
 */
export async function discoverPieces(req, res, next) {
  try {
    const collection = req.query.collection || "own";
    const order = req.query.order || "in_order";
    const limit = req.query.limit ? Number(req.query.limit) : null;
    const page = req.query.page ? Number(req.query.page) : 1;
    const searchText = typeof req.query.q === "string" ? req.query.q.trim() : "";

    // Always force public visibility so private/unlisted pieces can never leak.
    const filter = {
      visibility: "public",
      collection,
    };

    if (req.query.writer) {
      filter.author_id = req.query.writer;
    }

    if (collection === "loved" && req.query.originalAuthor) {
      const escaped = escapeRegExp(String(req.query.originalAuthor).trim());
      if (escaped) {
        filter.original_author = { $regex: new RegExp(`^${escaped}$`, "i") };
      }
    }

    const parsedTags = parseTagQuery(req.query.tags);
    if (parsedTags.length > 0) {
      filter.tags = { $in: parsedTags };
    }

    if (searchText) {
      const pattern = new RegExp(escapeRegExp(searchText), "i");
      filter.$or = [
        { title: pattern },
        { body: pattern },
        { original_author: pattern },
        { source: pattern },
        { tags: pattern },
      ];
    }

    const total = await Piece.countDocuments(filter);

    let docs;
    let hasMore = false;
    if (order === "random") {
      const sampleSize = limit ?? 50;
      docs = await Piece.aggregate([
        { $match: filter },
        { $sample: { size: sampleSize } },
      ]);
      hasMore = false;
    } else {
      let queryBuilder = Piece.find(filter).sort({ created_at: -1, position: 1 });
      if (limit) {
        const skip = (page - 1) * limit;
        queryBuilder = queryBuilder.skip(skip).limit(limit);
        hasMore = skip + limit < total;
      }
      docs = await queryBuilder;
    }

    const authorMap = await loadPublicAuthorsMap(docs.map((d) => d.author_id));
    const pieces = docs.map((d) => serializePublicPiece(d, authorMap));

    return res.status(200).json({
      status: "success",
      collection,
      order,
      count: pieces.length,
      total,
      page,
      hasMore,
      pieces,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/pieces/filters?collection=own|loved
 * Public endpoint returning distinct filter facets for public pieces in a collection.
 */
export async function getPieceFilters(req, res, next) {
  try {
    const { collection } = req.query;
    const filter = { visibility: "public", collection };

    const [tagFacetRows, authorIds, rawOriginalAuthors] = await Promise.all([
      Piece.aggregate([
        { $match: filter },
        { $unwind: "$tags" },
        {
          $project: {
            tag: { $toLower: { $trim: { input: "$tags" } } },
          },
        },
        { $match: { tag: { $ne: "" } } },
        { $group: { _id: "$tag", count: { $sum: 1 } } },
        { $sort: { count: -1, _id: 1 } },
      ]),
      Piece.distinct("author_id", filter),
      collection === "loved" ? Piece.distinct("original_author", filter) : Promise.resolve([]),
    ]);

    const tagCounts = tagFacetRows.map((row) => ({
      tag: row._id,
      count: row.count,
    }));
    const tags = tagCounts.map((entry) => entry.tag);

    const authorMap = await loadPublicAuthorsMap(authorIds);
    const writers = authorIds
      .map((id) => authorMap.get(id))
      .filter(Boolean)
      .sort((a, b) => a.displayName.localeCompare(b.displayName, undefined, { sensitivity: "base" }));

    const originalAuthors = collection === "loved" ? dedupeAndSortStrings(rawOriginalAuthors) : [];

    return res.status(200).json({
      status: "success",
      collection,
      tags,
      tagCounts,
      writers,
      originalAuthors,
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/pieces/mine
 * Mirrors studio dashboard query: lists all pieces owned by the signed-in author.
 */
export async function getMyPieces(req, res, next) {
  try {
    const filter = { author_id: req.user.id };
    if (req.query.collection) {
      filter.collection = req.query.collection;
    }

    const docs = await Piece.find(filter).sort({ position: 1 });
    return res.status(200).json({
      status: "success",
      pieces: docs.map((d) => d.toJSON()),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/pieces/:pieceId
 * Mirrors getPublicPiece (public/unlisted) + author access for private pieces.
 */
export async function getPieceById(req, res, next) {
  try {
    const { pieceId } = req.params;
    const userId = req.user?.id ?? null;

    const piece = await Piece.findById(pieceId);
    if (!piece || !canReadPiece(piece, userId)) {
      return next(new AppError("Piece not found", 404));
    }

    return res.status(200).json({
      status: "success",
      piece: piece.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * POST /api/pieces
 * Writer-only: creates a new piece owned by req.user.id.
 */
export async function createPiece(req, res, next) {
  try {
    const payload = await buildPiecePayload(req.body, req.user.id, null);
    const piece = await Piece.create({
      ...payload,
      author_id: req.user.id,
    });

    logger.info("Piece created", { pieceId: piece._id, authorId: req.user.id });

    return res.status(201).json({
      status: "success",
      piece: piece.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/pieces/:pieceId
 * Author-only: updates a piece and cleans up any replaced local uploaded media files.
 */
export async function updatePiece(req, res, next) {
  try {
    const { pieceId } = req.params;
    const existing = await Piece.findById(pieceId);
    if (!existing) {
      return next(new AppError("Piece not found", 404));
    }
    if (existing.author_id !== req.user.id) {
      return next(new AppError("Forbidden: you can only edit your own pieces", 403));
    }

    const previousSnapshot = {
      music_storage_path: existing.music_storage_path,
      recitation_storage_path: existing.recitation_storage_path,
      cover_image_storage_path: existing.cover_image_storage_path,
    };

    const updates = await buildPiecePayload(req.body, req.user.id, existing);
    Object.assign(existing, updates);
    await existing.save();

    await cleanupReplacedMedia(previousSnapshot, updates);

    return res.status(200).json({
      status: "success",
      piece: existing.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/pieces/:pieceId/analysis
 * Author-only bottom drawer endpoint to save public analysis/commentary.
 */
export async function updatePieceAnalysis(req, res, next) {
  try {
    const { pieceId } = req.params;
    const piece = await Piece.findById(pieceId);
    if (!piece) {
      return next(new AppError("Piece not found", 404));
    }
    if (piece.author_id !== req.user.id) {
      return next(new AppError("Forbidden: you can only edit your own pieces", 403));
    }

    piece.analysis = String(req.body.analysis ?? "").trim();
    await piece.save();

    return res.status(200).json({
      status: "success",
      piece: piece.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/pieces/:pieceId/origin
 * Author-only Origin ("Palimpsest") drawer endpoint.
 */
export async function updatePieceOrigin(req, res, next) {
  try {
    const { pieceId } = req.params;
    const piece = await Piece.findById(pieceId);
    if (!piece) {
      return next(new AppError("Piece not found", 404));
    }
    if (piece.author_id !== req.user.id) {
      return next(new AppError("Forbidden: you can only edit your own pieces", 403));
    }

    const previousSnapshot = {
      cover_image_storage_path: piece.cover_image_storage_path,
    };

    const allowedOriginFields = {};
    for (const key of [
      "origin_notes",
      "origin_date",
      "origin_location",
      "cover_image_url",
      "cover_image_storage_path",
    ]) {
      if (key in req.body) {
        allowedOriginFields[key] = req.body[key];
      }
    }

    const updates = await buildPiecePayload(allowedOriginFields, req.user.id, piece);
    Object.assign(piece, updates);
    await piece.save();

    await cleanupReplacedMedia(previousSnapshot, updates);

    return res.status(200).json({
      status: "success",
      piece: piece.toJSON(),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/pieces/reorder
 * Writer/author-only: swaps two pieces' positions OR sets explicit positions via bulkWrite.
 */
export async function reorderPieces(req, res, next) {
  try {
    const { first_id, second_id, items } = req.body;

    if (Array.isArray(items) && items.length > 0) {
      const ids = items.map((item) => item.id);
      const ownedDocs = await Piece.find({ _id: { $in: ids }, author_id: req.user.id })
        .select("_id")
        .lean();

      if (ownedDocs.length !== new Set(ids).size) {
        return next(new AppError("One or more pieces were not found or aren't yours", 404));
      }

      await Piece.bulkWrite(
        items.map((item) => ({
          updateOne: {
            filter: { _id: item.id, author_id: req.user.id },
            update: { $set: { position: Number(item.position), updated_at: new Date() } },
          },
        })),
      );

      const updated = await Piece.find({ _id: { $in: ids }, author_id: req.user.id }).sort({
        position: 1,
      });

      return res.status(200).json({
        status: "success",
        pieces: updated.map((d) => d.toJSON()),
      });
    }

    if (first_id && second_id) {
      const [first, second] = await Promise.all([
        Piece.findOne({ _id: first_id, author_id: req.user.id }),
        Piece.findOne({ _id: second_id, author_id: req.user.id }),
      ]);

      if (!first || !second) {
        return next(new AppError("Both pieces must exist and belong to you", 404));
      }

      const firstPos = first.position;
      const secondPos = second.position;

      await Piece.bulkWrite([
        {
          updateOne: {
            filter: { _id: first._id, author_id: req.user.id },
            update: { $set: { position: secondPos, updated_at: new Date() } },
          },
        },
        {
          updateOne: {
            filter: { _id: second._id, author_id: req.user.id },
            update: { $set: { position: firstPos, updated_at: new Date() } },
          },
        },
      ]);

      const updated = await Piece.find({
        _id: { $in: [first._id, second._id] },
        author_id: req.user.id,
      }).sort({ position: 1 });

      return res.status(200).json({
        status: "success",
        pieces: updated.map((d) => d.toJSON()),
      });
    }

    return next(
      new AppError("Provide either { first_id, second_id } or { items: [{ id, position }] }", 400),
    );
  } catch (err) {
    return next(err);
  }
}

/**
 * DELETE /api/pieces/:pieceId
 * Author-only: deletes piece and cascades deletion of piece_notes, piece_marginalia,
 * and all local uploaded media files (music, recitations, cover-art).
 */
export async function deletePiece(req, res, next) {
  try {
    const { pieceId } = req.params;
    const existing = await Piece.findById(pieceId);
    if (!existing) {
      return next(new AppError("Piece not found", 404));
    }
    if (existing.author_id !== req.user.id) {
      return next(new AppError("Forbidden: you can only delete your own pieces", 403));
    }

    // Triggers Piece post("findOneAndDelete") cascade hook:
    // removes PieceNote, PieceMarginalia, music/recitation/cover-art files.
    await Piece.deleteWithCascade(existing._id);

    logger.info("Piece deleted with cascade", {
      pieceId: existing._id,
      authorId: req.user.id,
    });

    return res.status(200).json({
      status: "success",
      deleted_id: existing._id,
    });
  } catch (err) {
    return next(err);
  }
}
