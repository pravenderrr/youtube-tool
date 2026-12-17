# YouTube Tool

An Apple-inspired YouTube utility suite for discovering channel playlists and downloading videos, Shorts, playlists, or entire channels locally or directly to Google Drive.

## Features

1. **Unified Auto-Detecting Downloader** — Paste any YouTube video, Short, playlist, or channel URL (or `@handle` / ID) into a single bar. Instant client-side detection previews the type (`Video`, `Short`, `Video in Playlist`, `Playlist`, `Channel`), and `POST /api/v1/youtube/resolve` automatically routes to the right view—including an inline toggle to switch between a single video and its parent playlist, plus `Load More` pagination and multi-resolution selection (`Best Available`, `2160p`, `1440p`, `1080p`, `720p`, `480p`, `360p`, `Audio Only`).
2. **Channel Playlist Finder** — Uses YouTube Data API v3 to resolve any channel (`UC...` ID, `@handle`, `/channel/...`, `/c/...`, `/user/...`) and list all public playlists with live filtering and one-click handoff to the unified Downloader.
3. **Google Drive Integration** — Optional OAuth 2.0 popup sign-in (with in-app credential setup and customizable folder name) to automatically stream completed downloads to Google Drive and browse saved files.
4. **Live Download Queue** — Real-time Server-Sent Events (SSE) progress tracking with exponential-backoff reconnection, concurrency limits (`MAX_CONCURRENT_DOWNLOADS`), `yt-dlp-wrap` + `ffmpeg-static` muxing, cancel/retry controls, and direct local folder export.

## Project Structure

```text
youtube-tool/
├── client/                 # React + TypeScript + Vite frontend
│   ├── src/
│   │   ├── components/     # Modular Apple-style UI primitives & Sidebar
│   │   ├── config/         # Frontend environment configuration
│   │   ├── features/       # UnifiedDownloaderView, PlaylistFinderView, DownloadsQueueView, SettingsView
│   │   ├── hooks/          # Business logic & AbortController-backed hooks
│   │   ├── services/api/   # Typed REST & SSE API clients
│   │   ├── store/          # Normalized Zustand state management
│   │   ├── styles/         # Apple HIG-inspired design system (Light & Dark)
│   │   ├── types/          # Frontend TypeScript interfaces
│   │   └── utils/          # Client-side URL type detector
├── server/                 # Express + TypeScript backend API
│   ├── src/
│   │   ├── __tests__/      # Vitest unit test suites
│   │   ├── config/         # Zod-validated environment configuration
│   │   ├── controllers/    # HTTP request/response handlers
│   │   ├── middleware/     # Central error & 404 handling
│   │   ├── routes/v1/      # Versioned scalable API router (/api/v1)
│   │   ├── services/       # Pure business logic (YouTube, Downloads, Drive)
│   │   ├── types/          # Backend TypeScript interfaces
│   │   └── utils/          # URL classifier/parsers, file boundary helpers, TTL cache, yt-dlp runner
├── docs/
│   ├── ARCHITECTURE.md     # Architecture & API reference
│   └── AUDIT_REPORT.md     # Staff engineering audit & resolution log
└── .env.example            # Environment variable template
```

## Setup & Running

1. **Configure Environment Variables**:
   Copy `.env.example` to `server/.env` and fill in your credentials:
   - `YOUTUBE_API_KEY`: YouTube Data API v3 key from Google Cloud Console (can also be entered in **Settings**).
   - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`: Optional OAuth 2.0 Web Application credentials for Google Drive sync (authorized redirect URI: `http://localhost:4000/api/v1/drive/callback`).

2. **Install Dependencies**:
   ```bash
   npm run setup
   ```

3. **Run in Development** (or double-click `YouTube Tool.lnk` on Desktop):
   ```bash
   npm run dev
   ```
   - Web App: `http://localhost:5173`
   - API Server: `http://localhost:4000/api/v1`

4. **Test, Typecheck & Production Build**:
   ```bash
   npm test
   npm run typecheck
   npm run build
   ```
