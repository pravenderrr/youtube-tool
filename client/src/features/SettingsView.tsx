import {
  CheckCircle2,
  Cloud,
  ExternalLink,
  FolderOpen,
  Key,
  LogOut,
  RefreshCw,
  Server,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import { DestinationToggle } from '../components/ui/DestinationToggle';
import { Input } from '../components/ui/Input';
import { ResolutionSelect } from '../components/ui/ResolutionSelect';
import { driveApi, type DriveFileSummary } from '../services/api/driveApi';
import { useAppStore } from '../store/useAppStore';

export function SettingsView() {
  const youtubeApiKey = useAppStore((s) => s.youtubeApiKey);
  const setYouTubeApiKey = useAppStore((s) => s.setYouTubeApiKey);
  const defaultResolution = useAppStore((s) => s.defaultResolution);
  const setDefaultResolution = useAppStore((s) => s.setDefaultResolution);
  const defaultDestination = useAppStore((s) => s.defaultDestination);
  const setDefaultDestination = useAppStore((s) => s.setDefaultDestination);
  const driveStatus = useAppStore((s) => s.driveStatus);
  const refreshSystemStatus = useAppStore((s) => s.refreshSystemStatus);
  const connectGoogleDrive = useAppStore((s) => s.connectGoogleDrive);
  const disconnectGoogleDrive = useAppStore((s) => s.disconnectGoogleDrive);
  const localFolderName = useAppStore((s) => s.localFolderName);
  const localFolderHandle = useAppStore((s) => s.localFolderHandle);
  const pickLocalFolder = useAppStore((s) => s.pickLocalFolder);
  const clearLocalFolder = useAppStore((s) => s.clearLocalFolder);
  const serverHealth = useAppStore((s) => s.serverHealth);
  const addToast = useAppStore((s) => s.addToast);

  const [apiKeyDraft, setApiKeyDraft] = useState(youtubeApiKey);
  const [clientIdDraft, setClientIdDraft] = useState('');
  const [clientSecretDraft, setClientSecretDraft] = useState('');
  const [driveFolderDraft, setDriveFolderDraft] = useState(driveStatus.folderName);
  const [isSavingDriveConfig, setIsSavingDriveConfig] = useState(false);
  const [isSavingFolder, setIsSavingFolder] = useState(false);

  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [isLoadingFiles, setIsLoadingFiles] = useState(false);

  async function loadDriveFiles() {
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
  }

  useEffect(() => {
    setDriveFolderDraft(driveStatus.folderName);
  }, [driveStatus.folderName]);

  useEffect(() => {
    if (driveStatus.connected) {
      void loadDriveFiles();
    } else {
      setDriveFiles([]);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driveStatus.connected]);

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
        description: err instanceof Error ? err.message : 'Unable to save folder name',
      });
    } finally {
      setIsSavingFolder(false);
    }
  }

  function saveApiKey(e: React.FormEvent) {
    e.preventDefault();
    setYouTubeApiKey(apiKeyDraft);
    addToast({
      tone: 'success',
      title: 'API Key Saved',
      description: 'Your YouTube Data API v3 key is stored locally for API requests.',
    });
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
        description: err instanceof Error ? err.message : 'Invalid credentials',
      });
    } finally {
      setIsSavingDriveConfig(false);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h1 style={{ margin: 0, fontSize: 28, fontWeight: 700, letterSpacing: '-0.025em' }}>
          Settings & Integrations
        </h1>
        <p style={{ margin: '6px 0 0', fontSize: 14.5, color: 'var(--text-secondary)' }}>
          Configure Google Drive sign-in, YouTube Data API v3 credentials, and download defaults right inside the app.
        </p>
      </header>

      {/* Google Drive Integration */}
      <Card style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: driveStatus.connected ? 'var(--green-soft)' : 'var(--accent-soft)',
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
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Google Drive Sync</h2>
                <Badge tone={driveStatus.connected ? 'green' : 'neutral'}>
                  {driveStatus.connected ? 'Connected' : 'Not Connected'}
                </Badge>
              </div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 2 }}>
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

        {/* In-App OAuth Credentials Setup when not configured yet */}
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
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              Enter your Google Cloud OAuth 2.0 Client ID (<code>*.apps.googleusercontent.com</code>) and Client Secret.
              <br />
              Authorized Redirect URI in Google Cloud Console:{' '}
              <code style={{ userSelect: 'all' }}>{window.location.origin}/api/v1/drive/callback</code>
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
              <Button type="submit" isLoading={isSavingDriveConfig} icon={<Cloud size={15} />}>
                Save & Sign in with Google
              </Button>
            </div>
          </form>
        )}

        {/* Google Drive Save Folder */}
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
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>Google Drive Save Folder</div>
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

        {/* Drive Folder Files Browser */}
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
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600 }}>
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
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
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
                    <span style={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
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

      {/* YouTube Data API Key */}
      <Card style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Key size={17} color="var(--accent)" />
            <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>YouTube Data API v3 Key</h2>
          </div>
          {serverHealth?.youtubeApiConfigured && (
            <Badge tone="green">
              <CheckCircle2 size={12} /> Server .env Key Active
            </Badge>
          )}
        </div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
          Required for Channel Playlist Finder, Playlist Downloader, and Channel Downloader. Enter it here to save it in your browser.
        </p>
        <form onSubmit={saveApiKey} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ flex: 1, minWidth: 240 }}>
            <Input
              type="password"
              placeholder="AIzaSy..."
              value={apiKeyDraft}
              onChange={(e) => setApiKeyDraft(e.target.value)}
            />
          </div>
          <Button type="submit" variant="secondary">
            Save Key
          </Button>
        </form>
      </Card>

      {/* Default Preferences */}
      <Card style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Download Defaults</h2>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Default Resolution</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Pre-selected quality for video, playlist, and channel downloads.
            </div>
          </div>
          <ResolutionSelect value={defaultResolution} onChange={setDefaultResolution} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Default Destination</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Choose between local disk storage or automatic Google Drive upload.
            </div>
          </div>
          <DestinationToggle value={defaultDestination} onChange={setDefaultDestination} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <div style={{ fontSize: 14, fontWeight: 600 }}>Local Save Location</div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Current folder: <strong>{localFolderName}</strong>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Button variant="secondary" size="sm" icon={<FolderOpen size={14} />} onClick={() => void pickLocalFolder()}>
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

      {/* Environment Status */}
      {serverHealth && (
        <Card style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Server size={18} color="var(--text-secondary)" />
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            API Status: <strong style={{ color: 'var(--green)' }}>Online</strong> ({serverHealth.environment}) • Local
            Storage: <code>{serverHealth.downloadDir}</code>
          </div>
        </Card>
      )}
    </div>
  );
}
