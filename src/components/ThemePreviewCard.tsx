import type { SurfaceTheme } from '../lib/configDefaults';
import { accentTintColor } from '../lib/accentTints';

const PREVIEW_PALETTES: Record<SurfaceTheme, {
  bg: string;
  sidebar: string;
  surface: string;
  text: string;
  muted: string;
  border: string;
}> = {
  default: {
    bg: '#070b13',
    sidebar: '#0c121e',
    surface: '#0f172a',
    text: '#f1f5f9',
    muted: '#94a3b8',
    border: '#22303f',
  },
  gray: {
    bg: '#0c0c0e',
    sidebar: '#161618',
    surface: '#1b1b1e',
    text: '#fafafa',
    muted: '#a1a1aa',
    border: '#3a3a42',
  },
  light: {
    bg: '#eef1f6',
    sidebar: '#f7f9fc',
    surface: '#ffffff',
    text: '#1f2733',
    muted: '#475569',
    border: '#cbd5e1',
  },
};

interface ThemePreviewCardProps {
  id: SurfaceTheme;
  caption: string;
  activeTint: string;
  selected: boolean;
  onSelect: () => void;
}

/**
 * Theme card shared by the appearance picker: a rounded 16:9 miniature of the
 * reader window painted with that surface's own colours and the live accent
 * tint, with the theme name under it and an accent border when selected.
 */
export default function ThemePreviewCard({
  id,
  caption,
  activeTint,
  selected,
  onSelect,
}: ThemePreviewCardProps) {
  const palette = PREVIEW_PALETTES[id];
  const accent = accentTintColor(activeTint, id);

  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={caption}
      tabIndex={selected ? 0 : -1}
      data-theme-card={id}
      data-preview-accent={accent}
      onClick={onSelect}
      className={`group flex min-w-0 flex-col items-stretch rounded-xl border p-2.5 text-center transition-all cursor-pointer ${
        selected
          ? 'border-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)] shadow-[0_0_12px_var(--neon-glow-color-raw)]'
          : 'border-[var(--ct-border-raised-80)] bg-[var(--ct-bg-deep-40)] hover:border-[var(--ct-border-control)]'
      }`}
    >
      <span
        aria-hidden="true"
        className="relative block w-full overflow-hidden rounded-md border"
        style={{ aspectRatio: '16 / 9', backgroundColor: palette.bg, borderColor: palette.border }}
      >
        <span
          className="absolute inset-y-0 left-0 flex flex-col gap-1 p-1.5"
          style={{ width: '24%', backgroundColor: palette.sidebar }}
        >
          <span className="block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
          <span
            className="block h-[3px] w-[80%] rounded-full"
            style={{ backgroundColor: palette.muted, opacity: 0.8 }}
          />
          <span
            className="block h-[3px] w-[55%] rounded-full"
            style={{ backgroundColor: palette.muted, opacity: 0.5 }}
          />
        </span>

        <span className="absolute inset-y-0 left-[24%] right-[40%] flex flex-col justify-center gap-1 px-1.5">
          <span
            className="block h-[4px] w-[80%] rounded-full"
            style={{ backgroundColor: palette.text, opacity: 0.95 }}
          />
          <span
            className="block h-[3px] w-[62%] rounded-full"
            style={{ backgroundColor: palette.muted, opacity: 0.72 }}
          />
          <span
            className="block h-[3px] w-[42%] rounded-full"
            style={{ backgroundColor: palette.muted, opacity: 0.48 }}
          />
          <span
            className="mt-0.5 block h-[5px] w-[26%] rounded-full"
            style={{ backgroundColor: accent }}
          />
        </span>

        <span
          className="absolute inset-y-0 right-0 flex flex-col gap-1 border-t-[3px] p-1.5"
          style={{ width: '40%', backgroundColor: palette.surface, borderColor: accent }}
        >
          <span
            className="block h-[3px] w-[70%] rounded-full"
            style={{ backgroundColor: palette.text, opacity: 0.78 }}
          />
          <span
            className="block h-[3px] w-[52%] rounded-full"
            style={{ backgroundColor: palette.muted, opacity: 0.55 }}
          />
        </span>
      </span>

      <span
        className={`mt-2 truncate text-[11.5px] font-cyber font-semibold ${
          selected ? 'text-[var(--ct-text)]' : 'text-[var(--ct-text-3)]'
        }`}
      >
        {caption}
      </span>
    </button>
  );
}
