import { create } from 'zustand';
import { getErrorMessage, setRuntimeYouTubeApiKey } from '../services/api/apiClient';
import { driveApi } from '../services/api/driveApi';
import { youtubeApi } from '../services/api/youtubeApi';
import type {
  DownloadDestination,
  DownloadJob,
  DownloadStatus,
  GoogleDriveStatus,
  ServerHealth,
  VideoResolution,
} from '../types/youtube';

export type ActiveTab =
  | 'downloader'
  | 'playlist-finder'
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
const ACTIVE_STATUSES = new Set<DownloadStatus>([
  'queued',
  'fetching_info',
  'downloading',
  'uploading_drive',
]);
const FINISHED_STATUSES = new Set<DownloadStatus>([
  'completed',
  'failed',
  'cancelled',
]);

const toastTimers = new Map<string, ReturnType<typeof setTimeout>>();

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

function savePrefs(prefs: StoredPrefs): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore
  }
}

function computeJobSummary(jobsById: Record<string, DownloadJob>, jobIds: string[]) {
  let activeJobCount = 0;
  let hasFinishedJobs = false;
  for (const id of jobIds) {
    const status = jobsById[id]?.status;
    if (!status) continue;
    if (ACTIVE_STATUSES.has(status)) activeJobCount += 1;
    if (FINISHED_STATUSES.has(status)) hasFinishedJobs = true;
  }
  return { activeJobCount, hasFinishedJobs };
}

const initialPrefs = loadPrefs();

interface AppState {
  activeTab: ActiveTab;
  theme: ThemeMode;
  youtubeApiKey: string;
  defaultResolution: VideoResolution;
  defaultDestination: DownloadDestination;

  prefilledDownloadUrl: string;

  serverHealth: ServerHealth | null;
  driveStatus: GoogleDriveStatus;
  localFolderHandle: FileSystemDirectoryHandle | null;
  localFolderName: string;

  // Normalized download queue state to avoid unnecessary row/sidebar re-renders
  jobsById: Record<string, DownloadJob>;
  jobIds: string[];
  activeJobCount: number;
  hasFinishedJobs: boolean;

  toasts: ToastMessage[];

  pickLocalFolder: () => Promise<void>;
  clearLocalFolder: () => void;

  setActiveTab: (tab: ActiveTab) => void;
  toggleTheme: () => void;
  setYouTubeApiKey: (key: string) => void;
  setDefaultResolution: (res: VideoResolution) => void;
  setDefaultDestination: (dest: DownloadDestination) => void;
  openInDownloader: (url: string) => void;
  clearPrefilledDownloadUrl: () => void;

  setJobs: (jobs: DownloadJob[]) => void;
  upsertJob: (job: DownloadJob) => void;

  refreshSystemStatus: () => Promise<void>;
  connectGoogleDrive: () => Promise<void>;
  disconnectGoogleDrive: () => Promise<void>;

  addToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  activeTab: 'downloader',
  theme: initialPrefs.theme,
  youtubeApiKey: initialPrefs.youtubeApiKey,
  defaultResolution: initialPrefs.defaultResolution,
  defaultDestination: initialPrefs.defaultDestination,

  prefilledDownloadUrl: '',

  serverHealth: null,
  driveStatus: {
    configured: false,
    connected: false,
    folderName: 'YouTube Tool Downloads',
  },
  localFolderHandle: null,
  localFolderName: 'Browser Default Downloads',

  jobsById: {},
  jobIds: [],
  activeJobCount: 0,
  hasFinishedJobs: false,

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

  openInDownloader: (url) =>
    set({
      prefilledDownloadUrl: url,
      activeTab: 'downloader',
    }),

  clearPrefilledDownloadUrl: () => set({ prefilledDownloadUrl: '' }),

  setJobs: (jobs) => {
    const jobsById: Record<string, DownloadJob> = {};
    const jobIds: string[] = [];
    for (const job of jobs) {
      jobsById[job.id] = job;
      jobIds.push(job.id);
    }
    const { activeJobCount, hasFinishedJobs } = computeJobSummary(jobsById, jobIds);
    set({ jobsById, jobIds, activeJobCount, hasFinishedJobs });
  },

  upsertJob: (job) =>
    set((state) => {
      const prevJob = state.jobsById[job.id];
      const nextById = { ...state.jobsById, [job.id]: job };
      const nextIds = prevJob ? state.jobIds : [job.id, ...state.jobIds];

      if (prevJob && prevJob.status === job.status) {
        // High-frequency progress tick: only update jobsById[id], keeping jobIds & counts referentially identical
        return { jobsById: nextById };
      }

      const { activeJobCount, hasFinishedJobs } = computeJobSummary(nextById, nextIds);
      return {
        jobsById: nextById,
        jobIds: nextIds,
        activeJobCount,
        hasFinishedJobs,
      };
    }),

  refreshSystemStatus: async () => {
    try {
      const [health, drive] = await Promise.all([
        youtubeApi.getHealth(),
        driveApi.getStatus(),
      ]);
      set({ serverHealth: health, driveStatus: drive });
    } catch {
      // Backend might be starting up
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
        description: getErrorMessage(
          error,
          'Enter your Google OAuth Client ID & Secret in Settings.'
        ),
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
        description: getErrorMessage(error),
      });
    }
  },

  addToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
    const timer = setTimeout(() => {
      get().dismissToast(id);
    }, 5000);
    toastTimers.set(id, timer);
  },

  dismissToast: (id) => {
    const timer = toastTimers.get(id);
    if (timer) {
      clearTimeout(timer);
      toastTimers.delete(id);
    }
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },
}));
