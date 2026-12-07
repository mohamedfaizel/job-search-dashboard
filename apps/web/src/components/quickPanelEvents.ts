import type { SavedSearch } from '@jobsearch/data';

/** The tabs of the Quick panel. */
export type QuickTab = 'oneClick' | 'queue' | 'saved';

/** Any page can open the Quick panel at a tab (the button lives in the top bar). */
export const OPEN_QUICK_PANEL = 'jobsearch:open-quick-panel';
/** "Edit" on a saved search in the Quick panel, heard by the Job Market page when it is open. */
export const EDIT_SAVED_SEARCH = 'jobsearch:edit-saved-search';

export function openQuickPanel(tab: QuickTab): void {
  window.dispatchEvent(new CustomEvent<QuickTab>(OPEN_QUICK_PANEL, { detail: tab }));
}

export function editSavedSearch(search: SavedSearch): void {
  window.dispatchEvent(new CustomEvent<SavedSearch>(EDIT_SAVED_SEARCH, { detail: search }));
}
