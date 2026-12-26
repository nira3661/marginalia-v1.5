import { body, param, query } from "express-validator";
import {
  PIECE_COLLECTIONS,
  Piece,
  User,
  normalizeTags,
} from "../models/index.js";
import { AppError } from "../utils/AppError.js";
import { removeUploadedFile } from "../utils/files.js";
import { logger } from "../utils/logger.js";
import { isOwnedStoragePath, isValidHttpUrl } from "../utils/pieceAccess.js";
import { serializeUser } from "./authController.js";

const USERNAME_REGEX = /^[a-z0-9_-]{3,30}$/;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AVATAR_URL_PREFIX = "/uploads/avatars/";
const RESERVED_USERNAMES = new Set([
  "me",
  "api",
  "auth",
  "admin",
  "forgot-password",
  "read",
  "reset-password",
  "settings",
  "studio",
  "uploads",
  "verify-email",
]);
const MAX_PROFILE_LINKS = 10;

function isValidRelativeStoragePath(value) {
  if (typeof value !== "string" || value.includes("..") || value.includes("\\")) {
    return false;
  }
  const parts = value.split("/");
  return parts.length === 2 && Boolean(parts[0]) && Boolean(parts[1]);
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

async function findPublicUserByIdentifier(identifier) {
  const trimmed = String(identifier || "").trim();
  if (!trimmed) return null;
  const filter = UUID_REGEX.test(trimmed)
    ? { _id: trimmed }
    : { username: trimmed.toLowerCase() };

  return User.findOne(filter)
    .select("_id username displayName bio avatarUrl links created_at")
    .lean();
}

function serializePublicUser(user) {
  return {
    id: user._id,
    username: user.username ?? null,
    displayName: user.displayName ?? "",
    bio: user.bio ?? "",
    avatarUrl: user.avatarUrl ?? "",
    links: Array.isArray(user.links) ? user.links : [],
    createdAt: user.created_at ?? null,
  };
}

function serializePublicProfile(user, publicPieceCount = 0) {
  return {
    ...serializePublicUser(user),
    created_at: user.created_at,
    public_piece_count: publicPieceCount,
  };
}

function serializePublicWriterPiece(doc, author) {
  const plain = typeof doc.toJSON === "function" ? doc.toJSON() : { ...doc };
  if (!plain.id && plain._id) {
    plain.id = plain._id;
  }
  delete plain._id;
  delete plain.__v;
  plain.author = {
    id: author._id,
    username: author.username ?? null,
    displayName: author.displayName ?? "",
    avatarUrl: author.avatarUrl ?? "",
  };
  return plain;
}

export const updateProfileValidation = [
  body("displayName")
    .optional({ nullable: true })
    .isString()
    .withMessage("displayName must be a string")
    .trim()
    .isLength({ max: 80 })
    .withMessage("displayName must be at most 80 characters"),
  body("name")
    .optional({ nullable: true })
    .isString()
    .withMessage("name must be a string")
    .trim()
    .isLength({ max: 80 })
    .withMessage("name must be at most 80 characters"),
  body("username")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null || val === "") return true;
      if (typeof val !== "string") {
        throw new Error("username must be a string");
      }
      const normalized = val.trim().toLowerCase();
      if (!normalized) return true;
      if (!USERNAME_REGEX.test(normalized)) {
        throw new Error(
          "Username must be 3-30 characters and contain only letters, numbers, hyphens, or underscores",
        );
      }
      if (RESERVED_USERNAMES.has(normalized)) {
        throw new Error("That username is reserved");
      }
      return true;
    }),
  body("bio")
    .optional({ nullable: true })
    .isString()
    .withMessage("bio must be a string")
    .isLength({ max: 1000 })
    .withMessage("bio must be at most 1000 characters"),
  body("avatarStoragePath")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null || val === "") return true;
      if (typeof val !== "string" || !isValidRelativeStoragePath(val.trim())) {
        throw new Error("avatarStoragePath must follow <userId>/<filename>");
      }
      return true;
    }),
  body("avatarUrl")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null || val === "") return true;
      if (typeof val !== "string") {
        throw new Error("avatarUrl must be a string");
      }
      const trimmed = val.trim();
      if (!trimmed) return true;
      if (trimmed.startsWith(AVATAR_URL_PREFIX)) {
        const relativePath = trimmed.slice(AVATAR_URL_PREFIX.length);
        if (!isValidRelativeStoragePath(relativePath)) {
          throw new Error("avatarUrl path is invalid");
        }
        return true;
      }
      if (!isValidHttpUrl(trimmed)) {
        throw new Error("avatarUrl must be a valid http:// or https:// URL or local avatar path");
      }
      return true;
    }),
  body("links")
    .optional({ nullable: true })
    .custom((val) => {
      if (val === null) return true;
      if (!Array.isArray(val)) {
        throw new Error("links must be an array");
      }
      if (val.length > MAX_PROFILE_LINKS) {
        throw new Error(`You can add at most ${MAX_PROFILE_LINKS} links`);
      }
      for (const item of val) {
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          throw new Error("Each link must be an object with label and url");
        }
        if (typeof item.label !== "string" || !item.label.trim()) {
          throw new Error("Each link requires a non-empty label");
        }
        if (item.label.trim().length > 50) {
          throw new Error("Link label must be at most 50 characters");
        }
        if (typeof item.url !== "string" || !isValidHttpUrl(item.url)) {
          throw new Error("Each link url must be a valid http:// or https:// URL");
        }
        if (item.url.trim().length > 500) {
          throw new Error("Link url must be at most 500 characters");
        }
      }
      return true;
    }),
];

