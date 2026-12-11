/**
 * Dead-zone click predicate for the hide-on-dead-zone-click setting: decides
 * whether a click landed on content-free background rather than on chrome,
 * interactive controls, overlays or scrollbars. Extracted from App.tsx so the
 * rules are unit-testable. Virtual grid rows are laid out with `.absolute`,
 * so they must not be mistaken for overlay layers, or the gaps between cards
 * would stop counting as dead zone.
 */

export interface DeadZoneClickPoint {
  clientX: number;
  clientY: number;
}

export function isDeadZoneClick(target: HTMLElement | null, point: DeadZoneClickPoint): boolean {
  if (!target || typeof target.closest !== 'function') return false;

  // Sidebar, header, dock and other chrome are not dead zone.
  if (target.closest('[data-no-dead-zone]')) return false;

  // Overlay layers are not dead zone; virtual grid rows use `.absolute` for
  // layout, so they are content, not overlays.
  if (!target.closest('[data-virtual-row]') && target.closest('.fixed, .absolute')) return false;

  // Overlays, modals and context menus are not dead zone.
  if (target.closest('[class*="context-menu"], [class*="modal"], [class*="Settings"]')) return false;

  // Interactive controls are not dead zone.
  if (target.closest('button, input, select, textarea, [role="button"], a, input[type="range"], .cyber-panel-glow')) return false;

  // Scrollbar clicks must not hide the shelf.
  const rect = target.getBoundingClientRect();
  const clickX = point.clientX - rect.left;
  const clickY = point.clientY - rect.top;

  if (target.scrollHeight > target.clientHeight) {
    const scrollbarWidth = target.offsetWidth - target.clientWidth;
    if (scrollbarWidth > 0 && clickX >= target.clientWidth) return false;
  }

  if (target.scrollWidth > target.clientWidth) {
    const scrollbarHeight = target.offsetHeight - target.clientHeight;
    if (scrollbarHeight > 0 && clickY >= target.clientHeight) return false;
  }

  return true;
}