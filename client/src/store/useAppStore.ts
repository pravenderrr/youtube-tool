import { create } from 'zustand';
import {
  setRuntimeAuthToken,
  setRuntimeYouTubeApiKey,
} from '../services/api/apiClient';
import { authApi, type AuthUser } from '../services/api/authApi';
import { driveApi } from '../services/api/driveApi';
import { youtubeApi } from '../services/api/youtubeApi';
import type {
  DownloadDestination,
  DownloadJob,
  GoogleDriveStatus,
  ServerHealth,
  VideoResolution,
} from '../types/youtube';

export type ActiveTab =
  | 'playlist-finder'
  | 'video-downloader'
  | 'playlist-downloader'
  | 'channel-downloader'
  | 'downloads'
  | 'settings';

export type ThemeMode = 'light' | 'dark';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'error';
}

const STORAGE_KEY = 'youtube_tool_prefs_v1';
const AUTH_STORAGE_KEY = 'youtube_tool_auth_v1';

interface StoredPrefs {
  theme: ThemeMode;
  youtubeApiKey: string;
  defaultResolution: VideoResolution;
  defaultDestination: DownloadDestination;
}

function loadPrefs(): StoredPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
      const key = parsed.youtubeApiKey ?? '';
      setRuntimeYouTubeApiKey(key);
      return {
        theme: parsed.theme === 'dark' ? 'dark' : 'light',
        youtubeApiKey: key,
        defaultResolution: parsed.defaultResolution ?? '1080p',
        defaultDestination: parsed.defaultDestination ?? 'local',
      };
    }
  } catch {
    // Ignore storage errors
  }
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  return {
    theme: prefersDark ? 'dark' : 'light',
    youtubeApiKey: '',
    defaultResolution: '1080p',
    defaultDestination: 'local',
  };
}

