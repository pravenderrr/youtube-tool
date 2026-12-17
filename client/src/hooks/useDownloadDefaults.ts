import { useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '../store/useAppStore';
import type { DownloadDestination, VideoResolution } from '../types/youtube';

/**
 * Provides local resolution & destination state synced with store defaults.
 */
export function useDownloadDefaults() {
  const { defaultResolution, defaultDestination } = useAppStore(
    useShallow((s) => ({
      defaultResolution: s.defaultResolution,
      defaultDestination: s.defaultDestination,
    }))
  );

  const [resolution, setResolution] = useState<VideoResolution>(defaultResolution);
  const [destination, setDestination] =
    useState<DownloadDestination>(defaultDestination);

  useEffect(() => {
    setResolution(defaultResolution);
  }, [defaultResolution]);

  useEffect(() => {
    setDestination(defaultDestination);
  }, [defaultDestination]);

  return {
    resolution,
    setResolution,
    destination,
    setDestination,
  };
}
