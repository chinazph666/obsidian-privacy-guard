import type { ViewState, Workspace, WorkspaceLeaf, WorkspaceMobileDrawer, WorkspaceSidedock } from 'obsidian';
import {
  BLANK_VIEW_TYPE,
  PRIVACY_UI_CLASS,
  PRIVACY_VISIBLE_CLASS,
  SEARCH_VIEW_TYPE,
  type ClosedSearchSnapshot,
  type PrivacyGuardSettings,
  type SearchSide,
  type WorkspaceSnapshot,
} from './types';

export { SEARCH_VIEW_TYPE } from './types';

export type SidebarSettings = Pick<PrivacyGuardSettings, 'hideLeftSidebar' | 'hideRightSidebar'>;

export interface RestoredSearchLeaf {
  snapshot: ClosedSearchSnapshot;
  leaf: WorkspaceLeaf;
}

export interface RestoreSearchResult {
  /** Search panes that are attached in their original container again. */
  restored: RestoredSearchLeaf[];
  /** Snapshots that could not be restored and should be retried later. */
  failed: ClosedSearchSnapshot[];
}

type Sidebar = WorkspaceSidedock | WorkspaceMobileDrawer;

/**
 * Owns all Obsidian workspace mutations needed by privacy mode. Keeping this
 * logic isolated makes PrivacyManager straightforward and testable.
 */
export class WorkspaceManager {
  constructor(
    private readonly workspace: Workspace,
    private readonly doc: Document = document,
  ) {}

  /** Capture the active leaf and sidebar state that must be restored on exit. */
  captureSnapshot(settings: SidebarSettings): WorkspaceSnapshot {
    const previousLeaf = this.getPreviousLeaf();
    return {
      previousLeaf,
      previousViewState: previousLeaf ? previousLeaf.getViewState() : null,
      leftCollapsed: settings.hideLeftSidebar ? this.readCollapsed(this.workspace.leftSplit) : null,
      rightCollapsed: settings.hideRightSidebar ? this.readCollapsed(this.workspace.rightSplit) : null,
      closedSearches: [],
    };
  }

  /** Activate the existing blank tab, or create one if it does not exist. */
  async openBlankLeaf(): Promise<WorkspaceLeaf> {
    const existing = this.workspace.getLeavesOfType(BLANK_VIEW_TYPE);
    let leaf: WorkspaceLeaf;

    if (existing.length > 0) {
      leaf = existing[0];
    } else {
      leaf = this.workspace.getLeaf('tab');
      await leaf.setViewState({ type: BLANK_VIEW_TYPE, active: true });
    }

    await this.workspace.revealLeaf(leaf);
    this.workspace.setActiveLeaf(leaf, { focus: true });
    return leaf;
  }

  /** Collapse sidebars according to the current settings. */
  collapseSidebars(settings: SidebarSettings): void {
    if (settings.hideLeftSidebar) {
      this.applyCollapsed(this.workspace.leftSplit, true);
    }
    if (settings.hideRightSidebar) {
      this.applyCollapsed(this.workspace.rightSplit, true);
    }
  }

  /** Restore only the sidebars that were changed when entering privacy mode. */
  restoreSidebars(snapshot: WorkspaceSnapshot): void {
    this.applyCollapsed(this.workspace.leftSplit, snapshot.leftCollapsed);
    this.applyCollapsed(this.workspace.rightSplit, snapshot.rightCollapsed);
  }

  /**
   * Close every open search pane, recording its view state and container so
   * it can be restored later. A leaf that fails to detach stays attached and
   * will simply be reused by restoreSearchPanels.
   */
  closeSearchPanels(): ClosedSearchSnapshot[] {
    const leaves = [...this.workspace.getLeavesOfType(SEARCH_VIEW_TYPE)];
    const snapshots: ClosedSearchSnapshot[] = [];

    for (const leaf of leaves) {
      try {
        snapshots.push({
          side: this.getLeafSide(leaf),
          viewState: leaf.getViewState(),
          leaf,
        });
      } catch (error) {
        console.error('Privacy Guard: failed to capture search pane state', error);
      }
    }

    for (const leaf of leaves) {
      try {
        leaf.detach();
      } catch (error) {
        console.error('Privacy Guard: failed to close search pane', error);
      }
    }

    return snapshots;
  }

