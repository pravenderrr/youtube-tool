import { useEffect } from 'react';
import { downloadApi } from '../services/api/downloadApi';
import { useAppStore } from '../store/useAppStore';
import type { DownloadJob } from '../types/youtube';

const INITIAL_RETRY_MS = 1000;
const MAX_RETRY_MS = 30000;

/**
 * Subscribes to real-time download queue updates via Server-Sent Events
 * with exponential backoff reconnection and full state resync on reconnect.
 */
export function useDownloadStream(): void {
  const setJobs = useAppStore((s) => s.setJobs);
  const upsertJob = useAppStore((s) => s.upsertJob);
  const refreshSystemStatus = useAppStore((s) => s.refreshSystemStatus);
  const addToast = useAppStore((s) => s.addToast);

  useEffect(() => {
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

    let isUnmounted = false;
    let attempt = 0;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let eventSource: EventSource | null = null;
    let hasDisconnected = false;

    const connect = () => {
      if (isUnmounted) return;
      eventSource = new EventSource(downloadApi.getEventsUrl());

      eventSource.onopen = () => {
        attempt = 0;
        if (hasDisconnected) {
          hasDisconnected = false;
          void downloadApi
            .listJobs()
            .then((jobs) => {
              if (!isUnmounted) setJobs(jobs);
            })
            .catch(() => {
              // Snapshot listener will still sync
            });
        }
      };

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

      eventSource.onerror = () => {
        hasDisconnected = true;
        eventSource?.close();
        eventSource = null;

        if (isUnmounted) return;
        const delay = Math.min(MAX_RETRY_MS, INITIAL_RETRY_MS * Math.pow(2, attempt));
        attempt += 1;
        reconnectTimer = setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      isUnmounted = true;
      if (reconnectTimer !== null) {
        clearTimeout(reconnectTimer);
      }
      eventSource?.close();
    };
  }, [setJobs, upsertJob, refreshSystemStatus, addToast]);
}
