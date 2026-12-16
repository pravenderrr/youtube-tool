import type { VideoResolution, VideoResolutionOption } from '../../types/youtube';

const DEFAULT_OPTIONS: VideoResolutionOption[] = [
  { resolution: 'highest', label: 'Best Available', formatLabel: 'Best Available (Auto)', hasAudio: true },
  { resolution: '2160p', label: '2160p (4K)', formatLabel: '2160p 4K Ultra HD', hasAudio: true },
  { resolution: '1440p', label: '1440p (2K)', formatLabel: '1440p QHD', hasAudio: true },
  { resolution: '1080p', label: '1080p (FHD)', formatLabel: '1080p Full HD', hasAudio: true },
  { resolution: '720p', label: '720p (HD)', formatLabel: '720p HD', hasAudio: true },
  { resolution: '480p', label: '480p (SD)', formatLabel: '480p Standard', hasAudio: true },
  { resolution: '360p', label: '360p', formatLabel: '360p Compact', hasAudio: true },
  { resolution: 'audio_only', label: 'Audio Only', formatLabel: 'Audio Only (M4A / WebM)', hasAudio: true },
];

export function ResolutionSelect({
  value,
  onChange,
  options,
}: {
  value: VideoResolution;
  onChange: (value: VideoResolution) => void;
  options?: VideoResolutionOption[];
}) {
  const list = options && options.length > 0 ? options : DEFAULT_OPTIONS;
  return (
    <select
      aria-label="Select video resolution"
      className="apple-select"
      value={value}
      onChange={(e) => onChange(e.target.value as VideoResolution)}
    >
      {list.map((opt) => (
        <option key={opt.resolution} value={opt.resolution}>
          {opt.formatLabel}
        </option>
      ))}
    </select>
  );
}