  /**
   * Recreate closed search panes in their original container. Never activates
   * leaves unless explicitly requested; restorePreviousLeaf handles focus.
   */
  async restoreSearchPanels(
    snapshots: readonly ClosedSearchSnapshot[],
    options: { activate?: boolean } = {},
  ): Promise<RestoreSearchResult> {
    const restored: RestoredSearchLeaf[] = [];
    const failed: ClosedSearchSnapshot[] = [];
    const used = new Set<WorkspaceLeaf>();
    const activate = options.activate === true;

    for (const snapshot of snapshots) {
      if (!snapshot || snapshot.viewState?.type !== SEARCH_VIEW_TYPE) {
        continue;
      }

      try {
        let leaf: WorkspaceLeaf | null = null;
        if (snapshot.leaf && this.isLeafAttached(snapshot.leaf) && !used.has(snapshot.leaf)) {
          leaf = snapshot.leaf;
        }
        if (!leaf) {
          leaf = this.findReusableSearchLeaf(snapshot, used);
        }
        if (!leaf) {
          leaf = this.createLeafInSide(snapshot.side);
        }
        if (!leaf) {
          console.error(`Privacy Guard: no leaf available to restore search pane in ${snapshot.side}`);
          failed.push(snapshot);
          continue;
        }

        used.add(leaf);
        if (!this.isSameViewState(leaf.getViewState(), snapshot.viewState)) {
          await leaf.setViewState({ ...snapshot.viewState, active: activate });
        }
        restored.push({ snapshot, leaf });
      } catch (error) {
        console.error('Privacy Guard: failed to restore search pane', error);
        failed.push(snapshot);
      }
    }

    return { restored, failed };
  }

  /** Close every blank privacy tab owned by this plugin. */
  closeBlankLeaves(): void {
    const leaves = [...this.workspace.getLeavesOfType(BLANK_VIEW_TYPE)];
    for (const leaf of leaves) {
      leaf.detach();
    }
  }

  /**
   * Restore the previously active leaf. If it no longer exists (for example
   * because it was a search pane that got closed), reuse the search pane
   * restored in its original container, or recreate it from the saved view
   * state as a last resort.
   */
  async restorePreviousLeaf(
    snapshot: WorkspaceSnapshot,
    restoredSearches: readonly RestoredSearchLeaf[] = [],
  ): Promise<void> {
    const previous = snapshot.previousLeaf;

    if (previous && this.isLeafAttached(previous)) {
      try {
        await this.workspace.revealLeaf(previous);
        this.workspace.setActiveLeaf(previous, { focus: true });
        return;
      } catch (error) {
        console.error('Privacy Guard: failed to reveal previous tab, recreating it', error);
      }
    }

    const viewState = snapshot.previousViewState;
    if (!viewState) {
      return;
    }

    if (viewState.type === SEARCH_VIEW_TYPE) {
      const restoredSearch = this.findRestoredSearchLeaf(snapshot, restoredSearches);
      if (restoredSearch && (await this.revealAndActivate(restoredSearch))) {
        return;
      }
      const existing = this.workspace
        .getLeavesOfType(SEARCH_VIEW_TYPE)
        .find((leaf) => this.isSameViewState(leaf.getViewState(), viewState));
      if (existing && (await this.revealAndActivate(existing))) {
        return;
      }
    }

    const leaf = this.workspace.getLeaf('tab');
    await leaf.setViewState({ ...viewState, active: true });
    await this.workspace.revealLeaf(leaf);
    this.workspace.setActiveLeaf(leaf, { focus: true });
  }

  isLeafAttached(leaf: WorkspaceLeaf): boolean {
    let attached = false;
    this.workspace.iterateAllLeaves((candidate) => {
      if (candidate === leaf) {
        attached = true;
      }
    });
    return attached;
  }

  /** Toggle the body class that hides tab headers, extra panes and status items. */
  setPrivacyUiHidden(hidden: boolean): void {
    this.doc.body.classList.toggle(PRIVACY_UI_CLASS, hidden);
    if (hidden) {
      this.markBlankViewPath();
    } else {
      this.clearVisiblePath();
    }
  }

  private markBlankViewPath(): void {
    this.clearVisiblePath();
    const leaf = this.workspace.getLeavesOfType(BLANK_VIEW_TYPE)[0];
    let el: HTMLElement | null = leaf?.view?.containerEl ?? null;
    while (el && el !== this.doc.body) {
      el.classList.add(PRIVACY_VISIBLE_CLASS);
      el = el.parentElement;
    }
  }

