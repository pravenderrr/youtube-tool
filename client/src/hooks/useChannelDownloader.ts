import { useEffect, useMemo, useState } from 'react';
import { downloadApi } from '../services/api/downloadApi';
import { youtubeApi } from '../services/api/youtubeApi';
import { useAppStore } from '../store/useAppStore';
import type {
  DownloadDestination,
  VideoResolution,
  YouTubeChannelInfo,
  YouTubeVideoSummary,
} from '../types/youtube';

export function useChannelDownloader() {
  const defaultResolution = useAppStore((s) => s.defaultResolution);
  const defaultDestination = useAppStore((s) => s.defaultDestination);
  const prefilledChannelUrl = useAppStore((s) => s.prefilledChannelUrl);
  const addToast = useAppStore((s) => s.addToast);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const [channelInput, setChannelInput] = useState(prefilledChannelUrl);
  const [filterText, setFilterText] = useState('');
  const [limit, setLimit] = useState(50);
  const [channel, setChannel] = useState<YouTubeChannelInfo | null>(null);
  const [videos, setVideos] = useState<YouTubeVideoSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [resolution, setResolution] = useState<VideoResolution>(defaultResolution);
  const [destination, setDestination] =
    useState<DownloadDestination>(defaultDestination);
  const [isLoading, setIsLoading] = useState(false);
  const [isQueueing, setIsQueueing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledChannelUrl) {
      setChannelInput(prefilledChannelUrl);
      void loadChannel(prefilledChannelUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefilledChannelUrl]);

  const filteredVideos = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return videos;
    return videos.filter((v) => v.title.toLowerCase().includes(q));
  }, [videos, filterText]);

  async function loadChannel(overrideInput?: string): Promise<void> {
    const target = (overrideInput ?? channelInput).trim();
    if (!target) {
      setError('Enter a YouTube channel ID, @handle, or URL.');
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      const data = await youtubeApi.getChannelVideos(target, limit);
      setChannel(data.channel);
      setVideos(data.videos);
      setSelectedIds(new Set(data.videos.map((v) => v.id)));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load channel videos.'
      );
      setChannel(null);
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
    setSelectedIds(new Set(filteredVideos.map((v) => v.id)));
  }

  function clearSelection(): void {
    setSelectedIds(new Set());
  }

  async function downloadChannelVideos(): Promise<void> {
    if (selectedIds.size === 0) {
      setError('Select at least one video to download.');
      return;
    }

    setIsQueueing(true);
    setError(null);

    try {
      const res = await downloadApi.enqueueChannel({
        channelUrlOrId: channelInput.trim(),
        resolution,
        destination,
        videoIds: Array.from(selectedIds),
        limit,
      });

      addToast({
        tone: 'success',
        title: `Queued ${res.queuedCount} Channel Videos`,
        description: `Channel: ${res.channelTitle}`,
      });
      setActiveTab('downloads');
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Failed to queue channel downloads.';
      setError(message);
      addToast({ tone: 'error', title: 'Queue Error', description: message });
    } finally {
      setIsQueueing(false);
    }
  }

  return {
    channelInput,
    setChannelInput,
    filterText,
    setFilterText,
    limit,
    setLimit,
    channel,
    videos,
    filteredVideos,
    selectedIds,
    resolution,
    setResolution,
    destination,
    setDestination,
    isLoading,
    isQueueing,
    error,
    loadChannel,
    toggleVideo,
    selectAll,
    clearSelection,
    downloadChannelVideos,
  };
}
