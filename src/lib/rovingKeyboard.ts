/**
 * Shared roving-focus keyboard resolution for tablists and radiogroups.
 * Arrow keys wrap, Home and End jump to the edges; any other key returns null.
 */
export function rovingTargetId(
  key: string,
  ids: readonly string[],
  currentId: string,
): string | null {
  if (ids.length === 0) return null;
  const index = Math.max(0, ids.indexOf(currentId));
  let next = -1;
  if (key === 'ArrowRight' || key === 'ArrowDown') next = (index + 1) % ids.length;
  else if (key === 'ArrowLeft' || key === 'ArrowUp') next = (index - 1 + ids.length) % ids.length;
  else if (key === 'Home') next = 0;
  else if (key === 'End') next = ids.length - 1;
  return next < 0 ? null : ids[next];
}
