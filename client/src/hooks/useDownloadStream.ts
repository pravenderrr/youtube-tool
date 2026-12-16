import { useEffect } from 'react';
import { downloadApi } from '../services/api/downloadApi';
import { useAppStore } from '../store/useAppStore';
import type { DownloadJob } from '../types/youtube';

/**
 * Subscribes to real-time download queue updates via Server-Sent Events
 * once authenticated, and syncs Google Drive OAuth callback query params.
 */
export function useDownloadStream(): void {
  const authToken = useAppStore((s) => s.authToken);
  const setJobs = useAppStore((s) => s.setJobs);
  const upsertJob = useAppStore((s) => s.upsertJob);
  const refreshSystemStatus = useAppStore((s) => s.refreshSystemStatus);
  const addToast = useAppStore((s) => s.addToast);

  useEffect(() => {
    if (!authToken) return;

    void refreshSystemStatus();

    const params = new URLSearchParams(window.location.search);
    if (params.get('drive_connected') === 'true') {
      addToast({
        tone: 'success',
        title: 'Google Drive Connected',
        description: 'You can now save and access files in Google Drive.',
      });
      window.history.replaceState({}, '', window.location.pathname);
    } else if (params.get('drive_error')) {
      addToast({
        tone: 'error',
        title: 'Google Drive Sign-In Cancelled',
        description: params.get('drive_error') ?? undefined,
      });
      window.history.replaceState({}, '', window.location.pathname);
    }

    const eventSource = new EventSource(downloadApi.getEventsUrl());

    eventSource.addEventListener('snapshot', (event) => {
      try {
        const list = JSON.parse((event as MessageEvent).data) as DownloadJob[];
        setJobs(list);
      } catch {
        // Ignore malformed snapshot
      }
    });

    eventSource.addEventListener('job_update', (event) => {
      try {
        const job = JSON.parse((event as MessageEvent).data) as DownloadJob;
        upsertJob(job);
      } catch {
        // Ignore malformed event
      }
    });

    return () => {
      eventSource.close();
    };
  }, [authToken, setJobs, upsertJob, refreshSystemStatus, addToast]);
}
