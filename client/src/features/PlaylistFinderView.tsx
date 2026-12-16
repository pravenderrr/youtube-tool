import { Download, ExternalLink, FolderSearch, Search } from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ErrorBanner } from '../components/ui/ErrorBanner';
import { Input } from '../components/ui/Input';
import { useChannelPlaylists } from '../hooks/useChannelPlaylists';
import { useAppStore } from '../store/useAppStore';

export function PlaylistFinderView() {
  const {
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
  } = useChannelPlaylists();

  const openPlaylistInDownloader = useAppStore((s) => s.openPlaylistInDownloader);
  const openChannelInDownloader = useAppStore((s) => s.openChannelInDownloader);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em' }}>
          Channel Playlist Finder
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14.5, color: 'var(--text-secondary)' }}>
          Discover every public playlist on any YouTube channel using a Channel ID, @handle, or URL.
        </p>
      </header>

      <Card>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void findPlaylists();
          }}
          style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
        >
          <div style={{ flex: 1, minWidth: 260 }}>
            <Input
              icon={<Search size={16} />}
              placeholder="e.g. https://www.youtube.com/@mkbhd or UC_x5XG1OV2P6uZZ5FSM9Ttw"
              value={channelInput}
              onChange={(e) => setChannelInput(e.target.value)}
            />
          </div>
          <Button type="submit" size="lg" isLoading={isLoading}>
            Find Playlists
          </Button>
        </form>
        <div style={{ marginTop: error ? 12 : 0 }}>
          <ErrorBanner message={error} />
        </div>
      </Card>

      {channel && (
        <Card style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0 }}>
            <img
              src={channel.thumbnailUrl}
              alt={channel.title}
              style={{ width: 58, height: 58, borderRadius: '50%', objectFit: 'cover' }}
            />
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700 }}>{channel.title}</h2>
                {channel.customUrl && <Badge tone="neutral">{channel.customUrl}</Badge>}
                <Badge tone="blue">{playlists.length} Playlists</Badge>
              </div>
              <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>
                Channel ID: <code style={{ userSelect: 'all' }}>{channel.id}</code>
                {channel.videoCount && ` • ${Number(channel.videoCount).toLocaleString()} videos`}
              </div>
            </div>
          </div>

          <Button
            variant="secondary"
            size="sm"
            icon={<Download size={14} />}
            onClick={() => openChannelInDownloader(channel.id)}
          >
            Download Entire Channel
          </Button>
        </Card>
      )}

      {playlists.length > 0 && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ maxWidth: 320, width: '100%' }}>
              <Input
                icon={<Search size={15} />}
                placeholder="Filter found playlists..."
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
              />
            </div>
            <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
              Showing {filteredPlaylists.length} of {playlists.length}
            </span>
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
              gap: 16,
            }}
          >
            {filteredPlaylists.map((pl) => (
              <Card
                key={pl.id}
                interactive
                style={{
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 12,
                }}
              >
                <div style={{ position: 'relative' }}>
                  <img
                    src={pl.thumbnailUrl}
                    alt={pl.title}
                    style={{
                      width: '100%',
                      aspectRatio: '16 / 9',
                      objectFit: 'cover',
                      borderRadius: 10,
                      background: '#111',
                    }}
                  />
                  <span
                    className="tabular-nums"
                    style={{
                      position: 'absolute',
                      bottom: 8,
                      right: 8,
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'rgba(0, 0, 0, 0.72)',
                      color: '#fff',
                      fontSize: 11.5,
                      fontWeight: 600,
                    }}
                  >
                    {pl.itemCount} videos
                  </span>
                </div>

                <div style={{ flex: 1 }}>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: 15,
                      fontWeight: 600,
                      lineHeight: 1.35,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}
                  >
                    {pl.title}
                  </h3>
                  <div
                    style={{
                      fontSize: 11.5,
                      color: 'var(--text-tertiary)',
                      marginTop: 4,
                    }}
                  >
                    {pl.id}
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8 }}>
                  <Button
                    variant="primary"
                    size="sm"
                    style={{ flex: 1 }}
                    icon={<Download size={14} />}
                    onClick={() => openPlaylistInDownloader(pl.url)}
                  >
                    Download Playlist
                  </Button>
                  <a
                    href={pl.url}
                    target="_blank"
                    rel="noreferrer"
                    className="apple-btn secondary sm"
                    title="Open on YouTube"
                  >
                    <ExternalLink size={14} />
                  </a>
                </div>
              </Card>
            ))}
          </div>
        </>
      )}

      {!channel && !isLoading && (
        <Card>
          <EmptyState
            icon={<FolderSearch size={24} />}
            title="Search any YouTube Channel"
            description="Paste a channel link (e.g. youtube.com/@handle), custom URL, or UC... Channel ID above to list all its playlists."
          />
        </Card>
      )}
    </div>
  );
}
