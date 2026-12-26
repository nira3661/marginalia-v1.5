import { Router } from "express";
import {
  bucketParamValidation,
  deleteUploadBodyValidation,
  handleDeleteUpload,
  handleUpload,
  runBucketUpload,
} from "../controllers/uploadController.js";
import { authenticate } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";

const router = Router();

// All upload/delete operations require authentication and enforce per-user ownership in uploadController.
router.use(authenticate);

router.post("/:bucket", bucketParamValidation, validate, runBucketUpload, handleUpload);
router.delete("/:bucket/*", bucketParamValidation, validate, handleDeleteUpload);
router.delete("/:bucket", deleteUploadBodyValidation, validate, handleDeleteUpload);

export default router;
