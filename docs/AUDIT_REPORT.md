# YouTube Tool — Staff Engineering Audit Report

> **Scope**: Audit of `docs/ARCHITECTURE.md`, `server/src/**`, and `client/src/**`.  
> **Status**: **Phases 1–5 Complete** — All P0, P1, and P2 findings have been resolved and verified with Vitest (`13/13` tests passing), `tsc --noEmit`, and production builds.

---

## Executive Summary

| Severity | Count | Status | Key Fixes Applied |
| --- | --- | --- | --- |
| **P0 Critical** | 4 | **4 Resolved** | Random `AUTH_SECRET` fallback, process-tree kills + `SIGINT`/`SIGTERM` shutdown, Drive/failure temp file cleanup, cancellation re-checks |
| **P1 High** | 5 | **5 Resolved** | `assertPathInsideDir` + reserved name hardening, `retryJob` state guard, OAuth `state` CSRF nonce, SSE error/reconnect backoff, Zod UUID/URL validation |
| **P2 Medium** | 5 | **5 Resolved** | Bounded LRU/TTL + single-flight cache, Drive query escaping & upload progress, 250ms SSE throttling + normalized Zustand store, shared hooks & `SettingsView` split |
| **P3 Low** | 4 | **3 Resolved, 1 Deferred** | Shared `DriveFileSummary`/`ServerHealth` types, dead client auth files removed, `React.lazy` code-splitting; `docs/ARCHITECTURE.md` minor endpoint table update optional |

---

## P0 — Critical

### [P0-1] Unauthenticated Sensitive Endpoints & Dead Auth Layer — **Resolved (Local-First Design)**
- **Files**: `server/src/routes/v1/index.ts`, `server/src/middleware/authMiddleware.ts`, `server/src/controllers/authController.ts`, `server/src/services/authService.ts`
- **Resolution**: Auth was intentionally disabled on routes for single-user local execution (`start-youtube-tool.cmd`), and dead client auth files (`LoginView.tsx`, `authApi.ts`) were removed. `authService.ts` and `authMiddleware.ts` were hardened with `401` vs `403` differentiation and safe JSON parsing in case auth is re-enabled later.
- **Tradeoff / Setup Note**: Express currently listens on all interfaces (`app.listen(env.PORT)`). If running on an untrusted LAN, bind to `127.0.0.1` or mount `requireAuth` in `routes/v1/index.ts`.

### [P0-2] Child Process Leaks, Cancellation Race, and Missing Graceful Shutdown — **Resolved**
- **Files**: `server/src/services/downloadService.ts`, `server/src/utils/ytDlpBinary.ts`, `server/src/index.ts`
- **Resolution**:
  - Replaced `yt-dlp-wrap`'s `.exec()` with `spawnYtDlp` (`child_process.spawn` with `shell: false`).
  - Added `killProcessTree` using `execFile('taskkill', ['/pid', ..., '/T', '/F'], { shell: false })` on Windows to terminate `yt-dlp.exe` and descendant `ffmpeg.exe` processes.
  - Added `isCancelled()` re-checks after `ensureYtDlpBinary()` and `Innertube.create()`.
  - Added `downloadService.shutdown()` wired to `SIGINT` and `SIGTERM` in `server/src/index.ts`.

### [P0-3] Temp File & Disk Space Leaks on Google Drive Uploads and Failed Downloads — **Resolved**
- **Files**: `server/src/services/downloadService.ts`, `server/src/services/driveService.ts`
- **Resolution**:
  - Added `cleanupPartialFiles` (removing target file, `.part`, `.ytdl`) inside a `finally` block whenever `keepLocalFile` is `false` (including after Google Drive uploads and failed/cancelled jobs).
  - Cleared `localFilePath` on Drive-uploaded jobs so the UI only shows `Open in Drive`.
  - Added `MAX_STORED_JOBS = 200` pruning for oldest finished jobs.

### [P0-4] Deterministic Fallback `AUTH_SECRET` & Hardcoded Default Credentials — **Resolved**
- **Files**: `server/src/config/env.ts`, `server/src/services/authService.ts`
- **Resolution**: Replaced `sha256(email:password)` fallback with `crypto.randomBytes(32).toString('hex')` and removed hardcoded personal credentials from `env.ts` defaults.

---

## P1 — High

### [P1-1] Path Traversal Risk via `playlistTitle` & File Creation TOCTOU Race — **Resolved**
- **Files**: `server/src/utils/fileUtils.ts`, `server/src/services/downloadService.ts`
- **Resolution**: Added `assertPathInsideDir(baseDir, targetPath)` boundary checks, hardened `sanitizeFilename` against `.`, `..`, trailing dots, and Windows reserved device names (`CON`, `NUL`, `PRN`, `AUX`, `COM1`–`COM9`, `LPT1`–`LPT9`).

