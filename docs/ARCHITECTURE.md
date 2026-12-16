# Architecture & API Reference

## Design Principles

- **Separation of Concerns**: UI components in `client/src/features/` and `client/src/components/` contain zero direct `fetch` calls or stream parsing. All side effects and API orchestration live in `client/src/hooks/` and `client/src/services/api/`, backed by Zustand state in `client/src/store/useAppStore.ts`.
- **Environment Isolation**: Both `server/src/config/env.ts` (validated via `zod`) and `client/src/config/env.ts` centralize environment variables so no secrets or URLs are hardcoded in business logic.
- **Centralized Error Handling**: Backend controllers are wrapped with `asyncHandler` and throw typed `AppError` subclasses (`ValidationError`, `UnauthorizedError`, `NotFoundError`, `ExternalApiError`) handled uniformly by `errorMiddleware.ts`.
- **Scalable Versioned API**: All endpoints are mounted under `/api/v1` for clean versioning.

## API Endpoints (`/api/v1`)

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/health` | Returns server status and configured capabilities |
| `GET` | `/youtube/channel/playlists?channel=` | Resolves channel & returns all public playlists |
| `GET` | `/youtube/channel/videos?channel=&limit=` | Returns channel uploads catalog |
| `GET` | `/youtube/playlist/videos?playlist=&limit=` | Returns videos in a playlist with durations |
| `GET` | `/youtube/video/info?url=` | Inspects video metadata & available resolutions |
| `GET` | `/downloads` | Lists all download jobs |
| `GET` | `/downloads/events` | SSE stream for real-time job progress updates |
| `POST` | `/downloads/video` | Enqueues a single video download |
| `POST` | `/downloads/playlist` | Enqueues selected/all videos in a playlist |
| `POST` | `/downloads/channel` | Enqueues selected/all videos from a channel |
| `POST` | `/downloads/:id/cancel` | Cancels an active or queued download |
| `POST` | `/downloads/:id/retry` | Re-queues a failed or cancelled download |
| `DELETE` | `/downloads/finished` | Clears completed/failed/cancelled jobs |
| `GET` | `/downloads/:id/file` | Streams completed local file to browser |
| `GET` | `/drive/status` | Returns Google Drive OAuth connection status |
| `GET` | `/drive/auth-url` | Generates Google OAuth 2.0 consent URL |
| `GET` | `/drive/callback` | Handles OAuth 2.0 callback & redirects to UI |
| `POST` | `/drive/disconnect` | Clears stored Google Drive session |
