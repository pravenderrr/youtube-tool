import { CheckCircle2, Key } from 'lucide-react';
import { useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { useAppStore } from '../../store/useAppStore';

export function YouTubeApiKeyCard() {
  const { youtubeApiKey, setYouTubeApiKey, serverHealth, addToast } = useAppStore(
    useShallow((s) => ({
      youtubeApiKey: s.youtubeApiKey,
      setYouTubeApiKey: s.setYouTubeApiKey,
      serverHealth: s.serverHealth,
      addToast: s.addToast,
    }))
  );

  const [apiKeyDraft, setApiKeyDraft] = useState(youtubeApiKey);

  function saveApiKey(e: React.FormEvent) {
    e.preventDefault();
    setYouTubeApiKey(apiKeyDraft);
    addToast({
      tone: 'success',
      title: 'API Key Saved',
      description: 'Your YouTube Data API v3 key is stored locally for API requests.',
    });
  }

  return (
    <Card style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Key size={17} color="var(--accent)" />
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            YouTube Data API v3 Key
          </h2>
        </div>
        {serverHealth?.youtubeApiConfigured && (
          <Badge tone="green">
            <CheckCircle2 size={12} /> Server .env Key Active
          </Badge>
        )}
      </div>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--text-secondary)' }}>
        Required for Channel Playlist Finder, Playlist Downloader, and Channel
        Downloader. Enter it here to save it in your browser.
      </p>
      <form
        onSubmit={saveApiKey}
        style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}
      >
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
  );
}
