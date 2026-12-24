import { Router } from "express";
import {
  forgotPassword,
  forgotPasswordValidation,
  getMe,
  login,
  loginValidation,
  register,
  registerValidation,
  resendVerification,
  resendVerificationValidation,
  resetPassword,
  resetPasswordValidation,
  verifyEmail,
  verifyEmailValidation,
} from "../controllers/authController.js";
import { authenticate } from "../middlewares/auth.js";
import { validate } from "../middlewares/validate.js";

const router = Router();

router.post("/register", registerValidation, validate, register);
router.get("/verify-email", verifyEmailValidation, validate, verifyEmail);
router.post("/resend-verification", resendVerificationValidation, validate, resendVerification);
router.post("/login", loginValidation, validate, login);
router.get("/me", authenticate, getMe);
router.post("/forgot-password", forgotPasswordValidation, validate, forgotPassword);
router.post("/reset-password", resetPasswordValidation, validate, resetPassword);

export default router;
