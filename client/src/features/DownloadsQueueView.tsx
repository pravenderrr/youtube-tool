import {
  Activity,
  Cloud,
  Download,
  ExternalLink,
  HardDrive,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressBar } from '../components/ui/ProgressBar';
import { downloadApi } from '../services/api/downloadApi';
import { useAppStore } from '../store/useAppStore';
import type { DownloadJob, DownloadStatus } from '../types/youtube';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${mb.toFixed(1)} MB`;
}

function getStatusBadge(status: DownloadStatus) {
  switch (status) {
    case 'completed':
      return <Badge tone="green">Completed</Badge>;
    case 'failed':
      return <Badge tone="red">Failed</Badge>;
    case 'cancelled':
      return <Badge tone="neutral">Cancelled</Badge>;
    case 'uploading_drive':
      return <Badge tone="blue">Uploading to Drive</Badge>;
    case 'downloading':
      return <Badge tone="blue">Downloading</Badge>;
    case 'fetching_info':
      return <Badge tone="orange">Preparing</Badge>;
    default:
      return <Badge tone="neutral">Queued</Badge>;
  }
}

export function DownloadsQueueView() {
  const jobs = useAppStore((s) => s.jobs);
  const localFolderHandle = useAppStore((s) => s.localFolderHandle);
  const addToast = useAppStore((s) => s.addToast);

  async function handleSaveToSelectedFolder(job: DownloadJob) {
    const fileUrl = downloadApi.getFileDownloadUrl(job.id);
    if (!localFolderHandle) {
      window.location.href = fileUrl;
      return;
    }

    try {
      addToast({
        tone: 'info',
        title: 'Saving to Local Folder',
        description: `Writing ${job.fileName ?? job.title} into "${localFolderHandle.name}"...`,
      });
      const res = await fetch(fileUrl);
      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status} while downloading file.`);
      }
      const safeName = (job.fileName || `${job.title}.mp4`).replace(/[<>:"/\\|?*]/g, '');
      const fileHandle = await localFolderHandle.getFileHandle(safeName, { create: true });
      const writable = await fileHandle.createWritable();
      await res.body.pipeTo(writable);
      addToast({
        tone: 'success',
        title: 'Saved to Local Folder',
        description: `${safeName} saved in "${localFolderHandle.name}".`,
      });
    } catch (err) {
      addToast({
        tone: 'error',
        title: 'Folder Save Failed',
        description: err instanceof Error ? err.message : 'Unable to write to folder.',
      });
    }
  }

  async function handleCancel(job: DownloadJob) {
    try {
      await downloadApi.cancelJob(job.id);
    } catch (err) {
      addToast({
        tone: 'error',
        title: 'Cancel Failed',
        description: err instanceof Error ? err.message : 'Unable to cancel',
      });
    }
  }

  async function handleRetry(job: DownloadJob) {
    try {
      await downloadApi.retryJob(job.id);
    } catch (err) {
      addToast({
        tone: 'error',
        title: 'Retry Failed',
        description: err instanceof Error ? err.message : 'Unable to retry',
      });
    }
  }

  async function handleClearFinished() {
    try {
      await downloadApi.clearFinished();
    } catch (err) {
      addToast({
        tone: 'error',
        title: 'Clear Failed',
        description: err instanceof Error ? err.message : 'Unable to clear',
      });
    }
  }

  const hasFinished = jobs.some((j) =>
    ['completed', 'failed', 'cancelled'].includes(j.status)
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em' }}>
            Downloads
          </h1>
          <p style={{ margin: '6px 0 0', fontSize: 14.5, color: 'var(--text-secondary)' }}>
            Real-time download progress, local file exports, and Google Drive sync status.
          </p>
        </div>

        {hasFinished && (
          <Button
            variant="secondary"
            size="sm"
            icon={<Trash2 size={14} />}
            onClick={() => void handleClearFinished()}
          >
            Clear Finished
          </Button>
        )}
      </header>

      {jobs.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Activity size={24} />}
            title="No Active Downloads"
            description="Queue a video, playlist, or channel from the sidebar tools to track live progress here."
          />
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {jobs.map((job) => {
            const isActive = [
              'queued',
              'fetching_info',
              'downloading',
              'uploading_drive',
            ].includes(job.status);

            return (
              <Card key={job.id} style={{ padding: 16 }}>
                <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
                  <img
                    src={job.thumbnailUrl}
                    alt={job.title}
                    style={{
                      width: 108,
                      height: 62,
                      objectFit: 'cover',
                      borderRadius: 10,
                      background: '#000',
                      flexShrink: 0,
                    }}
                  />

                  <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <span style={{ fontSize: 14.5, fontWeight: 600 }}>{job.title}</span>
                      {getStatusBadge(job.status)}
                      <Badge tone="neutral">{job.resolution.toUpperCase()}</Badge>
                      <Badge tone="neutral">
                        {job.destination === 'google_drive' ? (
                          <>
                            <Cloud size={11} /> Drive
                          </>
                        ) : (
                          <>
                            <HardDrive size={11} /> Local
                          </>
                        )}
                      </Badge>
                    </div>

                    <ProgressBar
                      value={job.progress}
                      status={
                        job.status === 'completed'
                          ? 'completed'
                          : job.status === 'failed'
                            ? 'failed'
                            : 'active'
                      }
                    />

                    <div
                      className="tabular-nums"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: 12,
                        color: job.error ? 'var(--red)' : 'var(--text-secondary)',
                      }}
                    >
                      <span>
                        {job.error
                          ? job.error
                          : job.playlistTitle
                            ? `Collection: ${job.playlistTitle}`
                            : job.fileName ?? 'Waiting in queue...'}
                      </span>
                      <span>
                        {job.totalBytes > 0
                          ? `${formatBytes(job.downloadedBytes)} / ${formatBytes(job.totalBytes)} (${job.progress}%)`
                          : `${job.progress}%`}
                      </span>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {job.status === 'completed' && job.driveWebViewLink && (
                      <a
                        href={job.driveWebViewLink}
                        target="_blank"
                        rel="noreferrer"
                        className="apple-btn primary sm"
                      >
                        <ExternalLink size={13} /> Open in Drive
                      </a>
                    )}

                    {job.status === 'completed' && job.localFilePath && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<Download size={13} />}
                        onClick={() => void handleSaveToSelectedFolder(job)}
                      >
                        {localFolderHandle ? `Save to ${localFolderHandle.name}` : 'Save File'}
                      </Button>
                    )}

                    {isActive && (
                      <Button
                        variant="danger"
                        size="sm"
                        icon={<X size={14} />}
                        onClick={() => void handleCancel(job)}
                      >
                        Cancel
                      </Button>
                    )}

                    {(job.status === 'failed' || job.status === 'cancelled') && (
                      <Button
                        variant="secondary"
                        size="sm"
                        icon={<RotateCcw size={13} />}
                        onClick={() => void handleRetry(job)}
                      >
                        Retry
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
