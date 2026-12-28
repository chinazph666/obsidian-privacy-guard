import type { Workspace, WorkspaceLeaf, WorkspaceMobileDrawer, WorkspaceSidedock } from 'obsidian';
import {
  BLANK_VIEW_TYPE,
  PRIVACY_UI_CLASS,
  PRIVACY_VISIBLE_CLASS,
  type PrivacyGuardSettings,
  type WorkspaceSnapshot,
} from './types';

export const SEARCH_VIEW_TYPE = 'search';

export type SidebarSettings = Pick<PrivacyGuardSettings, 'hideLeftSidebar' | 'hideRightSidebar'>;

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

  /** Close every open search pane. */
  closeSearchPanel(): void {
    const leaves = [...this.workspace.getLeavesOfType(SEARCH_VIEW_TYPE)];
    for (const leaf of leaves) {
      leaf.detach();
    }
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
   * because it was a search pane that got closed), recreate it from the saved
   * view state.
   */
  async restorePreviousLeaf(snapshot: WorkspaceSnapshot): Promise<void> {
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
