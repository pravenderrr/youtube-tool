# Architecture & API Reference

## Design Principles

- **Unified Auto-Detecting Downloader**: A single `UnifiedDownloaderView` paired with `detectYouTubeUrl.ts` (instant UI badge) and `POST /api/v1/youtube/resolve` (backend `classifyYouTubeUrl`) replaces separate Video, Playlist, and Channel views while preserving `PlaylistFinderView` handoff.
- **Separation of Concerns**: UI components in `client/src/features/` and `client/src/components/` contain zero direct `fetch` calls. All API orchestration, `AbortController` cancellation, and selection state live in `client/src/hooks/` and `client/src/services/api/`, backed by a normalized Zustand store (`jobsById` + `jobIds`) in `client/src/store/useAppStore.ts`.
- **Environment Isolation**: Both `server/src/config/env.ts` (validated via `zod`) and `client/src/config/env.ts` centralize environment variables.
- **Centralized Error Handling & Security**: Backend controllers use Zod validation, `asyncHandler`, and `AppError` subclasses handled by `errorMiddleware.ts` (redacting internal details in production). Child processes run via `spawn(..., { shell: false })` with Windows process-tree cleanup, and file writes enforce `assertPathInsideDir` boundary checks.
- **Quota & Performance Optimization**: `youtubeDataService.ts` uses bounded LRU/TTL caches with single-flight request deduplication, `fields` projections, 50-ID `videos.list` batching, and client-disconnect `AbortSignal` propagation.

## API Endpoints (`/api/v1`)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Returns server status and configured capabilities |
| `POST` | `/youtube/resolve` | Classifies any YouTube URL/handle/ID and returns unified video, playlist, or channel data (supports `forceKind`, `pageToken`, `refresh`) |
| `GET` | `/youtube/channel/playlists?channel=&refresh=` | Resolves channel & returns all public playlists |
| `GET` | `/youtube/channel/videos?channel=&limit=&refresh=` | Returns channel uploads catalog |
| `GET` | `/youtube/playlist/videos?playlist=&limit=&refresh=` | Returns videos in a playlist with durations |
| `GET` | `/youtube/video/info?url=&refresh=` | Inspects video metadata & available resolutions |
| `GET` | `/downloads` | Lists all download jobs |
| `GET` | `/downloads/events` | SSE stream for real-time job progress updates (throttled + heartbeat) |
| `POST` | `/downloads/video` | Enqueues a single video download |
| `POST` | `/downloads/playlist` | Enqueues selected/all videos in a playlist |
| `POST` | `/downloads/channel` | Enqueues selected/all videos from a channel |
| `POST` | `/downloads/:id/cancel` | Cancels an active or queued download and cleans up partial files |
| `POST` | `/downloads/:id/retry` | Re-queues a failed or cancelled download |
| `DELETE` | `/downloads/finished` | Clears completed/failed/cancelled jobs |
| `GET` | `/downloads/:id/file` | Streams completed local file to browser |
| `GET` | `/drive/status` | Returns Google Drive OAuth connection & folder status |
| `POST` | `/drive/config` | Saves Google OAuth Client ID & Secret at runtime |
| `POST` | `/drive/folder` | Updates target Google Drive save folder name |
| `GET` | `/drive/auth-url` | Generates Google OAuth 2.0 consent URL with CSRF `state` |
| `GET` | `/drive/callback` | Validates OAuth `state`, exchanges code, and notifies popup |
| `GET` | `/drive/files` | Lists files stored in the configured Google Drive folder |
| `POST` | `/drive/disconnect` | Clears stored Google Drive session |
