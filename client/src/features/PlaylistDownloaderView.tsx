import { Download, ListVideo } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DestinationToggle } from '../components/ui/DestinationToggle';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Input } from '../components/ui/Input';
import { ResolutionSelect } from '../components/ui/ResolutionSelect';
import { VideoSelectionList } from '../components/ui/VideoSelectionList';
import { usePlaylistDownloader } from '../hooks/usePlaylistDownloader';

export function PlaylistDownloaderView() {
  const {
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
  } = usePlaylistDownloader();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em' }}>
          Playlist Downloader
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14.5, color: 'var(--text-secondary)' }}>
          Load any YouTube playlist, pick individual videos or all of them, and batch download at your chosen quality.
        </p>
      </header>

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadPlaylist();
          }}
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
        >
          <div style={{ flex: 1, minWidth: 260 }}>
            <Input
              icon={<ListVideo size={16} />}
              placeholder="Paste YouTube Playlist URL (?list=PL...) or Playlist ID"
              value={playlistInput}
              onChange={(e) => setPlaylistInput(e.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" size="lg" isLoading={isLoading}>
            Load Playlist
          </Button>
        </form>
        <div style={{ marginTop: error ? 12 : 0 }}>
          <ErrorBanner message={error} />
        </div>
      </Card>

      {videos.length > 0 ? (
        <Card style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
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
            <div>
              <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{playlistTitle}</h2>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
                {channelTitle} • {videos.length} videos
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <ResolutionSelect value={resolution} onChange={setResolution} />
              <DestinationToggle value={destination} onChange={setDestination} />
              <Button
                icon={<Download size={15} />}
                isLoading={isQueueing}
                disabled={selectedIds.size === 0}
                onClick={() => void downloadSelected()}
              >
                Download ({selectedIds.size})
              </Button>
            </div>
          </div>

          <VideoSelectionList
            videos={videos}
            selectedIds={selectedIds}
            onToggle={toggleVideo}
            onSelectAll={selectAll}
            onClearSelection={clearSelection}
          />
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={<ListVideo size={24} />}
            title="Load a YouTube Playlist"
            description="Paste a playlist URL or PL... ID above, or click Download Playlist directly from the Channel Playlist Finder."
          />
        </Card>
      )}
    </div>
  );
}
