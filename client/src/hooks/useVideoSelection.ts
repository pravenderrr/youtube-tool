import { useCallback, useState } from 'react';

/**
 * Shared multi-select state & callbacks for playlist and channel video lists.
 */
export function useVideoSelection() {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleVideo = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selectAllFrom = useCallback((ids: string[]) => {
    setSelectedIds(new Set(ids));
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  return {
    selectedIds,
    toggleVideo,
    selectAllFrom,
    clearSelection,
  };
}
