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
import { memo, useCallback } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { EmptyState } from '../components/ui/EmptyState';
import { ProgressBar } from '../components/ui/ProgressBar';
import { getErrorMessage } from '../services/api/apiClient';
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

interface DownloadJobRowProps {
  jobId: string;
  localFolderName: string | null;
  onSaveLocal: (job: DownloadJob) => void;
  onCancel: (id: string) => void;
  onRetry: (id: string) => void;
}

const DownloadJobRow = memo(function DownloadJobRow({
  jobId,
  localFolderName,
  onSaveLocal,
  onCancel,
  onRetry,
}: DownloadJobRowProps) {
  const job = useAppStore((s) => s.jobsById[jobId]);
  if (!job) return null;

  const isActive =
    job.status === 'queued' ||
    job.status === 'fetching_info' ||
    job.status === 'downloading' ||
    job.status === 'uploading_drive';

  return (
    <Card style={{ padding: 16 }}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
        <img
          src={job.thumbnailUrl}
          alt={job.title}
          loading="lazy"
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
              onClick={() => onSaveLocal(job)}
            >
              {localFolderName ? `Save to ${localFolderName}` : 'Save File'}
            </Button>
          )}

          {isActive && (
            <Button
              variant="danger"
              size="sm"
              icon={<X size={14} />}
              onClick={() => onCancel(job.id)}
            >
              Cancel
            </Button>
          )}

          {(job.status === 'failed' || job.status === 'cancelled') && (
            <Button
              variant="secondary"
              size="sm"
              icon={<RotateCcw size={13} />}
              onClick={() => onRetry(job.id)}
            >
              Retry
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
});

export function DownloadsQueueView() {
  const { jobIds, hasFinished, localFolderHandle, addToast } = useAppStore(
    useShallow((s) => ({
      jobIds: s.jobIds,
      hasFinished: s.hasFinishedJobs,
      localFolderHandle: s.localFolderHandle,
      addToast: s.addToast,
    }))
  );

  const handleSaveToSelectedFolder = useCallback(
    async (job: DownloadJob) => {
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
          description: getErrorMessage(err, 'Unable to write to folder.'),
        });
      }
    },
    [localFolderHandle, addToast]
  );

  const handleCancel = useCallback(
    async (id: string) => {
      try {
        await downloadApi.cancelJob(id);
      } catch (err) {
        addToast({
          tone: 'error',
          title: 'Cancel Failed',
          description: getErrorMessage(err, 'Unable to cancel'),
        });
      }
    },
    [addToast]
  );

  const handleRetry = useCallback(
    async (id: string) => {
      try {
        await downloadApi.retryJob(id);
      } catch (err) {
        addToast({
          tone: 'error',
          title: 'Retry Failed',
          description: getErrorMessage(err, 'Unable to retry'),
        });
      }
    },
    [addToast]
  );

  const handleClearFinished = useCallback(async () => {
    try {
      await downloadApi.clearFinished();
      const jobs = await downloadApi.listJobs();
      useAppStore.getState().setJobs(jobs);
    } catch (err) {
      addToast({
        tone: 'error',
        title: 'Clear Failed',
        description: getErrorMessage(err, 'Unable to clear'),
      });
    }
  }, [addToast]);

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

      {jobIds.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Activity size={24} />}
            title="No Active Downloads"
            description="Queue a video, playlist, or channel from the sidebar tools to track live progress here."
          />
        </Card>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {jobIds.map((jobId) => (
            <DownloadJobRow
              key={jobId}
              jobId={jobId}
              localFolderName={localFolderHandle?.name ?? null}
              onSaveLocal={(job) => void handleSaveToSelectedFolder(job)}
              onCancel={(id) => void handleCancel(id)}
              onRetry={(id) => void handleRetry(id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
