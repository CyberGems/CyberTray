import type { SurfaceTheme } from '../lib/configDefaults';
import { accentTintColor } from '../lib/accentTints';

interface ThemePreviewCardProps {
  id: SurfaceTheme;
  caption: string;
  activeTint: string;
  selected: boolean;
  onSelect: () => void;
  onPreview?: (target: HTMLElement) => void;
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
  onPreview,
}: ThemePreviewCardProps) {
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
      onClick={(event) => {
        onPreview?.(event.currentTarget);
        onSelect();
      }}
      className={`group flex min-w-0 flex-col items-stretch rounded-xl border p-2.5 text-center transition-all cursor-pointer ${
        selected
          ? 'border-[var(--neon-glow-color)] bg-[var(--neon-glow-color-raw)] ct-glow shadow-[0_0_12px_var(--neon-glow-color-raw)]'
          : 'border-[var(--ct-border-raised-80)] bg-[var(--ct-bg-deep-40)] hover:border-[var(--ct-border-control)]'
      }`}
    >
      <span
        aria-hidden="true"
        data-preview-part="bg"
        className="relative block w-full overflow-hidden rounded-md border"
        style={{ aspectRatio: '16 / 9', backgroundColor: 'var(--preview-bg)', borderColor: 'var(--preview-border)' }}
      >
        <span
          data-preview-part="sidebar"
          className="absolute inset-y-0 left-0 flex flex-col gap-1 p-1.5"
          style={{ width: '24%', backgroundColor: 'var(--preview-sidebar)' }}
        >
          <span data-preview-part="accent" className="block h-1.5 w-1.5 rounded-full" style={{ backgroundColor: accent }} />
          <span
            data-preview-part="muted"
            className="block h-[3px] w-[80%] rounded-full"
            style={{ backgroundColor: 'var(--preview-muted)', opacity: 0.8 }}
          />
          <span
            className="block h-[3px] w-[55%] rounded-full"
            style={{ backgroundColor: 'var(--preview-muted)', opacity: 0.5 }}
          />
        </span>

        <span className="absolute inset-y-0 left-[24%] right-[40%] flex flex-col justify-center gap-1 px-1.5">
          <span
            data-preview-part="text"
            className="block h-[4px] w-[80%] rounded-full"
            style={{ backgroundColor: 'var(--preview-text)', opacity: 0.95 }}
          />
          <span
            className="block h-[3px] w-[62%] rounded-full"
            style={{ backgroundColor: 'var(--preview-muted)', opacity: 0.72 }}
          />
          <span
            className="block h-[3px] w-[42%] rounded-full"
            style={{ backgroundColor: 'var(--preview-muted)', opacity: 0.48 }}
          />
          <span
            data-preview-part="accent"
            className="mt-0.5 block h-[5px] w-[26%] rounded-full"
            style={{ backgroundColor: accent }}
          />
        </span>

        <span
          data-preview-part="surface"
          className="absolute inset-y-0 right-0 flex flex-col gap-1 border-t-[3px] p-1.5"
          style={{ width: '40%', backgroundColor: 'var(--preview-surface)', borderColor: accent }}
        >
          <span
            className="block h-[3px] w-[70%] rounded-full"
            style={{ backgroundColor: 'var(--preview-text)', opacity: 0.78 }}
          />
          <span
            className="block h-[3px] w-[52%] rounded-full"
            style={{ backgroundColor: 'var(--preview-muted)', opacity: 0.55 }}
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
