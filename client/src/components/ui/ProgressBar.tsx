export function ProgressBar({
  value,
  status,
}: {
  value: number;
  status?: 'active' | 'completed' | 'failed';
}) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="progress-track">
      <div
        className={`progress-fill ${status === 'completed' ? 'completed' : status === 'failed' ? 'failed' : ''}`}
        style={{ width: `${clamped}%` }}
      />
    </div>
  );
}