  private clearVisiblePath(): void {
    for (const el of this.doc.querySelectorAll(`.${PRIVACY_VISIBLE_CLASS}`)) {
      el.classList.remove(PRIVACY_VISIBLE_CLASS);
    }
  }

  private getPreviousLeaf(): WorkspaceLeaf | null {
    const leaf = this.workspace.getMostRecentLeaf() ?? null;
    if (!leaf) {
      return null;
    }
    if (leaf.view?.getViewType() === BLANK_VIEW_TYPE) {
      return null;
    }
    return leaf;
  }

  private getLeafSide(leaf: WorkspaceLeaf): SearchSide {
    const left = this.workspace.leftSplit;
    const right = this.workspace.rightSplit;
    let item: unknown = (leaf as unknown as { parent?: unknown }).parent ?? null;
    while (item) {
      if (item === left) {
        return 'left';
      }
      if (item === right) {
        return 'right';
      }
      item = (item as { parent?: unknown }).parent ?? null;
    }
    const containerEl = (leaf as unknown as { view?: { containerEl?: HTMLElement } }).view
      ?.containerEl;
    if (containerEl && typeof containerEl.closest === 'function') {
      if (containerEl.closest('.mod-left-split')) {
        return 'left';
      }
      if (containerEl.closest('.mod-right-split')) {
        return 'right';
      }
    }
    return 'main';
  }

  private createLeafInSide(side: SearchSide): WorkspaceLeaf | null {
    if (side === 'left') {
      return this.workspace.getLeftLeaf(false);
    }
    if (side === 'right') {
      return this.workspace.getRightLeaf(false);
    }
    return this.workspace.getLeaf('tab');
  }

  private findReusableSearchLeaf(
    snapshot: ClosedSearchSnapshot,
    used: ReadonlySet<WorkspaceLeaf>,
  ): WorkspaceLeaf | null {
    const candidates = this.workspace
      .getLeavesOfType(SEARCH_VIEW_TYPE)
      .filter((leaf) => !used.has(leaf) && this.getLeafSide(leaf) === snapshot.side);

    const sameState = candidates.find((leaf) =>
      this.isSameViewState(leaf.getViewState(), snapshot.viewState),
    );
    if (sameState) {
      return sameState;
    }
    // A sidebar normally hosts a single search tab; reuse it instead of
    // stacking duplicate search tabs on the same side.
    if (snapshot.side !== 'main') {
      return candidates[0] ?? null;
    }
    return null;
  }

  private findRestoredSearchLeaf(
    snapshot: WorkspaceSnapshot,
    restoredSearches: readonly RestoredSearchLeaf[],
  ): WorkspaceLeaf | null {
    if (restoredSearches.length === 0) {
      return null;
    }
    if (snapshot.previousLeaf) {
      const byOriginalLeaf = restoredSearches.find(
        (entry) => entry.snapshot.leaf === snapshot.previousLeaf,
      );
      if (byOriginalLeaf) {
        return byOriginalLeaf.leaf;
      }
    }
    const target = snapshot.previousViewState;
    if (target) {
      const byViewState = restoredSearches.find((entry) =>
        this.isSameViewState(entry.snapshot.viewState, target),
      );
      if (byViewState) {
        return byViewState.leaf;
      }
    }
    return restoredSearches.length === 1 ? restoredSearches[0].leaf : null;
  }

  private async revealAndActivate(leaf: WorkspaceLeaf): Promise<boolean> {
    if (!this.isLeafAttached(leaf)) {
      return false;
    }
    try {
      await this.workspace.revealLeaf(leaf);
      this.workspace.setActiveLeaf(leaf, { focus: true });
      return true;
    } catch (error) {
      console.error('Privacy Guard: failed to reveal restored search pane', error);
      return false;
    }
  }

  private isSameViewState(a: ViewState, b: ViewState): boolean {
    if (a.type !== b.type) {
      return false;
    }
    return JSON.stringify(a.state ?? {}) === JSON.stringify(b.state ?? {});
  }

  private readCollapsed(sidebar: Sidebar | null | undefined): boolean | null {
    return sidebar && typeof sidebar.collapsed === 'boolean' ? sidebar.collapsed : null;
  }

  private applyCollapsed(sidebar: Sidebar | null | undefined, collapsed: boolean | null): void {
    if (!sidebar || typeof collapsed !== 'boolean') {
      return;
    }
    if (sidebar.collapsed === collapsed) {
      return;
    }
    if (collapsed) {
      sidebar.collapse();
    } else {
      sidebar.expand();
    }
  }
}
