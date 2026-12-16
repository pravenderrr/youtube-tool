import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useAppStore } from '../../store/useAppStore';

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: 22,
        right: 22,
        zIndex: 1000,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        maxWidth: 360,
      }}
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          className="apple-card"
          style={{
            padding: '12px 14px',
            boxShadow: 'var(--shadow-lg)',
            display: 'flex',
            alignItems: 'flex-start',
            gap: 10,
          }}
        >
          <span
            style={{
              marginTop: 2,
              color:
                t.tone === 'success'
                  ? 'var(--green)'
                  : t.tone === 'error'
                    ? 'var(--red)'
                    : 'var(--accent)',
            }}
          >
            {t.tone === 'success' ? (
              <CheckCircle2 size={18} />
            ) : t.tone === 'error' ? (
              <XCircle size={18} />
            ) : (
              <Info size={18} />
            )}
          </span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{t.title}</div>
            {t.description && (
              <div
                style={{
                  fontSize: 12.5,
                  color: 'var(--text-secondary)',
                  marginTop: 2,
                }}
              >
                {t.description}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            style={{
              border: 'none',
              background: 'transparent',
              color: 'var(--text-tertiary)',
              cursor: 'pointer',
              padding: 2,
            }}
          >
            <X size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
