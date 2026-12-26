import compression from "compression";
import cors from "cors";
import express from "express";
import rateLimit from "express-rate-limit";
import helmet from "helmet";
import { errorHandler } from "./middlewares/errorHandler.js";
import apiRoutes from "./routes/index.js";
import { AppError } from "./utils/AppError.js";
import { UPLOADS_ROOT } from "./utils/files.js";
import { logger } from "./utils/logger.js";

const app = express();

// Trust first reverse proxy (Nginx, Cloudflare, Render, Railway, etc.) for accurate rate limiting
if (process.env.NODE_ENV === "production") {
  app.set("trust proxy", 1);
}

const allowedOrigins = (process.env.CORS_ORIGIN || "http://localhost:8081")
  .split(",")
  .map((o) => o.trim())
  .filter(Boolean);

app.use(
  helmet({
    // Allow uploaded audio/images served from Express to load cross-origin in the frontend.
    crossOriginResourcePolicy: { policy: "cross-origin" },
  }),
);

app.use(
  compression({
    // Never buffer streaming AI reading-companion chat responses.
    filter(req, res) {
      if (req.originalUrl.includes("/chat")) return false;
      return compression.filter(req, res);
    },
  }),
);

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);

app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

// Minimal request logger
app.use((req, res, next) => {
  const started = Date.now();
  res.on("finish", () => {
    logger.info(`${req.method} ${req.originalUrl}`, {
      status: res.statusCode,
      ms: Date.now() - started,
    });
  });
  next();
});

// Rate limiters (relaxed in test/dev to avoid blocking rapid local testing)
const rateLimitEnabled = process.env.NODE_ENV !== "test";
const createLimiter = (windowMs, max, message) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => !rateLimitEnabled,
    message: { status: "fail", message },
  });

app.use(
  "/api",
  createLimiter(60 * 1000, 300, "Too many requests — please slow down for a moment."),
);

app.use(
  [
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/forgot-password",
    "/api/auth/reset-password",
    "/api/auth/resend-verification",
  ],
  createLimiter(15 * 60 * 1000, 30, "Too many account attempts — please try again in a few minutes."),
);

app.use(
  ["/api/public/chat", "/api/pieces/:pieceId/chat"],
  createLimiter(60 * 1000, 20, "Too many chat messages — please wait a moment before asking again."),
);

app.use(
  "/api/uploads",
  createLimiter(15 * 60 * 1000, 60, "Too many upload requests — please wait a few minutes."),
);

// Serve local uploaded media statically:
//   /uploads/music/<userId>/<file>
//   /uploads/recitations/<userId>/<file>
//   /uploads/cover-art/<userId>/<file>
//   /uploads/avatars/<userId>/<file>
app.use("/uploads", express.static(UPLOADS_ROOT));

// API routes
app.use("/api", apiRoutes);

// 404 catch-all
app.use((req, _res, next) => {
  next(new AppError(`Route not found: ${req.method} ${req.originalUrl}`, 404));
});

// Global error handler
app.use(errorHandler);

export default app;
