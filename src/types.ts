import type { ViewState, WorkspaceLeaf } from 'obsidian';

/** Custom view type used for the blank privacy tab. */
export const BLANK_VIEW_TYPE = 'privacy-guard-blank';

/** Built-in view type used by Obsidian's core search plugin. */
export const SEARCH_VIEW_TYPE = 'search';

/** Body class applied while privacy mode is active; used by styles.css. */
export const PRIVACY_UI_CLASS = 'privacy-guard-active';

/** Marks the blank view and its ancestors so styles.css can keep them visible. */
export const PRIVACY_VISIBLE_CLASS = 'privacy-guard-visible';

export const MIN_IDLE_TIMEOUT_SECONDS = 1;
export const MAX_IDLE_TIMEOUT_SECONDS = 86400;

export interface PrivacyGuardSettings {
  /** Enables idle detection and automatic privacy mode. */
  enabled: boolean;
  /** Seconds of inactivity before privacy mode activates. */
  idleTimeoutSeconds: number;
  hideLeftSidebar: boolean;
  hideRightSidebar: boolean;
  hideSearchPanel: boolean;
  restorePreviousTab: boolean;
  /** Close the blank tab when leaving privacy mode. */
  closeBlankTabOnExit: boolean;
  showStatusIndicator: boolean;
}

export const DEFAULT_SETTINGS: PrivacyGuardSettings = {
  enabled: true,
  idleTimeoutSeconds: 60,
  hideLeftSidebar: true,
  hideRightSidebar: true,
  hideSearchPanel: true,
  restorePreviousTab: true,
  closeBlankTabOnExit: true,
  showStatusIndicator: true,
};

/** Container a closed search pane originally lived in. */
export type SearchSide = 'left' | 'right' | 'main';

export interface ClosedSearchSnapshot {
  side: SearchSide;
  viewState: ViewState;
  /** Original leaf when still in the same session; never persisted. */
  leaf?: WorkspaceLeaf;
}

export interface WorkspaceSnapshot {
  /** Active main-area leaf before privacy mode, or null if none/blank. */
  previousLeaf: WorkspaceLeaf | null;
  /** Serializable view state of the previous leaf, used if it gets detached. */
  previousViewState: ViewState | null;
  /** Left sidebar collapsed state before privacy mode, or null if untouched. */
  leftCollapsed: boolean | null;
  /** Right sidebar collapsed state before privacy mode, or null if untouched. */
  rightCollapsed: boolean | null;
  /** Search panes closed when entering privacy mode. */
  closedSearches: ClosedSearchSnapshot[];
}
