import {
  ClipboardPaste,
  Download,
  Link2,
  ListVideo,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DestinationToggle } from '../components/ui/DestinationToggle';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Input } from '../components/ui/Input';
import { ResolutionSelect } from '../components/ui/ResolutionSelect';
import { VideoSelectionList } from '../components/ui/VideoSelectionList';
import { useUnifiedDownloader } from '../hooks/useUnifiedDownloader';
import { detectYouTubeUrl } from '../utils/detectYouTubeUrl';

export function UnifiedDownloaderView() {
  const {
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
  } = useUnifiedDownloader();

  async function handlePasteClick() {
    try {
      const text = (await navigator.clipboard.readText()).trim();
      if (text) {
        setUrlInput(text);
        if (detectYouTubeUrl(text)) {
          void resolveUrl({ overrideUrl: text });
        }
      }
    } catch {
      // Clipboard permission denied — user can paste manually
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h1
          style={{
            margin: 0,
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: '-0.025em',
          }}
        >
          Downloader
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14.5, color: 'var(--text-secondary)' }}>
          Paste any YouTube video, Short, playlist, or channel link — the type is
          detected automatically.
        </p>
      </header>

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void resolveUrl();
          }}
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <div style={{ flex: 1, minWidth: 260, position: 'relative' }}>
            <Input
              icon={<Link2 size={16} />}
              placeholder="Paste YouTube video, Short, playlist, or channel URL / @handle"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              onPaste={(e) => {
                const pasted = e.clipboardData.getData('text').trim();
                if (pasted && detectYouTubeUrl(pasted)) {
                  e.preventDefault();
                  setUrlInput(pasted);
                  void resolveUrl({ overrideUrl: pasted });
                }
              }}
              style={{ paddingRight: detectedBadge ? 132 : 40 }}
            />
            {detectedBadge && (
              <span
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  pointerEvents: 'none',
                }}
              >
                <Badge tone={detectedBadge.tone}>{detectedBadge.label}</Badge>
              </span>
            )}
          </div>

          {urlInput ? (
            <Button
              type="button"
              variant="ghost"
              size="lg"
              icon={<X size={16} />}
              onClick={clearInput}
              title="Clear URL"
            >
              Clear
            </Button>
          ) : (
            <Button
              type="button"
              variant="secondary"
              size="lg"
              icon={<ClipboardPaste size={15} />}
              onClick={() => void handlePasteClick()}
            >
              Paste
            </Button>
          )}

          <Button type="submit" size="lg" isLoading={isLoading}>
            Fetch
          </Button>
        </form>

        <div style={{ marginTop: error ? 12 : 0 }}>
          <ErrorBanner message={error} />
        </div>
      </Card>

      {/* Single Video Mode */}
      {resolved?.detectedKind === 'video' && (
        <Card style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {resolved.hasPlaylist && resolved.playlistId && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                fontSize: 13,
                fontWeight: 500,
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ListVideo size={16} />
                This video is part of a playlist.
              </span>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void resolveUrl({ forceKind: 'playlist' })}
              >
                Load full playlist instead
              </Button>
            </div>
          )}

          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
            <img
              src={resolved.video.thumbnailUrl}
              alt={resolved.video.title}
              style={{
                width: 280,
                maxWidth: '100%',
                aspectRatio: '16 / 9',
                objectFit: 'cover',
                borderRadius: 12,
                background: '#000',
              }}
            />
            <div
              style={{
                flex: 1,
                minWidth: 240,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Badge tone="neutral">{resolved.video.channelTitle}</Badge>
                {resolved.video.durationLabel && (
                  <Badge tone="blue">{resolved.video.durationLabel}</Badge>
                )}
              </div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>
                {resolved.video.title}
              </h2>
              <p
                style={{
                  margin: 0,
                  fontSize: 13,
                  color: 'var(--text-secondary)',
                  display: '-webkit-box',
                  WebkitLineClamp: 3,
                  WebkitBoxOrient: 'vertical',
                  overflow: 'hidden',
                }}
              >
                {resolved.video.description || 'No description available.'}
              </p>
            </div>
          </div>

          <div
            style={{
              borderTop: '1px solid var(--border-hairline)',
              paddingTop: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <ResolutionSelect
                value={resolution}
                onChange={setResolution}
                options={resolved.video.availableResolutions}
              />
              <DestinationToggle value={destination} onChange={setDestination} />
            </div>

            <Button
              size="lg"
              icon={<Download size={16} />}
              isLoading={isQueueing}
              onClick={() => void startDownload()}
            >
              Download Video
            </Button>
          </div>
        </Card>
      )}

      {/* Playlist or Channel Mode */}
      {(resolved?.detectedKind === 'playlist' ||
        resolved?.detectedKind === 'channel') && (
        <Card style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {forcedPlaylistFromVideo && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 'var(--radius-md)',
                background: 'var(--bg-surface-secondary)',
                fontSize: 13,
              }}
            >
              <span>Showing the full playlist from your video link.</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void resolveUrl({ forceKind: 'video' })}
              >
                Switch back to single video
              </Button>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              paddingBottom: 14,
              borderBottom: '1px solid var(--border-hairline)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              {resolved.detectedKind === 'channel' &&
                resolved.channel.thumbnailUrl && (
                  <img
                    src={resolved.channel.thumbnailUrl}
                    alt={resolved.channel.title}
                    style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      objectFit: 'cover',
                    }}
                  />
                )}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                    {resolved.detectedKind === 'playlist'
                      ? resolved.playlist.title
                      : resolved.channel.title}
                  </h2>
                  <Badge tone={resolved.detectedKind === 'playlist' ? 'green' : 'blue'}>
                    {resolved.detectedKind === 'playlist' ? 'Playlist' : 'Channel'}
                  </Badge>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
                  {resolved.detectedKind === 'playlist'
                    ? `${resolved.playlist.channelTitle} • ${resolved.items.length} loaded`
                    : `${resolved.items.length} uploads loaded`}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <ResolutionSelect value={resolution} onChange={setResolution} />
              <DestinationToggle value={destination} onChange={setDestination} />
              <Button
                icon={<Download size={15} />}
                isLoading={isQueueing}
                disabled={selectedIds.size === 0}
                onClick={() => void startDownload()}
              >
                Download ({selectedIds.size})
              </Button>
            </div>
          </div>

          <div style={{ maxWidth: 340 }}>
            <Input
              icon={<Search size={15} />}
              placeholder="Filter videos by title..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
          </div>

          <VideoSelectionList
            videos={filteredItems}
            selectedIds={selectedIds}
            onToggle={toggleVideo}
            onSelectAll={selectAllFiltered}
            onClearSelection={clearSelection}
          />

          {resolved.nextPageToken && (
            <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 4 }}>
              <Button
                variant="secondary"
                isLoading={isLoadingMore}
                onClick={() => void loadMore()}
              >
                Load More Videos
              </Button>
            </div>
          )}
        </Card>
      )}

      {!resolved && !isLoading && (
        <Card>
          <EmptyState
            icon={<Sparkles size={24} />}
            title="Auto-Detecting YouTube Downloader"
            description="Paste any YouTube video, Short, playlist, or channel URL above to inspect quality options, select tracks, and download locally or to Google Drive."
          />
        </Card>
      )}
    </div>
  );
}
