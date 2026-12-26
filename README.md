# Marginalia

**Live Demo:** [marginalia-v15.vercel.app](https://marginalia-v15.vercel.app)

![Frontend: Vercel](https://img.shields.io/badge/Frontend-Vercel-000000?style=flat-square&logo=vercel)
![Backend: Render](https://img.shields.io/badge/Backend-Render-46E3B7?style=flat-square&logo=render&logoColor=111)
![Database: MongoDB Atlas](https://img.shields.io/badge/Database-MongoDB%20Atlas-47A248?style=flat-square&logo=mongodb&logoColor=white)

A full-stack communal writing archive and distraction-free reading room where writers draft privately, curate pieces they love, pair writings with compressed ambient music, bookmark favorites, and keep personal margin notes.

---

## Problem Statement & Solution

Writing, saved excerpts, soundtrack pairings, and private reflections are usually scattered across separate note apps, bookmarks, and docs. Publishing them often strips away reading atmosphere or blurs the line between rough drafts and finished work.

**Marginalia** separates private drafting from public reading and curation:

- **Private workspace (`/studio`, `/studio/new`, `/studio/:pieceId`, `/studio/profile`):** Protected studio for composing, editing, ordering, attaching media, managing public/unlisted/private visibility, and customizing a writer profile.
- **Public archive & reader (`/`, `/read/own`, `/read/loved`, `/p/:pieceId`, `/:username`):** Clean editorial feeds for original pieces (**Our Writing**) and curated favorites (**Writings We Love**), writer profile pages with live search/tag filtering, and a distraction-free reader with slide-in drawers and ambient audio.

---

## Key Features

- **Authentication & Account Recovery:** Email/password registration and login with `bcryptjs` password hashing and JWT bearer auth, SHA-256-hashed email verification links (with resend cooldown), and password reset flows via webhook (with console fallback in local development). The first registered user atomically receives the `admin` role via `SystemLock`, and every registered user receives the `writer` role.
- **Writer Profiles & Handles:** Edit display name, unique lowercase `@username` handle (3–30 chars, sparse unique index), bio/about text (up to 1,000 chars), avatar portrait, and optional website/social links at `/studio/profile`. Public writer pages at `/:username` (legacy `/u/:username` redirects cleanly) feature a Medium-inspired vertical writings list, debounced live search (`?q=...`), newest/oldest sorting, dynamic tag filter pills (`availableTags`), reading time estimates, and one-click profile link copying.
- **My Studio (CRUD, Drafts, Ordering & Saved List):** Full create, read, update, and delete workflow for pieces in two collections (`own` and `loved`), visibility controls (`public`, `unlisted`, `private`), drag/arrow reordering (`PATCH /api/pieces/reorder`), `localStorage` draft auto-save with restore/discard prompt, public-only required tags with one-click popular tag suggestions, a **Saved** reading list tab, reusable previously uploaded track picker, and automatic reference-counted cleanup of unreferenced media files and cascaded notes/marginalia/bookmarks.
- **Community Archive Feeds (`/read/own`, `/read/loved`):** Browse **Our Writing** and **Writings We Love** with debounced full-text search (`?q=...`), filtering by writer, original author (for `loved`), and a **ranked, prefix-searchable, multi-select tag filter** (sorted highest-to-lowest usage count), paginated `Load more` loading in linear order, or shuffled (`random`) reading queues.
- **Distraction-Free Reader (`/p/:pieceId`):**
  - Clean serif typography with reading progress bar, text size (`A− / Aa / A+`) and line-width controls persisted in `localStorage`, fullscreen toggle with auto-hiding scrollbar, keyboard navigation (`←` / `→`) across reading queues, bookmark toggle, and optional per-piece author-configured default themes (defaulting to **Reader's Default**).
  - **Left drawer — Private Notes & Line Marginalia:** Autosaving general per-user notes (`PUT /api/pieces/:pieceId/notes`) plus private **line-anchored marginalia** (`/api/pieces/:pieceId/marginalia/:lineIndex`) triggered by hovering any line in the piece.
  - **Right drawer — AI Reading Companion:** Streaming conversation scoped to public/unlisted pieces (`POST /api/pieces/:pieceId/chat` / `POST /api/public/chat`).
  - **Bottom drawer — Public Analysis:** Shared commentary note editable by the piece's author, with optional AI drafting (`POST /api/pieces/:pieceId/analysis/draft`).
  - **Audio Player:** Plays attached background music from uploaded files (local or S3/B2/R2 CDN) or external `http(s)` links.
- **Smart Audio Compression & Storage Pipeline:**
  - In-browser auto-compression to **128 kbps MP3** via Web Audio + lazy-loaded `@breezystack/lamejs` (accepts raw inputs up to 50 MB; skips already-compressed files ≤ 2.5 MB).
  - **15 MB** per-audio-file stored limit, **9.5 GB** free-tier total quota guard (HTTP `507` with direct-link fallback), **SHA-256 deduplication** with safe reference-counted deletion, and **admin-only** storage warnings (Studio banner + webhook email alerts at 80% and 90%).
  - Zero-dependency AWS Signature V4 S3 helper supporting direct presigned `PUT` uploads to **Backblaze B2** or **Cloudflare R2** with automatic local disk fallback (`server/uploads/...`).
- **Security & Hardening:** `helmet` (cross-origin resource policy for `/uploads`), `compression` (skipping streaming `/chat`), `express-rate-limit` (global, auth, chat, and upload limiters), and `multer@2`.
- **Ambient Landing & Atmosphere:** Fullscreen-ready reading room with theme-matched particle canvases (`DataRain`, `AmbientDust`, `ProfileDust`), custom tailless SVG cursors, auto-hiding fullscreen scrollbars, and a pure-CSS animated hero wordmark (ink-settle entrance, drawn underline, slime glide with floating sine-wave letters, and rain-mote dissolve).
- **7 Switchable Reading Themes:** *Alpine Frost*, *Dark Maroon*, *Listening Room*, *Aged Parchment*, *Rose Dusk*, *Indigo Twilight*, and *Muted Forest* — persisted in `localStorage` with session override support and theme-matched SVG cursors.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, TanStack Start, TanStack Router, TanStack Query, Tailwind CSS v4, Radix UI / shadcn primitives, Lucide React, Sonner, `@breezystack/lamejs` (lazy-loaded) |
| **Backend** | Node.js (ESM), Express 4, `helmet`, `compression`, `express-rate-limit`, `express-validator`, `multer` 2, `jsonwebtoken`, `bcryptjs`, `cors`, `dotenv`, SigV4 S3 helper (`node:crypto`) |
| **Database** | MongoDB + Mongoose 8 (string UUID `_id`s exposed as `id`) |
| **Testing** | Vitest, React Testing Library, jsdom |

---

## Architecture & Database Diagram

### System Architecture

```mermaid
flowchart LR
    Browser["Browser Client\n(React / TanStack Start on Vercel)"]
    API["Express API Server\n(Node.js on Render)"]
    MW["Middlewares\n(helmet, compression, rate-limit,\nCORS, JWT Auth, optionalAuth,\nexpress-validator, Error Handler)"]
    Ctrl["Controllers\n(auth, profile, piece, note,\nmarginalia, bookmark, upload, chat)"]
    Uploads["Local Disk Storage\nserver/uploads/{music,recitations,\ncover-art,avatars}/<userId>/"]
    S3["Optional S3-Compatible Bucket\n(Backblaze B2 / Cloudflare R2\nvia SigV4 presigned PUT)"]
    DB["MongoDB Atlas\n(Mongoose 8 Models)"]
    AI["Optional OpenAI-Compatible API\n(Chat & Analysis Draft)"]
    Mail["Optional Email Webhook\n(Verify, Reset & Admin Storage Alerts)"]

    Browser -->|"HTTPS REST / SSE\nAuthorization: Bearer JWT"| API
    Browser -.->|"GET /uploads/..."| Uploads
    Browser -.->|"Direct presigned PUT / CDN GET"| S3
    API --> MW --> Ctrl
    Ctrl --> Uploads
    Ctrl -.->|"If STORAGE_PROVIDER=s3"| S3
    Ctrl --> DB
    Ctrl -.->|"If AI_API_KEY set"| AI
    Ctrl -.->|"If EMAIL_WEBHOOK_URL set"| Mail
```

### Database ER Diagram

Generated directly from the Mongoose schemas in `server/models/` (all documents use string UUID `_id` values):

```mermaid
erDiagram
    User ||--o{ UserRole : "has"
    User ||--o| SystemLock : "first-owner lock"
    User ||--o{ Piece : "authors"
    User ||--o{ PieceNote : "writes"
    User ||--o{ PieceMarginalia : "annotates"
    User ||--o{ Bookmark : "saves"
    Piece ||--o{ PieceNote : "has"
    Piece ||--o{ PieceMarginalia : "has"
    Piece ||--o{ Bookmark : "bookmarked by"

    User {
        string _id PK "UUID"
        string email UK "lowercase, required"
        string username UK "sparse, 3-30 chars"
        string displayName "default empty, max 80"
        string bio "default empty, max 1000"
        string avatarUrl "default empty"
        string avatarStoragePath "default empty"
        object_array links "label, url subdocs"
        string password_hash "select: false"
        date email_verified_at "nullable"
        boolean isVerified "default false"
        string verificationToken "select: false"
        date verificationExpires "select: false"
        string resetPasswordToken "select: false"
        date resetPasswordExpires "select: false"
        string_array providers "email | google | lovable"
        map provider_subject_ids "optional"
        date created_at
        date updated_at
    }

    UserRole {
        string _id PK "UUID"
        string user_id FK "ref User, unique w/ role"
        string role "admin | writer"
        date created_at
    }

    SystemLock {
        string _id PK "UUID"
        string user_id FK "ref User"
        date assigned_at
    }

    Piece {
        string _id PK "UUID"
        string author_id FK "ref User"
        string collection "own | loved"
        string title "max 300"
        string original_author "required if loved"
        string_array tags "lowercased, deduped"
        string source "nullable"
        string body "max 60000"
        string music_url "nullable"
        string music_storage_path "sparse index"
        string music_title "nullable"
        string recitation_url "nullable"
        string recitation_storage_path "sparse index"
        string cover_image_url "nullable"
        string cover_image_storage_path "nullable"
        string origin_notes "default empty"
        string origin_date "YYYY-MM-DD, nullable"
        string origin_location "nullable"
        string analysis "default empty"
        string theme "default empty (Reader's Default)"
        string visibility "public | unlisted | private"
        number position "sort order"
        date created_at
        date updated_at
    }

    PieceNote {
        string _id PK "UUID"
        string piece_id FK "ref Piece, unique w/ user_id"
        string user_id FK "ref User"
        string body "default empty"
        date created_at
        date updated_at
    }

    PieceMarginalia {
        string _id PK "UUID"
        string piece_id FK "ref Piece"
        string user_id FK "ref User"
        number line_index "int >= 0, unique w/ piece+user"
        string line_text "default empty"
        string body "default empty"
        date created_at
        date updated_at
    }

    Bookmark {
        string _id PK "UUID"
        string user_id FK "ref User, unique w/ piece_id"
        string piece_id FK "ref Piece"
        date created_at
    }

    MediaObject {
        string _id PK "UUID"
        string bucket "music | recitations | cover-art | avatars"
        string storage_path UK "bucket+path"
        string sha256 UK "bucket+sha256"
        number size "bytes"
        string mime_type
        string original_name
        string provider "local | s3"
        string public_url
        string_array owner_ids "authorized uploaders"
        date created_at
        date updated_at
    }
```

### API Route Overview

| Prefix | Endpoints |
| --- | --- |
| `/api/health` | `GET /` |
| `/api/auth` | `POST /register`, `GET /verify-email`, `POST /resend-verification`, `POST /login`, `GET /me`, `POST /forgot-password`, `POST /reset-password` |
| `/api/profile` | `PATCH /me` (auth), `GET /:handle` |
| `/api/users` | `GET /:username`, `GET /:username/pieces` |
| `/api/pieces` | `GET /sequence`, `GET /discover`, `GET /filters`, `GET /mine`, `PATCH /reorder`, `POST /analysis/draft`, `GET /:pieceId`, `POST /`, `PATCH /:pieceId`, `DELETE /:pieceId`, `PATCH /:pieceId/analysis`, `POST /:pieceId/analysis/draft`, `PATCH /:pieceId/origin`, `POST /:pieceId/chat` |
| `/api/pieces/:pieceId/notes` | `GET /`, `PUT /`, `DELETE /` (auth) |
| `/api/pieces/:pieceId/marginalia` | `GET /`, `PUT /:lineIndex`, `DELETE /:lineIndex` (auth) |
| `/api/bookmarks` | `GET /`, `GET /:pieceId`, `PUT /:pieceId`, `DELETE /:pieceId` (auth) |
| `/api/notes` | `GET /` (auth, list current user's notes) |
| `/api/uploads` | `GET /status` (admin only), `GET /mine`, `POST /:bucket/presign`, `POST /:bucket/complete`, `POST /:bucket`, `DELETE /:bucket/*`, `DELETE /:bucket` (auth; buckets: `music`, `recitations`, `cover-art`, `avatars`) |
| `/api/public` | `POST /chat` |

---

## Local Setup & Running

### Prerequisites

- Node.js 20+ and npm
- Local MongoDB instance (or a MongoDB Atlas connection string)

### 1. Install Dependencies & Configure Environment

```sh
npm install
npm --prefix server install
cp server/.env.example server/.env
```

Fill in `server/.env` (never commit it) and set `VITE_API_URL` in a root `.env` file if your backend runs on a different URL than `http://localhost:3000/api`.

### 2. Run Both Servers

Start the backend API and frontend dev server in two terminals:

```sh
# Terminal 1 — Express API (default http://localhost:3000)
npm --prefix server run dev

# Terminal 2 — TanStack Start / Vite frontend (default http://localhost:8081)
npm run dev
```

Other useful root scripts:

```sh
npm run build      # Production build (client + SSR)
npm test           # Run Vitest unit & routing tests
npm run lint       # Run ESLint
```

### Environment Variables

**Backend (`server/.env.example`):**

| Variable | Description |
| --- | --- |
| `PORT` | HTTP port for the Express server (default `3000`). |
| `NODE_ENV` | Environment mode (`development` / `production`). |
| `MONGODB_URI` | MongoDB connection URI (local or Atlas). |
| `JWT_SECRET` | Secret used to sign and verify JWT access tokens. |
| `JWT_EXPIRES_IN` | JWT expiration duration (e.g. `7d`). |
| `CORS_ORIGIN` | Allowed frontend origin(s), comma-separated. |
| `AI_API_KEY` | Optional. Enables reading companion chat and AI analysis drafting. |
| `AI_BASE_URL` | Optional. OpenAI-compatible API base URL. |
| `AI_MODEL` | Optional. Model name for AI chat and drafting. |
| `EMAIL_WEBHOOK_URL` | Optional. Webhook endpoint for transactional verification/reset emails (logs to console if unset). |
| `EMAIL_WEBHOOK_SECRET` | Optional. Shared secret included in webhook POST payloads. |
| `FRONTEND_URL` | Frontend base URL used in verification and password reset email links. |
| `STORAGE_PROVIDER` | Optional. `local` (default) or `s3` (Backblaze B2, Cloudflare R2, S3-compatible). |
| `S3_ENDPOINT` | Optional. S3-compatible endpoint URL when `STORAGE_PROVIDER=s3`. |
| `S3_REGION` | Optional. Region (`auto` for Cloudflare R2, bucket region for B2/S3). |
| `S3_BUCKET` | Optional. Target object storage bucket name. |
| `S3_ACCESS_KEY_ID` | Optional. Access key ID for S3-compatible storage. |
| `S3_SECRET_ACCESS_KEY` | Optional. Secret access key for S3-compatible storage. |
| `S3_PUBLIC_BASE_URL` | Optional. Public bucket or CDN base URL used for playback links. |
| `MAX_AUDIO_BYTES` | Optional. Per-audio-file stored cap in bytes (default `15728640` / 15 MB). |
| `STORAGE_QUOTA_BYTES` | Optional. Total stored media cap in bytes (default `10200547328` / 9.5 GB). |

**Frontend (root `.env` — no `.env.example` currently committed):**

| Variable | Description |
| --- | --- |
| `VITE_API_URL` | Base URL for the Express API (defaults to `http://localhost:3000/api`). |

---

## Deployment & Notes

- **Frontend:** Deployed on **Vercel** with `VITE_API_URL` pointing to the backend API URL.
- **Backend:** Deployed on **Render** with `CORS_ORIGIN` and `FRONTEND_URL` set to the Vercel domain.
- **Database:** Hosted on **MongoDB Atlas** via `MONGODB_URI`.
- **Media Storage Persistence:** Uploaded files save locally under `server/uploads/` by default (ephemeral on Render's free tier). Set `STORAGE_PROVIDER=s3` and the `S3_*` variables in `server/.env` to switch seamlessly to **Backblaze B2** or **Cloudflare R2** with direct presigned browser uploads.

---

## Future Enhancements

- **Activate Persistent Cloud Media Storage:** Enable the already-implemented Backblaze B2 or Cloudflare R2 integration by setting `STORAGE_PROVIDER=s3` and the `S3_*` variables in `server/.env` (and Render env vars).
- **Automated Cold Backups:** Schedule periodic cold backups of MongoDB dumps and media files to Google Drive (e.g., via `rclone copy`).
- **In-Reader UI for Origin Drawer & Extra Media:** Surface the existing backend endpoints for origin/palimpsest notes (`origin_notes`, `origin_date`, `origin_location`), cover artwork uploads, and spoken recitation audio inside `PieceForm` and `/p/:pieceId`.
- **Dual-Track Audio Mixing:** Add recitation playback alongside ambient score with smooth volume ducking.
- **Broadsheet / Postcard Export:** Render a piece's title, excerpt, date, and cover artwork as a downloadable shareable image.
- **OAuth Sign-In Providers:** Wire up the `google` / `lovable` provider fields already modeled in `User`.
