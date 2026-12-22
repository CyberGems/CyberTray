import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** Minimal anchor shape shared by mouse and keyboard events. */
export interface TooltipAnchor {
  getBoundingClientRect(): { left: number; top: number; bottom: number; width: number };
}

export interface TooltipAnchorEvent {
  currentTarget: TooltipAnchor;
}

/**
 * The global tooltip: hover delay, placement flip near the viewport edge and
 * the post-render correction that keeps long texts on screen. The decisions
 * are pure (computeTooltipPlacement) or hook-local; the component only renders
 * the returned state.
 */

export interface GlobalTooltipState {
  text: string;
  subText?: string;
  borderColor?: string;
  x: number;
  y: number;
  placement: 'top' | 'bottom';
  visible: boolean;
  shiftX: number;
  shiftY: number;
}

/** Hover delay before the tooltip appears. */
export const TOOLTIP_SHOW_DELAY_MS = 450;
/** Safety margin kept from every viewport edge. */
export const TOOLTIP_VIEWPORT_PAD = 8;

export interface TooltipAnchorRect {
  left: number;
  top: number;
  bottom: number;
  width: number;
}

/**
 * Centers the anchor horizontally and flips below it when the estimated box
 * would not fit under it, clamping the result inside the viewport.
 */
export function computeTooltipPlacement(
  rect: TooltipAnchorRect,
  subText: string | undefined,
  viewportHeight: number,
): { x: number; y: number; placement: 'top' | 'bottom' } {
  const x = rect.left + rect.width / 2;
  const extraLines = subText ? subText.split('\n').length : 0;
  const estimatedHeight = 36 + extraLines * 16;
  let y = rect.bottom + TOOLTIP_VIEWPORT_PAD;
  let placement: 'top' | 'bottom' = 'bottom';
  if (y + estimatedHeight > viewportHeight - TOOLTIP_VIEWPORT_PAD) {
    y = Math.max(TOOLTIP_VIEWPORT_PAD, rect.top - TOOLTIP_VIEWPORT_PAD);
    placement = 'top';
  }
  y = Math.max(TOOLTIP_VIEWPORT_PAD, Math.min(y, viewportHeight - TOOLTIP_VIEWPORT_PAD));
  return { x, y, placement };
}

export function useTooltipManager() {
  const [tooltip, setTooltip] = useState<GlobalTooltipState>({
    text: '', x: 0, y: 0, placement: 'top', visible: false, shiftX: 0, shiftY: 0,
  });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nodeRef = useRef<HTMLDivElement | null>(null);

  const showTooltip = useCallback((
    e: TooltipAnchorEvent,
    text: string,
    subText?: string,
    borderColor?: string,
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const { x, y, placement } = computeTooltipPlacement(
      { left: rect.left, top: rect.top, bottom: rect.bottom, width: rect.width },
      subText,
      window.innerHeight,
    );

    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setTooltip({
        text,
        subText,
        borderColor: borderColor || 'var(--neon-glow-border)',
        x,
        y,
        placement,
        visible: true,
        shiftX: 0,
        shiftY: 0,
      });
    }, TOOLTIP_SHOW_DELAY_MS);
  }, []);

  const hideTooltip = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setTooltip(prev => (prev.visible ? { ...prev, visible: false } : prev));
  }, []);

  useLayoutEffect(() => {
    if (!tooltip.visible) return;
    const node = nodeRef.current;
    if (!node) return;
    const r = node.getBoundingClientRect();
    const pad = TOOLTIP_VIEWPORT_PAD;
    let dx = 0;
    if (r.right > window.innerWidth - pad) dx = (window.innerWidth - pad) - r.right;
    if (r.left + dx < pad) dx = pad - r.left;
    // La altura real solo se conoce una vez renderizado el cuadro: los textos
    // largos ocupan varias líneas y la estimación previa se queda corta, con lo
    // que el tooltip se salía por el borde inferior de la pantalla.
    let dy = 0;
    if (r.bottom > window.innerHeight - pad) dy = (window.innerHeight - pad) - r.bottom;
    if (r.top + dy < pad) dy = pad - r.top;
    if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
      setTooltip(prev => ({ ...prev, shiftX: prev.shiftX + dx, shiftY: prev.shiftY + dy }));
    }
  }, [tooltip.visible, tooltip.x, tooltip.y, tooltip.text, tooltip.subText, tooltip.shiftX, tooltip.shiftY]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  return { tooltip, tooltipNodeRef: nodeRef, showTooltip, hideTooltip };
}