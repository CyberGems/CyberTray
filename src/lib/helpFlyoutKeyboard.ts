/**
 * Pure key mapping for the More Help flyout navigation.
 *
 * Kept separate from App.tsx's global shortcut sites: these keys navigate inside
 * the open flyout panel rather than acting as app-wide chord bindings.
 */
export type HelpFlyoutKeyAction =
  | { type: 'focus'; direction: number | 'first' | 'last' }
  | { type: 'open' };

export function resolveHelpFlyoutKey(key: string): HelpFlyoutKeyAction | null {
  switch (key) {
    case 'ArrowDown':
      return { type: 'focus', direction: 1 };
    case 'ArrowUp':
      return { type: 'focus', direction: -1 };
    case 'Home':
      return { type: 'focus', direction: 'first' };
    case 'End':
      return { type: 'focus', direction: 'last' };
    case 'ArrowRight':
      return { type: 'open' };
    default:
      return null;
  }
}
