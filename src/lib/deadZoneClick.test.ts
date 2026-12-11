// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { isDeadZoneClick } from './deadZoneClick';

const point = { clientX: 10, clientY: 10 };

function mount(html: string): HTMLElement {
  const holder = document.createElement('div');
  holder.innerHTML = html;
  document.body.appendChild(holder);
  return holder;
}

describe('isDeadZoneClick', () => {
  it('treats the gap between cards inside a virtual row as dead zone', () => {
    const holder = mount(`
      <div class="absolute top-0 left-0 w-full" data-virtual-row="true">
        <div class="grid gap-4">
          <button type="button">CyberTray</button>
          <div class="gap-cell"></div>
        </div>
      </div>
    `);
    const gap = holder.querySelector('.gap-cell') as HTMLElement;
    expect(isDeadZoneClick(gap, point)).toBe(true);
    // The row padding gap lands on the row wrapper itself.
    const row = holder.querySelector('[data-virtual-row]') as HTMLElement;
    expect(isDeadZoneClick(row, point)).toBe(true);
    holder.remove();
  });

  it('does not treat cards, chrome, overlays or controls as dead zone', () => {
    const holder = mount(`
      <div class="absolute top-0 left-0 w-full" data-virtual-row="true">
        <button type="button">CyberTray</button>
      </div>
      <div data-no-dead-zone><div class="inner"></div></div>
      <div class="fixed inset-0"><div class="sheet"></div></div>
      <div class="tray-context-menu"><div class="item"></div></div>
      <div class="SettingsPanel"><div class="row"></div></div>
      <div class="grid"><input type="range" min="0" max="100" /><div class="after"></div></div>
    `);
    const card = holder.querySelector('button') as HTMLElement;
    const chrome = holder.querySelector('[data-no-dead-zone] .inner') as HTMLElement;
    const overlay = holder.querySelector('.sheet') as HTMLElement;
    const contextMenu = holder.querySelector('.item') as HTMLElement;
    const settings = holder.querySelector('.SettingsPanel .row') as HTMLElement;
    const afterRange = holder.querySelector('.after') as HTMLElement;
    expect(isDeadZoneClick(card, point)).toBe(false);
    expect(isDeadZoneClick(chrome, point)).toBe(false);
    expect(isDeadZoneClick(overlay, point)).toBe(false);
    expect(isDeadZoneClick(contextMenu, point)).toBe(false);
    expect(isDeadZoneClick(settings, point)).toBe(false);
    // A sibling of a control is still dead zone; the control itself is not.
    expect(isDeadZoneClick(afterRange, point)).toBe(true);
    holder.remove();
  });

  it('treats plain background outside any overlay as dead zone', () => {
    const holder = mount('<div class="relative"><div class="plain"></div></div>');
    const plain = holder.querySelector('.plain') as HTMLElement;
    expect(isDeadZoneClick(plain, point)).toBe(true);
    holder.remove();
  });

  it('returns false for missing targets', () => {
    expect(isDeadZoneClick(null, point)).toBe(false);
  });
});