function loadAuth(): { token: string; user: AuthUser | null } {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { token?: string; user?: AuthUser };
      if (parsed.token && parsed.user) {
        setRuntimeAuthToken(parsed.token);
        return { token: parsed.token, user: parsed.user };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { token: '', user: null };
}

function savePrefs(prefs: StoredPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

const initialPrefs = loadPrefs();
const initialAuth = loadAuth();

interface AppState {
  // Auth
  authToken: string;
  currentUser: AuthUser | null;

  activeTab: ActiveTab;
  theme: ThemeMode;
  youtubeApiKey: string;
  defaultResolution: VideoResolution;
  defaultDestination: DownloadDestination;

  prefilledPlaylistUrl: string;
  prefilledChannelUrl: string;

  serverHealth: ServerHealth | null;
  driveStatus: GoogleDriveStatus;
  localFolderHandle: FileSystemDirectoryHandle | null;
  localFolderName: string;

  jobs: DownloadJob[];
  toasts: ToastMessage[];

  // Actions
  login: (email: string, password: string) => Promise<void>;
  logout: () => void;
  pickLocalFolder: () => Promise<void>;
  clearLocalFolder: () => void;

  setActiveTab: (tab: ActiveTab) => void;
  toggleTheme: () => void;
  setYouTubeApiKey: (key: string) => void;
  setDefaultResolution: (res: VideoResolution) => void;
  setDefaultDestination: (dest: DownloadDestination) => void;
  openPlaylistInDownloader: (playlistUrl: string) => void;
  openChannelInDownloader: (channelUrl: string) => void;

  setJobs: (jobs: DownloadJob[]) => void;
  upsertJob: (job: DownloadJob) => void;

  refreshSystemStatus: () => Promise<void>;
  connectGoogleDrive: () => Promise<void>;
  disconnectGoogleDrive: () => Promise<void>;

  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  authToken: initialAuth.token,
  currentUser: initialAuth.user,

  activeTab: 'playlist-finder',
  theme: initialPrefs.theme,
  youtubeApiKey: initialPrefs.youtubeApiKey,
  defaultResolution: initialPrefs.defaultResolution,
  defaultDestination: initialPrefs.defaultDestination,

  prefilledPlaylistUrl: '',
  prefilledChannelUrl: '',

  serverHealth: null,
  driveStatus: {
    configured: false,
    connected: false,
    folderName: 'YouTube Tool Downloads',
  },
  localFolderHandle: null,
  localFolderName: 'Browser Default Downloads',

  jobs: [],
  toasts: [],

  pickLocalFolder: async () => {
    const win = window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: string }) => Promise<FileSystemDirectoryHandle>;
    };
    if (!win.showDirectoryPicker) {
      get().addToast({
        tone: 'info',
        title: 'Browser Folder Picker Unavailable',
        description: 'Your browser will save files to your default Downloads folder.',
      });
      return;
    }
    try {
      const handle = await win.showDirectoryPicker({ mode: 'readwrite' });
      set({ localFolderHandle: handle, localFolderName: handle.name });
      get().addToast({
        tone: 'success',
        title: 'Local Save Folder Selected',
        description: `Files will save directly into "${handle.name}".`,
      });
    } catch {
      // User cancelled picker
    }
  },

  clearLocalFolder: () => {
    set({ localFolderHandle: null, localFolderName: 'Browser Default Downloads' });
  },

  login: async (email, password) => {
    const { token, user } = await authApi.login(email, password);
    setRuntimeAuthToken(token);
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ token, user }));
    set({ authToken: token, currentUser: user });
    await get().refreshSystemStatus();
  },

  logout: () => {
    setRuntimeAuthToken('');
    localStorage.removeItem(AUTH_STORAGE_KEY);
    set({ authToken: '', currentUser: null, jobs: [] });
  },

  setActiveTab: (activeTab) => set({ activeTab }),

  toggleTheme: () => {
    const next = get().theme === 'light' ? 'dark' : 'light';
    set({ theme: next });
    savePrefs({
      theme: next,
      youtubeApiKey: get().youtubeApiKey,
      defaultResolution: get().defaultResolution,
      defaultDestination: get().defaultDestination,
    });
  },

  setYouTubeApiKey: (youtubeApiKey) => {
    setRuntimeYouTubeApiKey(youtubeApiKey);
    set({ youtubeApiKey });
    savePrefs({
      theme: get().theme,
      youtubeApiKey,
      defaultResolution: get().defaultResolution,
      defaultDestination: get().defaultDestination,
    });
  },

  setDefaultResolution: (defaultResolution) => {
    set({ defaultResolution });
    savePrefs({
      theme: get().theme,
      youtubeApiKey: get().youtubeApiKey,
      defaultResolution,
      defaultDestination: get().defaultDestination,
    });
  },

  setDefaultDestination: (defaultDestination) => {
    set({ defaultDestination });
    savePrefs({
      theme: get().theme,
      youtubeApiKey: get().youtubeApiKey,
      defaultResolution: get().defaultResolution,
      defaultDestination,
    });
  },

  openPlaylistInDownloader: (playlistUrl) =>
    set({
      prefilledPlaylistUrl: playlistUrl,
      activeTab: 'playlist-downloader',
    }),

  openChannelInDownloader: (channelUrl) =>
    set({
      prefilledChannelUrl: channelUrl,
      activeTab: 'channel-downloader',
    }),

  setJobs: (jobs) => set({ jobs }),

  upsertJob: (job) =>
    set((state) => {
      const idx = state.jobs.findIndex((j) => j.id === job.id);
      if (idx === -1) {
        return { jobs: [job, ...state.jobs] };
      }
      const next = [...state.jobs];
      next[idx] = job;
      return { jobs: next };
    }),

  refreshSystemStatus: async () => {
    try {
      const health = await youtubeApi.getHealth();
      set({ serverHealth: health });
      if (get().authToken) {
        const drive = await driveApi.getStatus();
        set({ driveStatus: drive });
      }
    } catch {
      // Backend might be starting up or session expired
    }
  },

  connectGoogleDrive: async () => {
    try {
      const { url } = await driveApi.getAuthUrl();
      const width = 520;
      const height = 640;
      const left = Math.round(window.screenX + (window.outerWidth - width) / 2);
      const top = Math.round(window.screenY + (window.outerHeight - height) / 2);
      const popup = window.open(
        url,
        'google_drive_auth',
        `width=${width},height=${height},left=${left},top=${top},popup=yes`
      );

      if (!popup) {
        window.location.href = url;
        return;
      }

      const onMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        const data = event.data as { type?: string; success?: boolean } | null;
        if (data?.type === 'drive_connected' && data.success) {
          window.removeEventListener('message', onMessage);
          void get().refreshSystemStatus();
          get().addToast({
            tone: 'success',
            title: 'Google Drive Connected',
            description: 'You can now save and access files in Google Drive.',
          });
        }
      };
      window.addEventListener('message', onMessage);
    } catch (error) {
      get().setActiveTab('settings');
      get().addToast({
        tone: 'info',
        title: 'Google Drive Setup Required',
        description:
          error instanceof Error
            ? error.message
            : 'Enter your Google OAuth Client ID & Secret in Settings.',
      });
    }
  },

  disconnectGoogleDrive: async () => {
    try {
      const status = await driveApi.disconnect();
      set({ driveStatus: status, defaultDestination: 'local' });
      get().addToast({
        tone: 'info',
        title: 'Google Drive Disconnected',
        description: 'Downloads will now save to your local disk.',
      });
    } catch (error) {
      get().addToast({
        tone: 'error',
        title: 'Failed to Disconnect',
        description: error instanceof Error ? error.message : 'Unknown error',
      });
    }
  },

  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 5000);
  },

  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),
}));