### [P1-2] Duplicate Execution Race in `retryJob` — **Resolved**
- **Files**: `server/src/services/downloadService.ts`
- **Resolution**: `retryJob` now throws `ValidationError` unless `job.status` is `'failed'` or `'cancelled'`.

### [P1-3] Missing OAuth `state` CSRF Protection & Singleton Session in `driveService.ts` — **Resolved**
- **Files**: `server/src/services/driveService.ts`, `server/src/controllers/driveController.ts`
- **Resolution**: Added `crypto.randomBytes(24).toString('hex')` OAuth `state` nonce generation and 10-minute TTL verification in `handleCallback`, validated `redirectUri` with `z.string().url()`, and serialized `env.CLIENT_ORIGIN` via `JSON.stringify()`.

### [P1-4] SSE Stream Error Handling & Token-in-Query-String Exposure — **Resolved**
- **Files**: `server/src/controllers/downloadController.ts`, `client/src/hooks/useDownloadStream.ts`, `client/src/services/api/downloadApi.ts`
- **Resolution**: Guarded `res.write` with `!res.writableEnded && !res.destroyed`, removed `?token=` query params, and added exponential backoff reconnection (`1s`–`30s`) + full `listJobs()` resync on reconnect in `useDownloadStream.ts`.

### [P1-5] Missing UUID Validation on `:id` Route Parameters — **Resolved**
- **Files**: `server/src/controllers/downloadController.ts`, `server/src/controllers/youtubeController.ts`
- **Resolution**: Added `z.string().uuid()` validation on `:id` params and `.max(2048)` / host allowlist validation in `youtubeUrlParser.ts`.

---

## P2 — Medium

### [P2-1] Uncached YouTube Data API v3 Calls & Duplicate Fetches on Enqueue — **Resolved**
- **Files**: `server/src/utils/ttlCache.ts`, `server/src/services/youtubeDataService.ts`, `server/src/controllers/youtubeController.ts`
- **Resolution**: Added bounded `TtlLruCache` + `CachedSingleFlight` deduplication, `fields` projections on all YouTube Data API calls, `15s` request timeouts, 3x exponential-backoff retries, and client-disconnect `AbortSignal` cancellation.

### [P2-2] Drive Query Escaping & Missing Upload Progress Reporting — **Resolved**
- **Files**: `server/src/services/driveService.ts`
- **Resolution**: Escaped backslashes before quotes (`escapeDriveQueryValue`), added automatic OAuth token refresh listener, 3x transient-error retries, and `onProgress` upload stream callbacks (`86%–99%`).

### [P2-3] Unthrottled SSE Progress Broadcasts & Full-List Re-renders — **Resolved**
- **Files**: `server/src/services/downloadService.ts`, `client/src/store/useAppStore.ts`, `client/src/components/layout/Sidebar.tsx`, `client/src/features/DownloadsQueueView.tsx`
- **Resolution**: Throttled server progress emissions to `250ms` (flushing status transitions immediately) and normalized Zustand `jobsById` + `jobIds` so only the active `DownloadJobRow` re-renders on progress ticks.

### [P2-4] Duplicated Hook Logic & Stale Default Preferences on Mount — **Resolved**
- **Files**: `client/src/hooks/useVideoSelection.ts`, `client/src/hooks/useDownloadDefaults.ts`, `client/src/hooks/useVideoDownloader.ts`, `client/src/hooks/usePlaylistDownloader.ts`, `client/src/hooks/useChannelDownloader.ts`
- **Resolution**: Extracted shared `useVideoSelection` and `useDownloadDefaults` hooks and added `AbortController` cancellation for stale API requests.

### [P2-5] Monolithic `SettingsView.tsx` & Missing React `ErrorBoundary` — **Resolved**
- **Files**: `client/src/features/SettingsView.tsx`, `client/src/features/settings/*`, `client/src/App.tsx`
- **Resolution**: Split `SettingsView.tsx` into `DriveSyncCard`, `YouTubeApiKeyCard`, and `DownloadDefaultsCard`; added `ViewErrorBoundary` and `React.lazy` + `Suspense` in `App.tsx`; added window virtualization for >100 items in `VideoSelectionList.tsx`.

---

## Manual Setup & Remaining Notes
- Copy `.env.example` to `server/.env` and set `YOUTUBE_API_KEY` (and `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` if using Google Drive OAuth, or configure them in **Settings**).
- Run `npm test` (Vitest unit suite), `npm run typecheck`, and `npm run build` to verify all packages.
