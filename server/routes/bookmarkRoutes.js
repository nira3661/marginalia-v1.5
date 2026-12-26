import { Router } from "express";
import {
  addBookmark,
  bookmarkPieceIdValidation,
  getBookmarkStatus,
  listBookmarks,
  removeBookmark,
} from "../controllers/bookmarkController.js";
import { authenticate } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";

const router = Router();

router.use(authenticate);

router.get("/", listBookmarks);
router.get("/:pieceId", bookmarkPieceIdValidation, validate, getBookmarkStatus);
router.put("/:pieceId", bookmarkPieceIdValidation, validate, addBookmark);
router.delete("/:pieceId", bookmarkPieceIdValidation, validate, removeBookmark);

export default router;
