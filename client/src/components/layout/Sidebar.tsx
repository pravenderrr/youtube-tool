import {
  Activity,
  Cloud,
  Download,
  ListVideo,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  Tv,
  Youtube,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useAppStore, type ActiveTab } from '../../store/useAppStore';
import { Badge } from '../ui/Badge';

interface NavItem {
  id: ActiveTab;
  label: string;
  icon: ReactNode;
}

const TOOL_ITEMS: NavItem[] = [
  {
    id: 'playlist-finder',
    label: 'Playlist Finder',
    icon: <Search size={16} />,
  },
  {
    id: 'video-downloader',
    label: 'Video Downloader',
    icon: <Download size={16} />,
  },
  {
    id: 'playlist-downloader',
    label: 'Playlist Downloader',
    icon: <ListVideo size={16} />,
  },
  {
    id: 'channel-downloader',
    label: 'Channel Downloader',
    icon: <Tv size={16} />,
  },
];

export function Sidebar() {
  const activeTab = useAppStore((s) => s.activeTab);
  const setActiveTab = useAppStore((s) => s.setActiveTab);
  const theme = useAppStore((s) => s.theme);
  const toggleTheme = useAppStore((s) => s.toggleTheme);
  const jobs = useAppStore((s) => s.jobs);
  const driveStatus = useAppStore((s) => s.driveStatus);
  const connectGoogleDrive = useAppStore((s) => s.connectGoogleDrive);
  const currentUser = useAppStore((s) => s.currentUser);
  const logout = useAppStore((s) => s.logout);

  const activeCount = jobs.filter((j) =>
    ['queued', 'fetching_info', 'downloading', 'uploading_drive'].includes(
      j.status
    )
  ).length;

  return (
    <aside className="sidebar">
      <div className="window-dots" aria-hidden="true">
        <span className="window-dot red" />
        <span className="window-dot yellow" />
        <span className="window-dot green" />
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '4px 10px 18px',
        }}
      >
        <div
          style={{
            width: 34,
            height: 34,
            borderRadius: 10,
            background: 'linear-gradient(135deg, #FF3B30 0%, #FF2D55 100%)',
            color: '#fff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(255, 59, 48, 0.28)',
          }}
        >
          <Youtube size={19} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.02em' }}>
            YouTube Tool
          </div>
          <div
            style={{
              fontSize: 11.5,
              color: 'var(--text-secondary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {currentUser?.email ?? 'Studio Suite'}
          </div>
        </div>
      </div>

      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--text-tertiary)',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          padding: '4px 12px 6px',
        }}
      >
        Tools
      </div>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        {TOOL_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-item ${activeTab === item.id ? 'active' : ''}`}
            onClick={() => setActiveTab(item.id)}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {item.icon}
              {item.label}
            </span>
          </button>
        ))}
      </nav>

      <div
        style={{
          fontSize: 11,
          fontWeight: 600,
          color: 'var(--text-tertiary)',
          textTransform: 'uppercase',
          letterSpacing: '0.06em',
          padding: '18px 12px 6px',
        }}
      >
        Activity & Setup
      </div>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
        <button
          type="button"
          className={`nav-item ${activeTab === 'downloads' ? 'active' : ''}`}
          onClick={() => setActiveTab('downloads')}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Activity size={16} />
            Downloads
          </span>
          {activeCount > 0 ? (
            <Badge tone="blue">{activeCount}</Badge>
          ) : jobs.length > 0 ? (
            <Badge tone="neutral">{jobs.length}</Badge>
          ) : null}
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === 'settings' ? 'active' : ''}`}
          onClick={() => setActiveTab('settings')}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Settings size={16} />
            Settings
          </span>
        </button>
      </nav>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* Google Drive Status Pill */}
        <button
          type="button"
          onClick={() => {
            if (driveStatus.connected) {
              setActiveTab('settings');
            } else {
              void connectGoogleDrive();
            }
          }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            padding: '10px 12px',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--border-hairline)',
            background: 'var(--bg-surface)',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            textAlign: 'left',
          }}
        >
          <span
            style={{
              width: 30,
              height: 30,
              borderRadius: 9,
              background: driveStatus.connected
                ? 'var(--green-soft)'
                : 'var(--bg-surface-secondary)',
              color: driveStatus.connected
                ? 'var(--green)'
                : 'var(--text-secondary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Cloud size={15} />
          </span>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600 }}>
              {driveStatus.connected ? 'Drive Connected' : 'Google Drive'}
            </div>
            <div
              style={{
                fontSize: 11,
                color: 'var(--text-secondary)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {driveStatus.connected
                ? driveStatus.userEmail ?? 'Ready to sync'
                : 'Click to sign in'}
            </div>
          </div>
        </button>

        {/* Theme Switcher */}
        <button
          type="button"
          className="nav-item"
          onClick={toggleTheme}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
            {theme === 'light' ? 'Dark Mode' : 'Light Mode'}
          </span>
        </button>

        {/* Sign Out */}
        <button
          type="button"
          className="nav-item"
          onClick={logout}
          style={{ color: 'var(--red)' }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <LogOut size={16} />
            Sign Out
          </span>
        </button>
      </div>
    </aside>
  );
}
