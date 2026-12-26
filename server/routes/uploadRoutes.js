import { Router } from "express";
import {
  bucketParamValidation,
  completeUploadValidation,
  deleteUploadBodyValidation,
  handleCompleteUpload,
  handleDeleteUpload,
  handleListMyUploads,
  handlePresignUpload,
  handleStorageStatus,
  handleUpload,
  presignUploadValidation,
  runBucketUpload,
} from "../controllers/uploadController.js";
import { authenticate, requireRole } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";

const router = Router();

// All upload/delete operations require authentication and enforce per-user ownership in uploadController.
router.use(authenticate);

// Admin-only storage usage & warning telemetry.
router.get("/status", requireRole("admin"), handleStorageStatus);
// Authenticated user's own uploaded media (powers reusable track picker in Studio).
router.get("/mine", handleListMyUploads);
router.post("/:bucket/presign", presignUploadValidation, validate, handlePresignUpload);
router.post("/:bucket/complete", completeUploadValidation, validate, handleCompleteUpload);
router.post("/:bucket", bucketParamValidation, validate, runBucketUpload, handleUpload);
router.delete("/:bucket/*", bucketParamValidation, validate, handleDeleteUpload);
router.delete("/:bucket", deleteUploadBodyValidation, validate, handleDeleteUpload);

export default router;
