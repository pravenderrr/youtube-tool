import { Download, Film, Link2 } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DestinationToggle } from '../components/ui/DestinationToggle';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Input } from '../components/ui/Input';
import { ResolutionSelect } from '../components/ui/ResolutionSelect';
import { useVideoDownloader } from '../hooks/useVideoDownloader';

export function VideoDownloaderView() {
  const {
    videoUrl,
    setVideoUrl,
    videoInfo,
    resolution,
    setResolution,
    destination,
    setDestination,
    isInspecting,
    isQueueing,
    error,
    inspectVideo,
    startDownload,
  } = useVideoDownloader();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em' }}>
          Video Downloader
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14.5, color: 'var(--text-secondary)' }}>
          Download any YouTube video in multiple resolutions or audio-only, saved locally or directly to Google Drive.
        </p>
      </header>

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void inspectVideo();
          }}
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
        >
          <div style={{ flex: 1, minWidth: 260 }}>
            <Input
              icon={<Link2 size={16} />}
              placeholder="Paste YouTube video URL (watch?v=..., youtu.be/..., shorts/...) or Video ID"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary" size="lg" isLoading={isInspecting}>
            Fetch Video
          </Button>
        </form>
        <div style={{ marginTop: error ? 12 : 0 }}>
          <ErrorBanner message={error} />
        </div>
      </Card>

      {videoInfo ? (
        <Card style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
            <img
              src={videoInfo.thumbnailUrl}
              alt={videoInfo.title}
              style={{
                width: 280,
                maxWidth: '100%',
                aspectRatio: '16 / 9',
                objectFit: 'cover',
                borderRadius: 12,
                background: '#000',
              }}
            />
            <div style={{ flex: 1, minWidth: 240, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <Badge tone="neutral">{videoInfo.channelTitle}</Badge>
                {videoInfo.durationLabel && (
                  <Badge tone="blue">{videoInfo.durationLabel}</Badge>
                )}
              </div>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 700, lineHeight: 1.3 }}>
                {videoInfo.title}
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
                {videoInfo.description || 'No description available.'}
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
                options={videoInfo.availableResolutions}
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
      ) : (
        <Card>
          <EmptyState
            icon={<Film size={24} />}
            title="Inspect a Video to Choose Resolution"
            description="Paste any YouTube video link above and click Fetch Video to preview available resolutions (4K, 1080p, 720p, 480p, 360p, or Audio Only)."
          />
        </Card>
      )}
    </div>
  );
}
