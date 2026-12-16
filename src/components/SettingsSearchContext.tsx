/**
 * React binding for the settings search filter (see ../SUITE-SETTINGS.md).
 *
 * The panel owns the query and the matched ids; tabs and shared primitives ask
 * whether their unit is visible. Units rendered while a query is active return
 * null when they do not match, so the DOM only holds the real, editable
 * controls that matched and the result count can query them directly.
 */
import { createContext, useContext, type ReactNode } from 'react';

interface SettingsSearchState {
  active: boolean;
  matchedIds: ReadonlySet<string>;
}

const SettingsSearchContext = createContext<SettingsSearchState | null>(null);

export function SettingsSearchProvider({
  active,
  matchedIds,
  children,
}: {
  active: boolean;
  matchedIds: ReadonlySet<string>;
  children: ReactNode;
}) {
  return (
    <SettingsSearchContext.Provider value={{ active, matchedIds }}>
      {children}
    </SettingsSearchContext.Provider>
  );
}

export function useSettingsSearchActive(): boolean {
  return useContext(SettingsSearchContext)?.active ?? false;
}

/** True when a query is active and this unit id did not match it. */
export function useSettingsSearchHidden(id?: string): boolean {
  const state = useContext(SettingsSearchContext);
  if (!state?.active || !id) return false;
  return !state.matchedIds.has(id);
}

/** True when a query is active and none of the group ids matched it. */
export function useSettingsSearchGroupHidden(ids: readonly string[]): boolean {
  const state = useContext(SettingsSearchContext);
  if (!state?.active) return false;
  return !ids.some((id) => state.matchedIds.has(id));
}
