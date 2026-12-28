import type { MouseEvent as ReactMouseEvent } from 'react';
import { Clock } from 'lucide-react';
import { translate, translatePlural } from '../locales';
import type { LibraryShortcut } from '../lib/appUtils';

interface ShortcutBadgesProps {
  item: LibraryShortcut;
  variant: 'list' | 'grid';
  compact?: boolean;
  showUsage?: boolean;
  showTooltip: (event: ReactMouseEvent, text: string, subText?: string, borderColor?: string) => void;
  hideTooltip: () => void;
}

/**
 * Shared favorite/admin/delay/usage badges for the list and grid cards. The
 * grid keeps its own absolute favorite star because it sits on the card
 * corner; everything rendered in the metadata row comes from here.
 */
export default function ShortcutBadges({
  item,
  variant,
  compact = false,
  showUsage = false,
  showTooltip,
  hideTooltip,
}: ShortcutBadgesProps) {
  const isList = variant === 'list';
  return (
    <>
      {item.isFavorite && isList && (
        <span
          className="text-[10px] text-amber-400 drop-shadow-[0_0_4px_rgba(251,191,36,0.6)]"
          onMouseEnter={(e) => showTooltip(e, translate('favorite_badge'))}
          onMouseLeave={hideTooltip}
        >★</span>
      )}
      {item.isAdmin && (!compact || isList) && (
        <span
          className="text-[9px] font-ui font-bold bg-amber-500/10 border border-amber-500/30 text-amber-500 px-1 py-0.2 rounded"
          onMouseEnter={(e) => showTooltip(e, translate('shortcut_run_admin'))}
          onMouseLeave={hideTooltip}
        >
          {translate('shortcut_admin_tag')}
        </span>
      )}
      {(item.delay ?? 0) > 0 && (!compact || isList) && (
        <span className="text-[9px] font-mono text-cyan-400 bg-cyan-950/20 px-1 py-0.2 rounded flex items-center gap-0.5">
          <Clock className="w-2.5 h-2.5" />
          {(item.delay ?? 0)}s
        </span>
      )}
      {showUsage && (item.usageCount ?? 0) > 0 && (
        <span className="text-[9px] font-ui tracking-wide text-[var(--ct-text-4)] whitespace-nowrap">
          {translatePlural('launch_count', item.usageCount ?? 0)}
        </span>
      )}
    </>
  );
}
