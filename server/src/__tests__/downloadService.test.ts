import type { ChildProcess } from 'child_process';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ValidationError } from '../utils/errors.js';

const spawnMock = vi.fn();
const killTreeMock = vi.fn();

vi.mock('../utils/ytDlpBinary.js', () => ({
  ensureYtDlpBinary: vi.fn().mockResolvedValue('/mock/yt-dlp'),
  spawnYtDlp: (...args: unknown[]) => spawnMock(...args),
  killProcessTree: (...args: unknown[]) => killTreeMock(...args),
}));

vi.mock('youtubei.js', () => ({
  ClientType: { IOS: 'IOS' },
  Innertube: {
    create: vi.fn().mockResolvedValue({
      getBasicInfo: vi.fn().mockResolvedValue({
        basic_info: { title: 'Mocked Video', thumbnail: [{ url: 'https://img.test/1.jpg' }] },
      }),
    }),
  },
}));

vi.mock('../services/driveService.js', () => ({
  driveService: {
    getStatus: vi.fn().mockReturnValue({ connected: true, configured: true, folderName: 'YT' }),
    uploadFile: vi.fn().mockResolvedValue({
      fileId: 'drive-123',
      webViewLink: 'https://drive.google.com/file/d/drive-123/view',
    }),
  },
}));

describe('downloadService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('enforces MAX_CONCURRENT_DOWNLOADS and transitions through failed/retry/cancel', async () => {
    const deferreds: Array<{ resolve: () => void; reject: (err: Error) => void }> = [];

    spawnMock.mockImplementation(() => {
      let resolve!: () => void;
      let reject!: (err: Error) => void;
      const done = new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      deferreds.push({ resolve, reject });
      return { child: { pid: 9999 } as unknown as ChildProcess, done };
    });

    const { downloadService } = await import('../services/downloadService.js');

    // Enqueue 4 videos (default MAX_CONCURRENT_DOWNLOADS = 3)
    const jobs = downloadService.enqueueVideos([
      { videoUrl: 'NSbIhZTRYDg', resolution: '720p', destination: 'local' },
      { videoUrl: 'dQw4w9WgXcQ', resolution: '720p', destination: 'local' },
      { videoUrl: 'jNQXAC9IVRw', resolution: '720p', destination: 'local' },
      { videoUrl: '9bZkp7q19f0', resolution: '720p', destination: 'local' },
    ]);

    expect(jobs).toHaveLength(4);

    // Wait a microtask tick for async ensureYtDlpBinary/Innertube to spawn first 3
    await vi.waitFor(() => {
      expect(spawnMock).toHaveBeenCalledTimes(3);
    });

    // 4th job should still be queued
    expect(downloadService.getJob(jobs[3].id).status).toBe('queued');

    // Cannot retry an active downloading job
    expect(() => downloadService.retryJob(jobs[0].id)).toThrow(ValidationError);

    // Cancel job 0 -> kills process tree and frees a concurrency slot for job 3
    const cancelled = downloadService.cancelJob(jobs[0].id);
    expect(cancelled.status).toBe('cancelled');
    expect(killTreeMock).toHaveBeenCalledTimes(1);

    // Reject job 1 -> transitions to failed
    deferreds[1].reject(new Error('Simulated yt-dlp error'));
    await vi.waitFor(() => {
      expect(downloadService.getJob(jobs[1].id).status).toBe('failed');
      expect(downloadService.getJob(jobs[1].id).error).toBe('Simulated yt-dlp error');
    });

    // Retry failed job 1
    const retried = downloadService.retryJob(jobs[1].id);
    expect(retried.status).toBe('queued');
    expect(retried.error).toBeUndefined();

    // Clean up remaining mocked promises
    for (const d of deferreds) d.resolve();
    downloadService.shutdown();
  });
});
