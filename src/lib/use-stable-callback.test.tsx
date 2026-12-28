import { afterEach, describe, expect, it } from 'vitest';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useStableCallback } from './useStableCallback';

const mounted: Array<{ root: ReturnType<typeof createRoot>; container: HTMLDivElement }> = [];

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount());
    container.remove();
  }
});

describe('useStableCallback', () => {
  it('keeps the same identity across renders and invokes the latest closure', () => {
    (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const identities: Array<(value: number) => number> = [];
    let trigger: () => void = () => {};
    let callback: (value: number) => number = () => 0;

    function Probe() {
      const [value, setValue] = useState(0);
      trigger = () => setValue((n) => n + 1);
      const stable = useStableCallback((input: number) => input + value);
      callback = stable;
      identities.push(stable);
      return null;
    }
    const container = document.createElement('div');
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => { root.render(<Probe />); });
    mounted.push({ root, container });

    const first = callback;
    expect(first(1)).toBe(1);
    act(() => { trigger(); });
    expect(callback).toBe(first);
    expect(identities.every((fn) => fn === first)).toBe(true);
    expect(first(1)).toBe(2);
  });
});
