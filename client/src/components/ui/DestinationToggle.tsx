import { Cloud, HardDrive } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';
import type { DownloadDestination } from '../../types/youtube';

export function DestinationToggle({
  value,
  onChange,
}: {
  value: DownloadDestination;
  onChange: (value: DownloadDestination) => void;
}) {
  const driveStatus = useAppStore((s) => s.driveStatus);
  const connectGoogleDrive = useAppStore((s) => s.connectGoogleDrive);

  return (
    <div className="segmented-control" role="group" aria-label="Download destination">
      <button
        type="button"
        className={`segmented-option ${value === 'local' ? 'active' : ''}`}
        onClick={() => onChange('local')}
      >
        <HardDrive size={14} />
        Local Disk
      </button>
      <button
        type="button"
        className={`segmented-option ${value === 'google_drive' ? 'active' : ''}`}
        onClick={() => {
          if (!driveStatus.connected) {
            void connectGoogleDrive();
            return;
          }
          onChange('google_drive');
        }}
        title={
          driveStatus.connected
            ? `Save to Google Drive (${driveStatus.userEmail})`
            : 'Click to sign in with Google Drive'
        }
      >
        <Cloud size={14} />
        {driveStatus.connected ? 'Google Drive' : 'Connect Drive'}
      </button>
    </div>
  );
}
