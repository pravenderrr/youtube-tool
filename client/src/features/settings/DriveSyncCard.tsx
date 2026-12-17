import {
  Cloud,
  ExternalLink,
  FolderOpen,
  LogOut,
  RefreshCw,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { getErrorMessage } from '../../services/api/apiClient';
import { driveApi } from '../../services/api/driveApi';
import { useAppStore } from '../../store/useAppStore';
import type { DriveFileSummary } from '../../types/youtube';

export function DriveSyncCard() {
  const {
    driveStatus,
    refreshSystemStatus,
    connectGoogleDrive,
    disconnectGoogleDrive,
    addToast,
  } = useAppStore(
    useShallow((s) => ({
      driveStatus: s.driveStatus,
      refreshSystemStatus: s.refreshSystemStatus,
      connectGoogleDrive: s.connectGoogleDrive,
      disconnectGoogleDrive: s.disconnectGoogleDrive,
      addToast: s.addToast,
    }))
  );

  const [clientIdDraft, setClientIdDraft] = useState('');
  const [clientSecretDraft, setClientSecretDraft] = useState('');
  const [driveFolderDraft, setDriveFolderDraft] = useState(driveStatus.folderName);
  const [isSavingDriveConfig, setIsSavingDriveConfig] = useState(false);
  const [isSavingFolder, setIsSavingFolder] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);

  const loadDriveFiles = useCallback(async () => {
    if (!driveStatus.connected) return;
    setIsLoadingFiles(true);
    try {
      const files = await driveApi.listFiles();
      setDriveFiles(files);
    } catch {
      // Ignore if disconnected
    } finally {
      setIsLoadingFiles(false);
    }
  }, [driveStatus.connected]);

  useEffect(() => {
    setDriveFolderDraft(driveStatus.folderName);
  }, [driveStatus.folderName]);

  useEffect(() => {
    if (driveStatus.connected) {
      void loadDriveFiles();
    } else {
      setDriveFiles([]);
    }
  }, [driveStatus.connected, loadDriveFiles]);

  async function saveDriveFolder(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingFolder(true);
    try {
      await driveApi.saveFolder(driveFolderDraft);
      await refreshSystemStatus();
      addToast({
        tone: 'success',
        title: 'Google Drive Folder Updated',
        description: `Files will be saved to "${driveFolderDraft.trim()}" in Google Drive.`,
      });
    } catch (err) {
      addToast({
        tone: 'error',
        title: 'Folder Update Failed',
        description: getErrorMessage(err, 'Unable to save folder name'),
      });
    } finally {
      setIsSavingFolder(false);
    }
  }

  async function saveDriveConfigAndConnect(e: React.FormEvent) {
    e.preventDefault();
    setIsSavingDriveConfig(true);
    try {
      await driveApi.saveConfig({
        clientId: clientIdDraft,
        clientSecret: clientSecretDraft,
      });
      await refreshSystemStatus();
      await connectGoogleDrive();
    } catch (err) {
      addToast({
        tone: 'error',
        title: 'Drive Setup Failed',
        description: getErrorMessage(err, 'Invalid credentials'),
      });
    } finally {
      setIsSavingDriveConfig(false);
    }
  }

  return (
    <Card style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div
            style={{
              width: 42,
              height: 42,
              borderRadius: 12,
              background: driveStatus.connected
                ? 'var(--green-soft)'
                : 'var(--accent-soft)',
              color: driveStatus.connected ? 'var(--green)' : 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Cloud size={20} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
                Google Drive Sync
              </h2>
              <Badge tone={driveStatus.connected ? 'green' : 'neutral'}>
                {driveStatus.connected ? 'Connected' : 'Not Connected'}
              </Badge>
            </div>
            <div
              style={{
                fontSize: 13,
                color: 'var(--text-secondary)',
                marginTop: 2,
              }}
            >
              {driveStatus.connected
                ? `Signed in as ${driveStatus.userEmail} • Folder: "${driveStatus.folderName}"`
                : `Sign in with Google to save and access downloaded files in "${driveStatus.folderName}".`}
            </div>
          </div>
        </div>

        {driveStatus.connected ? (
          <Button
            variant="danger"
            size="sm"
            icon={<LogOut size={14} />}
            onClick={() => void disconnectGoogleDrive()}
          >
            Disconnect
          </Button>
        ) : driveStatus.configured ? (
          <Button
            size="md"
            icon={<Cloud size={15} />}
            onClick={() => void connectGoogleDrive()}
          >
            Sign in with Google Drive
          </Button>
        ) : null}
      </div>

      {!driveStatus.connected && !driveStatus.configured && (
        <form
          onSubmit={(e) => void saveDriveConfigAndConnect(e)}
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: 14,
            borderRadius: 'var(--radius-md)',
            background: 'var(--bg-surface-secondary)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600 }}>
            Connect Your Google Drive App Credentials
          </div>
          <div
            style={{
              fontSize: 12.5,
              color: 'var(--text-secondary)',
              lineHeight: 1.5,
            }}
          >
            Enter your Google Cloud OAuth 2.0 Client ID (
            <code>*.apps.googleusercontent.com</code>) and Client Secret.
            <br />
            Authorized Redirect URI in Google Cloud Console:{' '}
            <code style={{ userSelect: 'all' }}>
              {window.location.origin}/api/v1/drive/callback
            </code>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <Input
                required
                placeholder="Google OAuth Client ID"
                value={clientIdDraft}
                onChange={(e) => setClientIdDraft(e.target.value)}
              />
            </div>
            <div style={{ flex: 1, minWidth: 220 }}>
              <Input
                required
                type="password"
                placeholder="Google OAuth Client Secret"
                value={clientSecretDraft}
                onChange={(e) => setClientSecretDraft(e.target.value)}
              />
            </div>
            <Button
              type="submit"
              isLoading={isSavingDriveConfig}
              icon={<Cloud size={15} />}
            >
              Save & Sign in with Google
            </Button>
          </div>
        </form>
      )}

      <form
        onSubmit={(e) => void saveDriveFolder(e)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          paddingTop: 12,
          borderTop: '1px solid var(--border-hairline)',
        }}
      >
        <div style={{ minWidth: 200 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600 }}>
            Google Drive Save Folder
          </div>
          <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
            Folder name in your Google Drive where downloads are stored.
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flex: 1, maxWidth: 360 }}>
          <Input
            placeholder="YouTube Tool Downloads"
            value={driveFolderDraft}
            onChange={(e) => setDriveFolderDraft(e.target.value)}
          />
          <Button type="submit" variant="secondary" isLoading={isSavingFolder}>
            Save
          </Button>
        </div>
      </form>

      {driveStatus.connected && (
        <div
          style={{
            borderTop: '1px solid var(--border-hairline)',
            paddingTop: 14,
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 13.5,
                fontWeight: 600,
              }}
            >
              <FolderOpen size={15} color="var(--accent)" />
              Files in "{driveStatus.folderName}" ({driveFiles.length})
            </div>
            <Button
              variant="ghost"
              size="sm"
              icon={<RefreshCw size={13} />}
              isLoading={isLoadingFiles}
              onClick={() => void loadDriveFiles()}
            >
              Refresh
            </Button>
          </div>

          {driveFiles.length === 0 ? (
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              No files uploaded to this folder yet.
            </div>
          ) : (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
                maxHeight: 220,
                overflowY: 'auto',
              }}
            >
              {driveFiles.map((file) => (
                <div
                  key={file.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '8px 12px',
                    borderRadius: 10,
                    background: 'var(--bg-surface-secondary)',
                    fontSize: 13,
                  }}
                >
                  <span
                    style={{
                      fontWeight: 500,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {file.name}
                  </span>
                  {file.webViewLink && (
                    <a
                      href={file.webViewLink}
                      target="_blank"
                      rel="noreferrer"
                      className="apple-btn secondary sm"
                    >
                      <ExternalLink size={12} /> Open
                    </a>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
