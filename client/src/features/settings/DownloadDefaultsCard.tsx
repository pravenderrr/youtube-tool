import { FolderOpen } from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DestinationToggle } from '../../components/ui/DestinationToggle';
import { ResolutionSelect } from '../../components/ui/ResolutionSelect';
import { useAppStore } from '../../store/useAppStore';

export function DownloadDefaultsCard() {
  const {
    defaultResolution,
    setDefaultResolution,
    defaultDestination,
    setDefaultDestination,
    localFolderName,
    localFolderHandle,
    pickLocalFolder,
    clearLocalFolder,
  } = useAppStore(
    useShallow((s) => ({
      defaultResolution: s.defaultResolution,
      setDefaultResolution: s.setDefaultResolution,
      defaultDestination: s.defaultDestination,
      setDefaultDestination: s.setDefaultDestination,
      localFolderName: s.localFolderName,
      localFolderHandle: s.localFolderHandle,
      pickLocalFolder: s.pickLocalFolder,
      clearLocalFolder: s.clearLocalFolder,
    }))
  );

  return (
    <Card style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
        Download Defaults
      </h2>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>Default Resolution</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Pre-selected quality for video, playlist, and channel downloads.
          </div>
        </div>
        <ResolutionSelect
          value={defaultResolution}
          onChange={setDefaultResolution}
        />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>Default Destination</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Choose between local disk storage or automatic Google Drive upload.
          </div>
        </div>
        <DestinationToggle
          value={defaultDestination}
          onChange={setDefaultDestination}
        />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 14, fontWeight: 600 }}>Local Save Location</div>
          <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            Current folder: <strong>{localFolderName}</strong>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <Button
            variant="secondary"
            size="sm"
            icon={<FolderOpen size={14} />}
            onClick={() => void pickLocalFolder()}
          >
            Choose Local Folder
          </Button>
          {localFolderHandle && (
            <Button variant="ghost" size="sm" onClick={clearLocalFolder}>
              Reset
            </Button>
          )}
        </div>
      </div>
    </Card>
  );
}
