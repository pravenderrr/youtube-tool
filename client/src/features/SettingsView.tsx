import { Server } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { useAppStore } from '../store/useAppStore';
import { DownloadDefaultsCard } from './settings/DownloadDefaultsCard';
import { DriveSyncCard } from './settings/DriveSyncCard';
import { YouTubeApiKeyCard } from './settings/YouTubeApiKeyCard';

export function SettingsView() {
  const serverHealth = useAppStore((s) => s.serverHealth);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <header>
        <h1
          style={{
            margin: 0,
            fontSize: 28,
            fontWeight: 700,
            letterSpacing: '-0.025em',
          }}
        >
          Settings & Integrations
        </h1>
        <p
          style={{
            margin: '6px 0 0',
            fontSize: 14.5,
            color: 'var(--text-secondary)',
          }}
        >
          Configure Google Drive sign-in, YouTube Data API v3 credentials, and
          download defaults right inside the app.
        </p>
      </header>

      <DriveSyncCard />
      <YouTubeApiKeyCard />
      <DownloadDefaultsCard />

      {serverHealth && (
        <Card style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <Server size={18} color="var(--text-secondary)" />
          <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
            API Status: <strong style={{ color: 'var(--green)' }}>Online</strong>{' '}
            ({serverHealth.environment}) • Local Storage:{' '}
            <code>{serverHealth.downloadDir}</code>
          </div>
        </Card>
      )}
    </div>
  );
}
