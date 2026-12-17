import { CheckSquare, Square } from 'lucide-react';
import { memo, useMemo, useState } from 'react';
import type { YouTubeVideoSummary } from '../../types/youtube';
import { Badge } from './Badge';
import { Button } from './Button';

interface VideoSelectionRowProps {
  video: YouTubeVideoSummary;
  isSelected: boolean;
  onToggle: (id: string) => void;
}

const ROW_HEIGHT = 76;
const VIEWPORT_HEIGHT = 440;
const OVERSCAN = 5;
const VIRTUALIZE_THRESHOLD = 100;

const VideoSelectionRow = memo(function VideoSelectionRow({
  video,
  isSelected,
  onToggle,
}: VideoSelectionRowProps) {
  return (
    <button
      type="button"
      onClick={() => onToggle(video.id)}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 12,
        width: '100%',
        height: ROW_HEIGHT - 8,
        padding: '10px 12px',
        borderRadius: 'var(--radius-md)',
        border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border-hairline)'}`,
        background: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface-secondary)',
        color: 'var(--text-primary)',
        textAlign: 'left',
        cursor: 'pointer',
        transition: 'background 0.14s ease, border-color 0.14s ease',
      }}
    >
      <span
        style={{
          color: isSelected ? 'var(--accent)' : 'var(--text-tertiary)',
          display: 'flex',
          flexShrink: 0,
        }}
      >
        {isSelected ? <CheckSquare size={18} /> : <Square size={18} />}
      </span>
      <img
        src={video.thumbnailUrl}
        alt={video.title}
        loading="lazy"
        style={{
          width: 84,
          height: 48,
          objectFit: 'cover',
          borderRadius: 8,
          flexShrink: 0,
          background: '#000',
        }}
      />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            fontSize: 13.5,
            fontWeight: 600,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {video.title}
        </div>
        <div
          style={{
            fontSize: 12,
            color: 'var(--text-secondary)',
            marginTop: 2,
            display: 'flex',
            gap: 10,
          }}
        >
          <span>{video.channelTitle}</span>
          {video.durationLabel && (
            <span className="tabular-nums">{video.durationLabel}</span>
          )}
        </div>
      </div>
    </button>
  );
});

interface VideoSelectionListProps {
  videos: YouTubeVideoSummary[];
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
}

/**
 * Shared selectable video list used by both Playlist Downloader and Channel Downloader.
 * Automatically window-virtualizes lists exceeding 100 items.
 */
export function VideoSelectionList({
  videos,
  selectedIds,
  onToggle,
  onSelectAll,
  onClearSelection,
}: VideoSelectionListProps) {
  const [scrollTop, setScrollTop] = useState(0);
  const shouldVirtualize = videos.length > VIRTUALIZE_THRESHOLD;

  const { visibleVideos, topPadding, bottomPadding } = useMemo(() => {
    if (!shouldVirtualize) {
      return {
        visibleVideos: videos,
        topPadding: 0,
        bottomPadding: 0,
      };
    }

    const startIndex = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
    const visibleCount = Math.ceil(VIEWPORT_HEIGHT / ROW_HEIGHT) + OVERSCAN * 2;
    const endIndex = Math.min(videos.length, startIndex + visibleCount);

    return {
      visibleVideos: videos.slice(startIndex, endIndex),
      topPadding: startIndex * ROW_HEIGHT,
      bottomPadding: Math.max(0, (videos.length - endIndex) * ROW_HEIGHT),
    };
  }, [shouldVirtualize, videos, scrollTop]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Badge tone="blue">
            {selectedIds.size} of {videos.length} selected
          </Badge>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button variant="secondary" size="sm" onClick={onSelectAll}>
            Select All
          </Button>
          <Button variant="ghost" size="sm" onClick={onClearSelection}>
            Clear
          </Button>
        </div>
      </div>

      <div
        onScroll={
          shouldVirtualize
            ? (e) => setScrollTop(e.currentTarget.scrollTop)
            : undefined
        }
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          maxHeight: VIEWPORT_HEIGHT,
          overflowY: 'auto',
          paddingRight: 4,
        }}
      >
        {topPadding > 0 && <div style={{ height: topPadding, flexShrink: 0 }} />}
        {visibleVideos.map((video) => (
          <VideoSelectionRow
            key={video.id}
            video={video}
            isSelected={selectedIds.has(video.id)}
            onToggle={onToggle}
          />
        ))}
        {bottomPadding > 0 && (
          <div style={{ height: bottomPadding, flexShrink: 0 }} />
        )}
      </div>
    </div>
  );
}
