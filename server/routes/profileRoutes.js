import { Router } from "express";
import {
  getPublicProfile,
  getPublicProfileValidation,
  getPublicUserByUsername,
  getPublicUserPieces,
  getPublicUserPiecesValidation,
  updateMyProfile,
  updateProfileValidation,
  usernameParamValidation,
} from "../controllers/profileController.js";
import { authenticate } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";

const router = Router();

router.patch("/me", authenticate, updateProfileValidation, validate, updateMyProfile);
router.get("/:handle", getPublicProfileValidation, validate, getPublicProfile);

export const userProfileRoutes = Router();

userProfileRoutes.get(
  "/:username/pieces",
  getPublicUserPiecesValidation,
  validate,
  getPublicUserPieces,
);
userProfileRoutes.get(
  "/:username",
  usernameParamValidation,
  validate,
  getPublicUserByUsername,
);

export default router;
