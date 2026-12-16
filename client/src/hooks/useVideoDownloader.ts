import { useState } from 'react';
import { downloadApi } from '../services/api/downloadApi';
import { youtubeApi } from '../services/api/youtubeApi';
import { useAppStore } from '../store/useAppStore';
import type {
  DownloadDestination,
  VideoResolution,
  YouTubeVideoSummary,
} from '../types/youtube';

export function useVideoDownloader() {
  const defaultResolution = useAppStore((s) => s.defaultResolution);
  const defaultDestination = useAppStore((s) => s.defaultDestination);
  const addToast = useAppStore((s) => s.addToast);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [videoUrl, setVideoUrl] = useState('');
  const [videoInfo, setVideoInfo] = useState<YouTubeVideoSummary | null>(null);
  const [resolution, setResolution] = useState<VideoResolution>(defaultResolution);
  const [destination, setDestination] =
    useState<DownloadDestination>(defaultDestination);
  const [isInspecting, setIsInspecting] = useState(false);
  const [isQueueing, setIsQueueing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function inspectVideo(overrideUrl?: string): Promise<void> {
    const target = (overrideUrl ?? videoUrl).trim();
    if (!target) {
      setError('Enter a YouTube video URL or 11-character video ID.');
      return;
    }

    setIsInspecting(true);
    setError(null);

    try {
      const info = await youtubeApi.getVideoInfo(target);
      setVideoInfo(info);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to inspect video.');
      setVideoInfo(null);
    } finally {
      setIsInspecting(false);
    }
  }

  async function startDownload(): Promise<void> {
    const targetUrl = videoInfo?.url ?? videoUrl.trim();
    if (!targetUrl) {
      setError('Enter a YouTube video URL first.');
      return;
    }

    setIsQueueing(true);
    setError(null);

    try {
      const job = await downloadApi.enqueueVideo({
        videoUrl: targetUrl,
        resolution,
        destination,
        title: videoInfo?.title,
        thumbnailUrl: videoInfo?.thumbnailUrl,
      });

      addToast({
        tone: 'success',
        title: 'Added to Download Queue',
        description: `${job.title} (${resolution.toUpperCase()})`,
      });
      setActiveTab('downloads');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to enqueue video download.';
      setError(message);
      addToast({ tone: 'error', title: 'Download Failed', description: message });
    } finally {
      setIsQueueing(false);
    }
  }

  return {
    videoUrl,
    setVideoUrl,
    videoInfo,
    resolution,
    setResolution,
    destination,
    setDestination,
    isInspecting,
    isQueueing,
    error,
    inspectVideo,
    startDownload,
  };
}
