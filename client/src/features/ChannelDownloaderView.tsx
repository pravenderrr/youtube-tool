import { Download, Search, Tv } from 'lucide-react';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DestinationToggle } from '../components/ui/DestinationToggle';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Input } from '../components/ui/Input';
import { ResolutionSelect } from '../components/ui/ResolutionSelect';
import { VideoSelectionList } from '../components/ui/VideoSelectionList';
import { useChannelDownloader } from '../hooks/useChannelDownloader';

export function ChannelDownloaderView() {
  const {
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
  } = useChannelDownloader();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em' }}>
          Channel Downloader
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14.5, color: 'var(--text-secondary)' }}>
          Fetch all uploaded videos from an entire YouTube channel and archive them locally or to Google Drive.
        </p>
      </header>

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadChannel();
          }}
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}
        >
          <div style={{ flex: 1, minWidth: 260 }}>
            <Input
              icon={<Tv size={16} />}
              placeholder="Channel URL, @handle, or UC... Channel ID"
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
            />
          </div>

          <select
            aria-label="Max videos to fetch"
            className="apple-select"
            value={limit}
            onChange={(e) => setLimit(Number(e.target.value))}
          >
            <option value={25}>Latest 25 videos</option>
            <option value={50}>Latest 50 videos</option>
            <option value={100}>Latest 100 videos</option>
            <option value={250}>Latest 250 videos</option>
            <option value={500}>Up to 500 videos</option>
          </select>

          <Button type="submit" variant="secondary" size="lg" isLoading={isLoading}>
            Fetch Channel
          </Button>
        </form>
        <div style={{ marginTop: error ? 12 : 0 }}>
          <ErrorBanner message={error} />
        </div>
      </Card>

      {channel && videos.length > 0 ? (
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
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <img
                src={channel.thumbnailUrl}
                alt={channel.title}
                style={{ width: 44, height: 44, borderRadius: '50%', objectFit: 'cover' }}
              />
              <div>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>
                  {channel.title}
                </h2>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                  Loaded {videos.length} uploads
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
                onClick={() => void downloadChannelVideos()}
              >
                Download ({selectedIds.size})
              </Button>
            </div>
          </div>

          <div style={{ maxWidth: 340 }}>
            <Input
              icon={<Search size={15} />}
              placeholder="Filter channel videos by title..."
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
            />
          </div>

          <VideoSelectionList
            videos={filteredVideos}
            selectedIds={selectedIds}
            onToggle={toggleVideo}
            onSelectAll={selectAll}
            onClearSelection={clearSelection}
          />
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon={<Tv size={24} />}
            title="Download an Entire Channel"
            description="Enter a YouTube channel link or ID above to load its video catalog, filter or select all, and queue downloads."
          />
        </Card>
      )}
    </div>
  );
}
