import type { ReactNode } from 'react';

type BadgeTone = 'neutral' | 'blue' | 'green' | 'orange' | 'red';

const TONE_STYLES: Record<BadgeTone, { bg: string; color: string }> = {
  neutral: { bg: 'var(--bg-surface-secondary)', color: 'var(--text-secondary)' },
  blue: { bg: 'var(--accent-soft)', color: 'var(--accent)' },
  green: { bg: 'var(--green-soft)', color: 'var(--green)' },
  orange: { bg: 'var(--orange-soft)', color: 'var(--orange)' },
  red: { bg: 'var(--red-soft)', color: 'var(--red)' },
};

export function Badge({
  tone = 'neutral',
  children,
}: {
  tone?: BadgeTone;
  children: ReactNode;
}) {
  const style = TONE_STYLES[tone];
  return (
    <span
      className="tabular-nums"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: '3px 9px',
        borderRadius: 999,
        fontSize: 11.5,
        fontWeight: 600,
        background: style.bg,
        color: style.color,
      }}
    >
      {children}
    </span>
  );
}
