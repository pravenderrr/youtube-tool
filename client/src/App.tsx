import { Component, lazy, Suspense, useEffect, type ReactNode } from 'react';
import { Sidebar } from './components/layout/Sidebar';
import { Card } from './components/ui/Card';
import { ErrorBanner } from './components/ui/ErrorBanner';
import { ToastContainer } from './components/ui/ToastContainer';
import { useDownloadStream } from './hooks/useDownloadStream';
import { useAppStore } from './store/useAppStore';

const UnifiedDownloaderView = lazy(() =>
  import('./features/UnifiedDownloaderView').then((m) => ({
    default: m.UnifiedDownloaderView,
  }))
);
const PlaylistFinderView = lazy(() =>
  import('./features/PlaylistFinderView').then((m) => ({
    default: m.PlaylistFinderView,
  }))
);
const DownloadsQueueView = lazy(() =>
  import('./features/DownloadsQueueView').then((m) => ({
    default: m.DownloadsQueueView,
  }))
);
const SettingsView = lazy(() =>
  import('./features/SettingsView').then((m) => ({
    default: m.SettingsView,
  }))
);

class ViewErrorBoundary extends Component<
  { children: ReactNode },
  { errorMessage: string | null }
> {
  state = { errorMessage: null as string | null };

  static getDerivedStateFromError(error: Error) {
    return { errorMessage: error.message || 'An unexpected UI error occurred.' };
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <Card>
          <ErrorBanner message={this.state.errorMessage} />
        </Card>
      );
    }
    return this.props.children;
  }
}

function ViewFallback() {
  return (
    <Card style={{ padding: 32, color: 'var(--text-secondary)', fontSize: 13.5 }}>
      Loading view...
    </Card>
  );
}

export function App() {
  useDownloadStream();

  const activeTab = useAppStore((s) => s.activeTab);
  const theme = useAppStore((s) => s.theme);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  return (
    <div className="app-shell">
      <Sidebar />

      <main className="main-pane">
        <div className="main-container">
          <ViewErrorBoundary>
            <Suspense fallback={<ViewFallback />}>
              {activeTab === 'downloader' && <UnifiedDownloaderView />}
              {activeTab === 'playlist-finder' && <PlaylistFinderView />}
              {activeTab === 'downloads' && <DownloadsQueueView />}
              {activeTab === 'settings' && <SettingsView />}
            </Suspense>
          </ViewErrorBoundary>
        </div>
      </main>

      <ToastContainer />
    </div>
  );
}

export default App;
