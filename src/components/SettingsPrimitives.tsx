/**
 * Shared building blocks of the settings tabs: tone badges, section heads,
 * toggle cards, background presets and action rows. They live apart from
 * SettingsPanel so each tab component imports them without a cycle.
 */
import { useId, type Attributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useBundledAssetUrl } from '../lib/useBundledAsset';
import Toggle from './Toggle';
import { useSettingsSearchHidden } from './SettingsSearchContext';

const ICON_TONES = {
  cyan: { wrap: 'bg-[var(--ct-info-500)]/10 border-[var(--ct-info-500)]/20', icon: 'text-[var(--ct-info-400)]', toggle: 'bg-[var(--ct-info-solid)]', ring: 'focus-visible:ring-[var(--ct-info-500)]/50' },
  blue: { wrap: 'bg-[var(--ct-blue-500)]/10 border-[var(--ct-blue-500)]/20', icon: 'text-[var(--ct-blue-400)]', toggle: 'bg-[var(--ct-blue-solid)]', ring: 'focus-visible:ring-[var(--ct-blue-500)]/50' },
  amber: { wrap: 'bg-[var(--ct-warning-500)]/10 border-[var(--ct-warning-500)]/20', icon: 'text-[var(--ct-warning-400)]', toggle: 'bg-[var(--ct-warning-solid)]', ring: 'focus-visible:ring-[var(--ct-warning-500)]/50' },
  purple: { wrap: 'bg-[var(--ct-violet-500)]/10 border-[var(--ct-violet-500)]/20', icon: 'text-[var(--ct-violet-400)]', toggle: 'bg-[var(--ct-violet-solid)]', ring: 'focus-visible:ring-[var(--ct-violet-500)]/50' },
  slate: { wrap: 'bg-[var(--ct-bg-neutral-tint)] border-[var(--ct-border-soft)]', icon: 'text-[var(--ct-text-3)]', toggle: 'bg-[var(--ct-bg-neutral)]', ring: 'focus-visible:ring-[var(--ct-ring-neutral)]' },
  emerald: { wrap: 'bg-[var(--ct-success-500)]/10 border-[var(--ct-success-500)]/20', icon: 'text-[var(--ct-success-400)]', toggle: 'bg-[var(--ct-success-solid)]', ring: 'focus-visible:ring-[var(--ct-success-500)]/50' },
  red: { wrap: 'bg-[var(--ct-danger-500)]/10 border-[var(--ct-danger-500)]/20', icon: 'text-[var(--ct-danger-400)]', toggle: 'bg-[var(--ct-danger-solid)]', ring: 'focus-visible:ring-[var(--ct-danger-500)]/50' },
} as const;

export type IconTone = keyof typeof ICON_TONES;

export function BadgeIcon({ icon: Icon, tone }: { icon: LucideIcon; tone: IconTone }) {
  const t = ICON_TONES[tone];
  return (
    <div className={`p-2 rounded-lg border shrink-0 ${t.wrap}`}>
      <Icon className={`w-4 h-4 ${t.icon}`} aria-hidden="true" />
    </div>
  );
}

export function SectionHead({
  icon: Icon,
  title,
  desc,
  danger = false,
}: {
  icon: LucideIcon;
  title: string;
  desc?: string;
  danger?: boolean;
}) {
  return (
    <div className="flex items-start gap-2.5 mb-3">
      <Icon
        className={`w-4 h-4 mt-0.5 shrink-0 ${danger ? 'text-[var(--ct-danger-400)]' : 'text-[var(--neon-glow-color)]'}`}
        aria-hidden="true"
      />
      <div className="min-w-0">
        <h4 className={`text-[13px] font-cyber font-bold uppercase tracking-widest ${danger ? 'text-[var(--ct-danger-400)]' : 'text-[var(--ct-text-strong)]'}`}>
          {title}
        </h4>
        {desc && <p className="text-[11.5px] text-[var(--ct-text-3)] mt-1 leading-relaxed">{desc}</p>}
      </div>
    </div>
  );
}

export function ToggleCard({
  icon,
  tone,
  title,
  desc,
  on,
  onClick,
  searchId,
  children,
}: {
  icon: LucideIcon;
  tone: IconTone;
  title: string;
  desc: string;
  on: boolean;
  onClick: () => void;
  searchId?: string;
  children?: ReactNode;
}) {
  const hidden = useSettingsSearchHidden(searchId);
  const descId = useId();
  if (hidden) return null;
  const t = ICON_TONES[tone];
  return (
    <div data-settings-search-unit={searchId} className="bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)] space-y-3">
      <div className="flex items-start gap-3">
        <BadgeIcon icon={icon} tone={tone} />
        <div className="min-w-0 flex-1">
          <h5 className="text-[13px] font-cyber font-bold text-[var(--ct-text-strong)] tracking-wide leading-tight">{title}</h5>
          <p id={descId} className="text-[11.5px] text-[var(--ct-text-3)] mt-1 leading-snug">{desc}</p>
        </div>
        <Toggle
          on={on}
          onClick={onClick}
          colorClass={t.toggle}
          ringClass={t.ring}
          ariaLabel={title}
          ariaDescribedBy={descId}
          className="mt-0.5"
        />
      </div>
      {children}
    </div>
  );
}

export function BackgroundPreset({
  id,
  name,
  path,
  selected,
  onSelect,
  onPreview,
}: {
  id: string;
  name: string;
  path: string;
  selected: boolean;
  onSelect: () => void;
  onPreview?: (target: HTMLElement) => void;
} & Attributes) {
  const src = useBundledAssetUrl(path);
  return (
    <button
      onClick={(event) => {
        onPreview?.(event.currentTarget);
        onSelect();
      }}
      aria-pressed={selected}
      data-preset={id}
      className={`h-20 rounded-xl border relative overflow-hidden transition-all text-left flex flex-col justify-end p-2 cursor-pointer group ${
        selected
          ? 'border-[var(--neon-glow-color)] ring-1 ring-[var(--neon-glow-color)] scale-[1.02] ct-glow shadow-[0_0_10px_var(--neon-glow-color-raw)]'
          : 'border-[var(--ct-border-deep)] hover:border-[var(--ct-border-elevated-hover)]'
      }`}
    >
      <img src={src} alt="" aria-hidden="true" className="absolute inset-0 w-full h-full object-cover z-0 group-hover:scale-105 transition-transform duration-300" />
      <div className="preset-overlay absolute inset-0 z-1" aria-hidden="true" />
      <span className="text-[10px] font-cyber font-extrabold text-[var(--ct-text)] tracking-widest relative z-2">{name}</span>
    </button>
  );
}

export function ActionRow({
  icon,
  tone,
  title,
  desc,
  searchId,
  children,
}: {
  icon: LucideIcon;
  tone: IconTone;
  title: string;
  desc: string;
  searchId?: string;
  children: ReactNode;
}) {
  const hidden = useSettingsSearchHidden(searchId);
  if (hidden) return null;
  return (
    <div data-settings-search-unit={searchId} className="flex items-center justify-between gap-4 bg-[var(--ct-surface-3)] p-4 rounded-xl border border-[var(--ct-border-1)]">
      <div className="flex items-center gap-3 flex-1 min-w-0 pr-2">
        <BadgeIcon icon={icon} tone={tone} />
        <div className="min-w-0">
          <h4 className="text-[13px] font-cyber font-bold text-[var(--ct-text-strong)] tracking-wide leading-tight">{title}</h4>
          <p className="text-[11.5px] text-[var(--ct-text-3)] mt-1 leading-relaxed">{desc}</p>
        </div>
      </div>
      {children}
    </div>
  );
}
