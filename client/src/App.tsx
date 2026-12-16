import { useEffect } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { ToastContainer } from './components/ui/ToastContainer';
import { ChannelDownloaderView } from './features/ChannelDownloaderView';
import { DownloadsQueueView } from './features/DownloadsQueueView';
import { LoginView } from './features/LoginView';
import { PlaylistDownloaderView } from './features/PlaylistDownloaderView';
import { PlaylistFinderView } from './features/PlaylistFinderView';
import { SettingsView } from './features/SettingsView';
import { VideoDownloaderView } from './features/VideoDownloaderView';
import { useDownloadStream } from './hooks/useDownloadStream';
import { useAppStore } from './store/useAppStore';

export function App() {
  useDownloadStream();

  const authToken = useAppStore((s) => s.authToken);
  const activeTab = useAppStore((s) => s.activeTab);
  const theme = useAppStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  if (!authToken) {
    return (
      <>
        <LoginView />
        <ToastContainer />
      </>
    );
  }

  return (
    <div className="app-shell">
      <Sidebar />

      <main className="main-pane">
        <div className="main-container">
          {activeTab === 'playlist-finder' && <PlaylistFinderView />}
          {activeTab === 'video-downloader' && <VideoDownloaderView />}
          {activeTab === 'playlist-downloader' && <PlaylistDownloaderView />}
          {activeTab === 'channel-downloader' && <ChannelDownloaderView />}
          {activeTab === 'downloads' && <DownloadsQueueView />}
          {activeTab === 'settings' && <SettingsView />}
        </div>
      </main>

      <ToastContainer />
    </div>
  );
}

export default App;
