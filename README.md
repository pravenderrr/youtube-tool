# YouTube Tool

An Apple-inspired YouTube utility suite for discovering channel playlists and downloading single videos, playlists, or entire channels locally or directly to Google Drive.

## Features

1. **Channel Playlist Finder** — Uses YouTube Data API v3 to resolve any channel (`UC...` ID, `@handle`, `/channel/...`, `/c/...`, `/user/...`) and list all public playlists with live filtering and one-click downloader handoff.
2. **Video Downloader** — Inspects any YouTube video and offers multiple resolution options (`Best Available`, `2160p`, `1440p`, `1080p`, `720p`, `480p`, `360p`, `Audio Only`).
3. **Playlist Downloader** — Loads playlist items with multi-select checkboxes, batch resolution selection, and concurrent queue processing.
4. **Channel Downloader** — Fetches a channel's uploads catalog with title filtering and batch download queueing.
5. **Google Drive Integration** — Optional OAuth 2.0 sign-in to automatically upload completed downloads to a dedicated `YouTube Tool Downloads` folder in your Google Drive.
6. **Live Download Queue** — Real-time Server-Sent Events (SSE) progress tracking, cancel/retry controls, and direct local file export or Google Drive links.

## Project Structure

```text
youtube-tool/
├── client/                 # React + TypeScript + Vite frontend
│   ├── src/
│   │   ├── components/     # Modular Apple-style UI primitives & layout
│   │   ├── config/         # Frontend environment configuration
│   │   ├── features/       # Feature views (Finder, Downloaders, Queue, Settings)
│   │   ├── hooks/          # Business logic & side-effect hooks
│   │   ├── services/api/   # Typed REST & SSE API clients
│   │   ├── store/          # Zustand global state management
│   │   ├── styles/         # Apple HIG-inspired design system (Light & Dark)
│   │   └── types/          # Frontend TypeScript interfaces
├── server/                 # Express + TypeScript backend API
│   ├── src/
│   │   ├── config/         # Zod-validated environment configuration
│   │   ├── controllers/    # HTTP request/response handlers
│   │   ├── middleware/     # Central error & 404 handling
│   │   ├── routes/v1/      # Versioned scalable API router (/api/v1)
│   │   ├── services/       # Pure business logic (YouTube, Downloads, Drive)
│   │   ├── types/          # Backend TypeScript interfaces
│   │   └── utils/          # URL parsers, file helpers, AppError, logger
├── docs/
│   └── ARCHITECTURE.md     # Detailed architecture & API reference
└── .env.example            # Environment variable template
```

## Setup & Running

1. **Configure Environment Variables**:
   Copy `.env.example` to `server/.env` and fill in your credentials:
   - `YOUTUBE_API_KEY`: YouTube Data API v3 key from Google Cloud Console (can also be entered in the app's **Settings** page).
   - `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`: Optional OAuth 2.0 Web Application credentials for Google Drive sync (authorized redirect URI: `http://localhost:4000/api/v1/drive/callback`).

2. **Install Dependencies**:
   ```bash
   npm install
   npm --prefix server install
   npm --prefix client install
   ```

3. **Run in Development**:
   ```bash
   npm run dev
   ```
   - Web App: `http://localhost:5173`
   - API Server: `http://localhost:4000/api/v1`

4. **Typecheck & Production Build**:
   ```bash
   npm run typecheck
   npm run build
   ```
