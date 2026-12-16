import { AlertCircle } from 'lucide-react';

export function ErrorBanner({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        padding: '11px 14px',
        borderRadius: 'var(--radius-md)',
        background: 'var(--red-soft)',
        color: 'var(--red)',
        fontSize: 13.5,
        fontWeight: 500,
      }}
    >
      <AlertCircle size={17} style={{ flexShrink: 0 }} />
      <span>{message}</span>
    </div>
  );
}
