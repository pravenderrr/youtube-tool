import { beforeEach, describe, expect, it, vi } from 'vitest';

const playlistsListMock = vi.fn();
const playlistItemsListMock = vi.fn();
const videosListMock = vi.fn();

vi.mock('googleapis', () => ({
  google: {
    youtube: () => ({
      playlists: { list: playlistsListMock },
      playlistItems: { list: playlistItemsListMock },
      videos: { list: videosListMock },
    }),
  },
}));

describe('youtubeDataService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('batches videos.list in chunks of 50, caches responses, and deduplicates concurrent in-flight calls', async () => {
    playlistsListMock.mockResolvedValue({
      data: {
        items: [{ snippet: { title: 'Test Playlist', channelTitle: 'Test Channel' } }],
      },
    });

    // Return 75 items across 2 playlistItems pages (50 + 25)
    const makeItem = (idx: number) => ({
      contentDetails: { videoId: `vid_${String(idx).padStart(7, '0')}` },
      snippet: { title: `Video ${idx}`, thumbnails: { high: { url: 'https://img.test/a.jpg' } } },
    });

    playlistItemsListMock
      .mockResolvedValueOnce({
        data: {
          nextPageToken: 'page2',
          items: Array.from({ length: 50 }, (_, i) => makeItem(i)),
        },
      })
      .mockResolvedValueOnce({
        data: {
          items: Array.from({ length: 25 }, (_, i) => makeItem(50 + i)),
        },
      });

    videosListMock.mockImplementation(async ({ id }: { id: string[] }) => ({
      data: {
        items: id.map((vid) => ({ id: vid, contentDetails: { duration: 'PT3M15S' } })),
      },
    }));

    const { youtubeDataService } = await import('../services/youtubeDataService.js');

    // Fire 3 concurrent identical requests (single-flight deduplication)
    const [r1, r2, r3] = await Promise.all([
      youtubeDataService.getPlaylistVideos('PLtest12345', { apiKeyOverride: 'test-key' }),
      youtubeDataService.getPlaylistVideos('PLtest12345', { apiKeyOverride: 'test-key' }),
      youtubeDataService.getPlaylistVideos('PLtest12345', { apiKeyOverride: 'test-key' }),
    ]);

    expect(r1.videos).toHaveLength(75);
    expect(r2.videos).toHaveLength(75);
    expect(r3.videos).toHaveLength(75);
    expect(r1.videos[0].durationLabel).toBe('3:15');

    // 1 playlist meta call, 2 playlistItems pages, 2 videos.list batches (50 + 25)
    expect(playlistsListMock).toHaveBeenCalledTimes(1);
    expect(playlistItemsListMock).toHaveBeenCalledTimes(2);
    expect(videosListMock).toHaveBeenCalledTimes(2);
    expect(videosListMock.mock.calls[0][0].id).toHaveLength(50);
    expect(videosListMock.mock.calls[1][0].id).toHaveLength(25);

    // Subsequent call hits TTL cache with 0 additional API calls
    await youtubeDataService.getPlaylistVideos('PLtest12345', { apiKeyOverride: 'test-key' });
    expect(playlistsListMock).toHaveBeenCalledTimes(1);

    // bypassCache: true forces a fresh API fetch
    playlistItemsListMock.mockResolvedValueOnce({ data: { items: [makeItem(1)] } });
    await youtubeDataService.getPlaylistVideos('PLtest12345', {
      apiKeyOverride: 'test-key',
      bypassCache: true,
    });
    expect(playlistsListMock).toHaveBeenCalledTimes(2);
  });
});
