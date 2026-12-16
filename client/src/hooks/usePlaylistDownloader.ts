import { useEffect, useState } from 'react';
import { downloadApi } from '../services/api/downloadApi';
import { youtubeApi } from '../services/api/youtubeApi';
import { useAppStore } from '../store/useAppStore';
import type {
  DownloadDestination,
  VideoResolution,
  YouTubeVideoSummary,
} from '../types/youtube';

export function usePlaylistDownloader() {
  const defaultResolution = useAppStore((s) => s.defaultResolution);
  const defaultDestination = useAppStore((s) => s.defaultDestination);
  const prefilledPlaylistUrl = useAppStore((s) => s.prefilledPlaylistUrl);
  const addToast = useAppStore((s) => s.addToast);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [playlistInput, setPlaylistInput] = useState(prefilledPlaylistUrl);
  const [playlistTitle, setPlaylistTitle] = useState('');
  const [channelTitle, setChannelTitle] = useState('');
  const [videos, setVideos] = useState<YouTubeVideoSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [resolution, setResolution] = useState<VideoResolution>(defaultResolution);
  const [destination, setDestination] =
    useState<DownloadDestination>(defaultDestination);
  const [isLoading, setIsLoading] = useState(false);
  const [isQueueing, setIsQueueing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledPlaylistUrl) {
      setPlaylistInput(prefilledPlaylistUrl);
      void loadPlaylist(prefilledPlaylistUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefilledPlaylistUrl]);

  async function loadPlaylist(overrideInput?: string): Promise<void> {
    const target = (overrideInput ?? playlistInput).trim();
    if (!target) {
      setError('Enter a YouTube playlist URL or ID.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const data = await youtubeApi.getPlaylistVideos(target);
      setPlaylistTitle(data.playlistTitle);
      setChannelTitle(data.channelTitle);
      setVideos(data.videos);
      setSelectedIds(new Set(data.videos.map((v) => v.id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load playlist.');
      setVideos([]);
      setSelectedIds(new Set());
    } finally {
      setIsLoading(false);
    }
  }

  function toggleVideo(id: string): void {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function selectAll(): void {
    setSelectedIds(new Set(videos.map((v) => v.id)));
  }

  function clearSelection(): void {
    setSelectedIds(new Set());
  }

  async function downloadSelected(): Promise<void> {
    if (selectedIds.size === 0) {
      setError('Select at least one video to download.');
      return;
    }

    setIsQueueing(true);
    setError(null);

    try {
      const res = await downloadApi.enqueuePlaylist({
        playlistUrlOrId: playlistInput.trim(),
        resolution,
        destination,
        videoIds: Array.from(selectedIds),
      });

      addToast({
        tone: 'success',
        title: `Queued ${res.queuedCount} Videos`,
        description: `Playlist: ${res.playlistTitle}`,
      });
      setActiveTab('downloads');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to queue playlist downloads.';
      setError(message);
      addToast({ tone: 'error', title: 'Queue Error', description: message });
    } finally {
      setIsQueueing(false);
    }
  }

  return {
    playlistInput,
    setPlaylistInput,
    playlistTitle,
    channelTitle,
    videos,
    selectedIds,
    resolution,
    setResolution,
    destination,
    setDestination,
    isLoading,
    isQueueing,
    error,
    loadPlaylist,
    toggleVideo,
    selectAll,
    clearSelection,
    downloadSelected,
  };
}
