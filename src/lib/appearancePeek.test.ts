// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PEEK_IDLE_MS,
  PEEK_RELEASE_MS,
  createAppearancePeek,
  sliderPeekHandlers,
} from './appearancePeek';

describe('appearance peek', () => {
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('keeps the settings backdrop hidden through a pointer drag past the idle window', () => {
    vi.useFakeTimers();
    const overlay = document.createElement('div');
    overlay.className = 'settings-overlay';
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const slider = document.createElement('input');
    slider.type = 'range';
    dialog.appendChild(slider);
    document.body.appendChild(overlay);
    document.body.appendChild(dialog);
    const peek = createAppearancePeek();
    const handlers = sliderPeekHandlers(peek);

    handlers.onPointerDown?.({
      currentTarget: slider,
      pointerType: 'mouse',
      button: 0,
      pointerId: 1,
    } as unknown as React.PointerEvent<HTMLInputElement>);
    expect(overlay.classList.contains('is-peeking')).toBe(true);
    peek.start(slider);
    vi.advanceTimersByTime(PEEK_IDLE_MS + 2000);
    expect(overlay.classList.contains('is-peeking')).toBe(true);

    window.dispatchEvent(new Event('pointerup'));
    vi.advanceTimersByTime(PEEK_RELEASE_MS);
    expect(overlay.classList.contains('is-peeking')).toBe(false);

    handlers.onKeyDown?.({
      key: 'ArrowRight',
      currentTarget: slider,
    } as unknown as React.KeyboardEvent<HTMLInputElement>);
    expect(overlay.classList.contains('is-peeking')).toBe(true);
    vi.advanceTimersByTime(PEEK_IDLE_MS);
    expect(overlay.classList.contains('is-peeking')).toBe(false);
    peek.dispose();
  });
});
