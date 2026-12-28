import {
  SEARCH_VIEW_TYPE,
  type ClosedSearchSnapshot,
  type SearchSide,
} from './types';

/** Reserved top-level key in the plugin's data.json for pending search restores. */
export const PENDING_SEARCHES_KEY = 'pendingSearchRestore';

const MAX_PENDING_SEARCHES = 50;
const SEARCH_SIDES: readonly SearchSide[] = ['left', 'right', 'main'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Strip runtime leaf references so the snapshots can be persisted as JSON. */
export function toPersistedSearchSnapshots(
  searches: readonly ClosedSearchSnapshot[],
): ClosedSearchSnapshot[] {
  return searches.map(({ side, viewState }) => ({
    side,
    viewState: {
      type: SEARCH_VIEW_TYPE,
      state: isRecord(viewState.state) ? { ...viewState.state } : {},
    },
  }));
}

/** Read and validate pending search snapshots from persisted plugin data. */
export function readPendingSearches(raw: unknown): ClosedSearchSnapshot[] {
  if (!isRecord(raw)) {
    return [];
  }
  const value = raw[PENDING_SEARCHES_KEY];
  if (!Array.isArray(value)) {
    return [];
  }

  const result: ClosedSearchSnapshot[] = [];
  for (const item of value) {
    if (result.length >= MAX_PENDING_SEARCHES) {
      break;
    }
    if (!isRecord(item)) {
      continue;
    }
    const side = item.side;
    if (typeof side !== 'string' || !(SEARCH_SIDES as readonly string[]).includes(side)) {
      continue;
    }
    const viewState = item.viewState;
    if (!isRecord(viewState) || viewState.type !== SEARCH_VIEW_TYPE) {
      continue;
    }
    const state = isRecord(viewState.state) ? { ...viewState.state } : {};
    result.push({
      side: side as SearchSide,
      viewState: { type: SEARCH_VIEW_TYPE, state },
    });
  }
  return result;
}
