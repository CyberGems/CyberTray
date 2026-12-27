import { describe, expect, it } from 'vitest';
import { rovingTargetId } from './rovingKeyboard';

const IDs = ['general', 'appearance', 'shortcuts', 'backups'];

describe('rovingTargetId', () => {
  it('moves in both directions and wraps at the edges', () => {
    expect(rovingTargetId('ArrowDown', IDs, 'general')).toBe('appearance');
    expect(rovingTargetId('ArrowRight', IDs, 'general')).toBe('appearance');
    expect(rovingTargetId('ArrowDown', IDs, 'backups')).toBe('general');
    expect(rovingTargetId('ArrowUp', IDs, 'general')).toBe('backups');
    expect(rovingTargetId('ArrowLeft', IDs, 'general')).toBe('backups');
  });

  it('jumps to the first and last entries with Home and End', () => {
    expect(rovingTargetId('Home', IDs, 'shortcuts')).toBe('general');
    expect(rovingTargetId('End', IDs, 'general')).toBe('backups');
  });

  it('ignores unrelated keys and empty groups', () => {
    expect(rovingTargetId('Enter', IDs, 'general')).toBeNull();
    expect(rovingTargetId('ArrowDown', [], 'general')).toBeNull();
  });
});
