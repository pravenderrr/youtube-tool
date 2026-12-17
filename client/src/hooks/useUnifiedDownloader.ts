import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getErrorMessage, isAbortError } from '../services/api/apiClient';
import { downloadApi } from '../services/api/downloadApi';
import { youtubeApi } from '../services/api/youtubeApi';
import { useAppStore } from '../store/useAppStore';
import type { YouTubeResolveResponse, YouTubeVideoSummary } from '../types/youtube';
import { detectYouTubeUrl } from '../utils/detectYouTubeUrl';
import { useDownloadDefaults } from './useDownloadDefaults';
import { useVideoSelection } from './useVideoSelection';

export function useUnifiedDownloader() {
  const prefilledDownloadUrl = useAppStore((s) => s.prefilledDownloadUrl);
  const clearPrefilledDownloadUrl = useAppStore((s) => s.clearPrefilledDownloadUrl);
  const addToast = useAppStore((s) => s.addToast);
  const setActiveTab = useAppStore((s) => s.setActiveTab);

  const { resolution, setResolution, destination, setDestination } =
    useDownloadDefaults();
  const { selectedIds, toggleVideo, selectAllFrom, clearSelection } =
    useVideoSelection();

  const [urlInput, setUrlInput] = useState('');
  const [filterText, setFilterText] = useState('');
  const [resolved, setResolved] = useState<YouTubeResolveResponse | null>(null);
  const [forcedPlaylistFromVideo, setForcedPlaylistFromVideo] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [isQueueing, setIsQueueing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
    };
  }, []);

  const detectedBadge = useMemo(() => detectYouTubeUrl(urlInput), [urlInput]);

  const collectionItems: YouTubeVideoSummary[] = useMemo(() => {
    if (!resolved || resolved.detectedKind === 'video') return [];
    return resolved.items;
  }, [resolved]);

  const filteredItems = useMemo(() => {
    const q = filterText.trim().toLowerCase();
    if (!q) return collectionItems;
    return collectionItems.filter((v) => v.title.toLowerCase().includes(q));
  }, [collectionItems, filterText]);

  const resolveUrl = useCallback(
    async (opts?: {
      overrideUrl?: string;
      forceKind?: 'video' | 'playlist';
      refresh?: boolean;
    }) => {
      const target = (opts?.overrideUrl ?? urlInput).trim();
      if (!target) {
        setError('Paste any YouTube video, Short, playlist, or channel URL.');
        return;
      }

      abortRef.current?.abort();
      loadMoreAbortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setIsLoading(true);
      setError(null);
      setFilterText('');

      try {
        const data = await youtubeApi.resolveYouTubeUrl(
          {
            url: target,
            forceKind: opts?.forceKind,
            refresh: opts?.refresh,
          },
          controller.signal
        );

        setResolved(data);
        setForcedPlaylistFromVideo(
          opts?.forceKind === 'playlist' && data.detectedKind === 'playlist'
        );

        if (data.detectedKind !== 'video') {
          selectAllFrom(data.items.map((v) => v.id));
        } else {
          clearSelection();
        }
      } catch (err) {
        if (isAbortError(err)) return;
        setError(getErrorMessage(err, 'Unable to resolve YouTube URL.'));
        setResolved(null);
        clearSelection();
      } finally {
        if (abortRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [urlInput, selectAllFrom, clearSelection]
  );

  useEffect(() => {
    if (prefilledDownloadUrl) {
      setUrlInput(prefilledDownloadUrl);
      clearPrefilledDownloadUrl();
      void resolveUrl({ overrideUrl: prefilledDownloadUrl });
    }
  }, [prefilledDownloadUrl, clearPrefilledDownloadUrl, resolveUrl]);

  const loadMore = useCallback(async () => {
    if (
      !resolved ||
      resolved.detectedKind === 'video' ||
      !resolved.nextPageToken
    ) {
      return;
    }

    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;

    setIsLoadingMore(true);
    setError(null);

    try {
      const next = await youtubeApi.resolveYouTubeUrl(
        {
          url: urlInput.trim(),
          forceKind: forcedPlaylistFromVideo ? 'playlist' : undefined,
          pageToken: resolved.nextPageToken,
        },
        controller.signal
      );

      if (next.detectedKind === 'playlist' && resolved.detectedKind === 'playlist') {
        const merged = [...resolved.items, ...next.items];
        setResolved({
          ...resolved,
          items: merged,
          nextPageToken: next.nextPageToken,
        });
        selectAllFrom([
          ...Array.from(selectedIds),
          ...next.items.map((v) => v.id),
        ]);
      } else if (next.detectedKind === 'channel' && resolved.detectedKind === 'channel') {
        const merged = [...resolved.items, ...next.items];
        setResolved({
          ...resolved,
          items: merged,
          nextPageToken: next.nextPageToken,
        });
        selectAllFrom([
          ...Array.from(selectedIds),
          ...next.items.map((v) => v.id),
        ]);
      }
    } catch (err) {
      if (isAbortError(err)) return;
      setError(getErrorMessage(err, 'Failed to load more items.'));
    } finally {
      if (loadMoreAbortRef.current === controller) {
        setIsLoadingMore(false);
      }
    }
  }, [resolved, urlInput, forcedPlaylistFromVideo, selectedIds, selectAllFrom]);

  const selectAllFiltered = useCallback(() => {
    selectAllFrom(filteredItems.map((v) => v.id));
  }, [filteredItems, selectAllFrom]);

  const clearInput = useCallback(() => {
    abortRef.current?.abort();
    loadMoreAbortRef.current?.abort();
    setUrlInput('');
    setResolved(null);
    setError(null);
    setFilterText('');
    setForcedPlaylistFromVideo(false);
    clearSelection();
  }, [clearSelection]);

  const startDownload = useCallback(async () => {
    if (!resolved) return;

    setIsQueueing(true);
    setError(null);

    try {
      if (resolved.detectedKind === 'video') {
        const job = await downloadApi.enqueueVideo({
          videoUrl: resolved.video.url,
          resolution,
          destination,
          title: resolved.video.title,
          thumbnailUrl: resolved.video.thumbnailUrl,
        });
        addToast({
          tone: 'success',
          title: 'Added to Download Queue',
          description: `${job.title} (${resolution.toUpperCase()})`,
        });
        setActiveTab('downloads');
        return;
      }

      if (selectedIds.size === 0) {
        setError('Select at least one video to download.');
        return;
      }

      if (resolved.detectedKind === 'playlist') {
        const res = await downloadApi.enqueuePlaylist({
          playlistUrlOrId: resolved.playlist.id,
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
        return;
      }

      const res = await downloadApi.enqueueChannel({
        channelUrlOrId: resolved.channel.id,
        resolution,
        destination,
        videoIds: Array.from(selectedIds),
        limit: Math.max(100, resolved.items.length),
      });
      addToast({
        tone: 'success',
        title: `Queued ${res.queuedCount} Channel Videos`,
        description: `Channel: ${res.channelTitle}`,
      });
      setActiveTab('downloads');
    } catch (err) {
      const message = getErrorMessage(err, 'Failed to enqueue download.');
      setError(message);
      addToast({ tone: 'error', title: 'Download Failed', description: message });
    } finally {
      setIsQueueing(false);
    }
  }, [resolved, resolution, destination, selectedIds, addToast, setActiveTab]);

  return {
    urlInput,
    setUrlInput,
    filterText,
    setFilterText,
    detectedBadge,
    resolved,
    forcedPlaylistFromVideo,
    filteredItems,
    selectedIds,
    resolution,
    setResolution,
    destination,
    setDestination,
    isLoading,
    isLoadingMore,
    isQueueing,
    error,
    resolveUrl,
    loadMore,
    toggleVideo,
    selectAllFiltered,
    clearSelection,
    clearInput,
    startDownload,
  };
}
