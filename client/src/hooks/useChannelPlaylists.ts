import { useEffect, useMemo, useRef, useState } from 'react';
import { getErrorMessage, isAbortError } from '../services/api/apiClient';
import { youtubeApi } from '../services/api/youtubeApi';
import type { YouTubeChannelInfo, YouTubePlaylist } from '../types/youtube';

export function useChannelPlaylists() {
  const [channelInput, setChannelInput] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [channel, setChannel] = useState<YouTubeChannelInfo | null>(null);
  const [playlists, setPlaylists] = useState<YouTubePlaylist[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const filteredPlaylists = useMemo(() => {
    const term = searchFilter.trim().toLowerCase();
    if (!term) return playlists;
    return playlists.filter(
      (p) =>
        p.title.toLowerCase().includes(term) ||
        p.description.toLowerCase().includes(term)
    );
  }, [playlists, searchFilter]);

  async function findPlaylists(overrideInput?: string): Promise<void> {
    const target = (overrideInput ?? channelInput).trim();
    if (!target) {
      setError('Enter a YouTube channel ID or URL.');
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);

    try {
      const result = await youtubeApi.findChannelPlaylists(target, controller.signal);
      setChannel(result.channel);
      setPlaylists(result.playlists);
    } catch (err) {
      if (isAbortError(err)) return;
      setError(getErrorMessage(err, 'Failed to fetch channel playlists.'));
      setChannel(null);
      setPlaylists([]);
    } finally {
      if (abortRef.current === controller) {
        setIsLoading(false);
      }
    }
  }

  return {
    channelInput,
    setChannelInput,
    searchFilter,
    setSearchFilter,
    channel,
    playlists,
    filteredPlaylists,
    isLoading,
    error,
    findPlaylists,
  };
}