export const getPublicProfileValidation = [
  param("handle")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Profile handle is required")
    .isLength({ max: 64 })
    .withMessage("Profile handle is invalid"),
];

export const usernameParamValidation = [
  param("username")
    .isString()
    .trim()
    .notEmpty()
    .withMessage("Username is required")
    .isLength({ max: 64 })
    .withMessage("Username is invalid"),
];

export const getPublicUserPiecesValidation = [
  ...usernameParamValidation,
  query("collection")
    .optional()
    .isIn(PIECE_COLLECTIONS)
    .withMessage("collection must be 'own' or 'loved'"),
  query("sort")
    .optional()
    .isIn(["newest", "oldest"])
    .withMessage("sort must be 'newest' or 'oldest'"),
  query("tag")
    .optional()
    .custom((val) => typeof val === "string" || Array.isArray(val))
    .withMessage("tag must be a string or comma-separated list"),
  query("q")
    .optional()
    .isString()
    .withMessage("q must be a string")
    .trim()
    .isLength({ max: 200 })
    .withMessage("Search query must be at most 200 characters"),
];

/**
 * PATCH /api/profile/me
 * Authenticated: updates only the signed-in user's public profile fields.
 * Never permits updating email, password, roles, or isVerified.
 */
export async function updateMyProfile(req, res, next) {
  try {
    const user = await User.findById(req.user.id);
    if (!user) {
      return next(new AppError("User not found", 404));
    }

    const previousAvatarStoragePath = user.avatarStoragePath || "";

    if ("displayName" in req.body) {
      user.displayName =
        req.body.displayName == null ? "" : String(req.body.displayName).trim();
    } else if ("name" in req.body) {
      user.displayName = req.body.name == null ? "" : String(req.body.name).trim();
    }

    if ("username" in req.body) {
      const rawUsername = req.body.username;
      const normalized =
        rawUsername == null ? "" : String(rawUsername).trim().toLowerCase();

      if (!normalized) {
        // Unset rather than saving "" or null so the sparse unique index stays conflict-free.
        user.set("username", undefined);
      } else if (normalized !== user.username) {
        const existing = await User.exists({
          username: normalized,
          _id: { $ne: user._id },
        });
        if (existing) {
          return next(new AppError("That username is already taken", 409));
        }
        user.username = normalized;
      }
    }

    if ("bio" in req.body) {
      user.bio = req.body.bio == null ? "" : String(req.body.bio).trim();
    }

    if ("links" in req.body) {
      user.links =
        req.body.links == null
          ? []
          : req.body.links.map((item) => ({
              label: item.label.trim(),
              url: item.url.trim(),
            }));
    }

    const hasStoragePath = "avatarStoragePath" in req.body;
    const hasAvatarUrl = "avatarUrl" in req.body;

    if (hasStoragePath) {
      const rawPath =
        req.body.avatarStoragePath == null ? "" : String(req.body.avatarStoragePath).trim();
      const rawUrl =
        hasAvatarUrl && req.body.avatarUrl != null
          ? String(req.body.avatarUrl).trim()
          : "";

      if (hasAvatarUrl && rawUrl.startsWith(AVATAR_URL_PREFIX)) {
        const urlStoragePath = rawUrl.slice(AVATAR_URL_PREFIX.length);
        if (!isOwnedStoragePath(urlStoragePath, req.user.id)) {
          return next(new AppError("Forbidden: avatarUrl does not belong to you", 403));
        }
      }

      if (rawPath) {
        if (!isOwnedStoragePath(rawPath, req.user.id)) {
          return next(
            new AppError("Forbidden: avatarStoragePath does not belong to you", 403),
          );
        }
        user.avatarStoragePath = rawPath;
        user.avatarUrl = hasAvatarUrl ? rawUrl || `${AVATAR_URL_PREFIX}${rawPath}` : `${AVATAR_URL_PREFIX}${rawPath}`;
      } else {
        user.avatarStoragePath = "";
        user.avatarUrl = hasAvatarUrl ? rawUrl : "";
      }
    } else if (hasAvatarUrl) {
      const rawUrl =
        req.body.avatarUrl == null ? "" : String(req.body.avatarUrl).trim();
      user.avatarUrl = rawUrl;

      if (!rawUrl) {
        user.avatarStoragePath = "";
      } else if (rawUrl.startsWith(AVATAR_URL_PREFIX)) {
        const derivedPath = rawUrl.slice(AVATAR_URL_PREFIX.length);
        if (!isOwnedStoragePath(derivedPath, req.user.id)) {
          return next(new AppError("Forbidden: avatarUrl does not belong to you", 403));
        }
        user.avatarStoragePath = derivedPath;
      } else {
        user.avatarStoragePath = "";
      }
    }

    const shouldDeletePreviousAvatar = Boolean(
      previousAvatarStoragePath && previousAvatarStoragePath !== user.avatarStoragePath,
    );

    try {
      await user.save();
    } catch (err) {
      if (err?.code === 11000 && err?.keyPattern?.username) {
        return next(new AppError("That username is already taken", 409));
      }
      throw err;
    }

    if (shouldDeletePreviousAvatar) {
      await removeUploadedFile("avatars", previousAvatarStoragePath);
    }

    logger.info("User profile updated", { userId: user._id });

    return res.status(200).json({
      status: "success",
      user: serializeUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/profile/:handle
 * Public: looks up a writer profile by username or user UUID.
 * Returns only safe public fields (never email, tokens, password_hash, or avatarStoragePath).
 */
export async function getPublicProfile(req, res, next) {
  try {
    const user = await findPublicUserByIdentifier(req.params.handle);

    if (!user) {
      return next(new AppError("Profile not found", 404));
    }

    const publicPieceCount = await Piece.countDocuments({
      author_id: user._id,
      visibility: "public",
    });

    return res.status(200).json({
      status: "success",
      profile: serializePublicProfile(user, publicPieceCount),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/users/:username
 * Public: looks up a writer profile by username or user UUID.
 * Never exposes email, passwordHash, verificationToken, or avatarStoragePath.
 */
export async function getPublicUserByUsername(req, res, next) {
  try {
    const user = await findPublicUserByIdentifier(req.params.username);

    if (!user) {
      return next(new AppError("User not found", 404));
    }

    return res.status(200).json({
      status: "success",
      ...serializePublicUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/users/:username/pieces
 * Public: lists a writer's public pieces (defaults to collection 'own'; allows 'loved').
 * Supports sort ('newest'|'oldest'), tag (single or comma-separated), and q (escaped regex search).
 * Also returns availableTags across the writer's public pieces in that collection.
 */
export async function getPublicUserPieces(req, res, next) {
  try {
    const user = await findPublicUserByIdentifier(req.params.username);

    if (!user) {
      return next(new AppError("User not found", 404));
    }

    const collection = req.query.collection || "own";
    const sort = req.query.sort === "oldest" ? "oldest" : "newest";

    // Always force public visibility so private/unlisted pieces can never leak.
    const baseFilter = {
      author_id: user._id,
      visibility: "public",
      collection,
    };

    const queryFilter = { ...baseFilter };

    const parsedTags = parseTagQuery(req.query.tag);
    if (parsedTags.length > 0) {
      queryFilter.tags = { $in: parsedTags };
    }

    const searchQuery = typeof req.query.q === "string" ? req.query.q.trim() : "";
    if (searchQuery) {
      const regex = { $regex: escapeRegExp(searchQuery), $options: "i" };
      queryFilter.$or =
        collection === "loved"
          ? [{ title: regex }, { body: regex }, { original_author: regex }]
          : [{ title: regex }, { body: regex }];
    }

    const sortSpec =
      sort === "oldest"
        ? { created_at: 1, position: 1 }
        : { created_at: -1, position: -1 };

    const [docs, rawTags] = await Promise.all([
      Piece.find(queryFilter).sort(sortSpec),
      Piece.distinct("tags", baseFilter),
    ]);

    const availableTags = normalizeTags(rawTags).sort((a, b) =>
      a.localeCompare(b, undefined, { sensitivity: "base" }),
    );
    const pieces = docs.map((doc) => serializePublicWriterPiece(doc, user));

    return res.status(200).json({
      status: "success",
      collection,
      sort,
      count: pieces.length,
      availableTags,
      pieces,
    });
  } catch (err) {
    return next(err);
  }
}
