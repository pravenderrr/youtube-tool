import { CheckSquare, Square } from 'lucide-react';
import type { YouTubeVideoSummary } from '../../types/youtube';
import { Badge } from './Badge';
import { Button } from './Button';

interface VideoSelectionListProps {
  videos: YouTubeVideoSummary[];
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClearSelection: () => void;
}

/**
 * Shared selectable video list used by both Playlist Downloader and Channel Downloader.
 */
export function VideoSelectionList({
  videos,
  selectedIds,
  onToggle,
  onSelectAll,
  onClearSelection,
}: VideoSelectionListProps) {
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
        style={{
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
          maxHeight: 440,
          overflowY: 'auto',
          paddingRight: 4,
        }}
      >
        {videos.map((video) => {
          const isSelected = selectedIds.has(video.id);
          return (
            <button
              key={video.id}
              type="button"
              onClick={() => onToggle(video.id)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 12px',
                borderRadius: 'var(--radius-md)',
                border: `1px solid ${isSelected ? 'var(--accent)' : 'var(--border-hairline)'}`,
                background: isSelected ? 'var(--accent-soft)' : 'var(--bg-surface-secondary)',
                color: 'var(--text-primary)',
                textAlign: 'left',
                cursor: 'pointer',
                transition: 'all 0.14s ease',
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
        })}
      </div>
    </div>
  );
}
