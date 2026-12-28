import type { ActivityMonitor } from './activity-monitor';
import { toPersistedSearchSnapshots } from './search-snapshots';
import type { RestoredSearchLeaf, WorkspaceManager } from './workspace-manager';
import type { ClosedSearchSnapshot, PrivacyGuardSettings, WorkspaceSnapshot } from './types';

export interface PrivacyManagerOptions {
  workspaceManager: WorkspaceManager;
  activityMonitor: ActivityMonitor;
  getSettings: () => PrivacyGuardSettings;
  /** Called after privacy mode becomes active or inactive. */
  onStateChange?: (active: boolean) => void;
  /**
   * Persist closed search pane snapshots while privacy mode is active so they
   * survive a restart. Called with an empty list once restoration succeeds.
   */
  onPendingSearchesChange?: (searches: ClosedSearchSnapshot[]) => void | Promise<void>;
}

/**
 * Coordinates entering and leaving privacy mode:
 *  1. capture the active leaf and sidebar state,
 *  2. open/activate the blank tab,
 *  3. collapse sidebars and close search panes,
 *  4. hide remaining workspace UI via a body class.
 */
export class PrivacyManager {
  private readonly workspaceManager: WorkspaceManager;
  private readonly activityMonitor: ActivityMonitor;
  private readonly getSettings: () => PrivacyGuardSettings;
  private readonly onStateChange?: (active: boolean) => void;
  private readonly onPendingSearchesChange?: (
    searches: ClosedSearchSnapshot[],
  ) => void | Promise<void>;

  private active = false;
  private snapshot: WorkspaceSnapshot | null = null;
  private enteringPromise: Promise<boolean> | null = null;
  private exitingPromise: Promise<boolean> | null = null;

  constructor(options: PrivacyManagerOptions) {
    this.workspaceManager = options.workspaceManager;
    this.activityMonitor = options.activityMonitor;
    this.getSettings = options.getSettings;
    this.onStateChange = options.onStateChange;
    this.onPendingSearchesChange = options.onPendingSearchesChange;
  }

  get isPrivacyMode(): boolean {
    return this.active;
  }

  /** Enter privacy mode. Returns true only if this call activated it. */
  async enterPrivacyMode(): Promise<boolean> {
    if (this.active || this.enteringPromise) {
      return false;
    }

    // Pause synchronously so that events caused by our own workspace changes
    // cannot reset the idle timer, and mouse movement cannot exit.
    this.activityMonitor.pause();

    const task = this.doEnter();
    this.enteringPromise = task;
    try {
      return await task;
    } finally {
      if (this.enteringPromise === task) {
        this.enteringPromise = null;
      }
    }
  }

  /** Leave privacy mode and restore the previous workspace. */
  exitPrivacyMode(): Promise<boolean> {
    if (this.exitingPromise) {
      return this.exitingPromise;
    }
    const task = this.doExit();
    this.exitingPromise = task;
    const clear = (): void => {
      if (this.exitingPromise === task) {
        this.exitingPromise = null;
      }
    };
    void task.then(clear, clear);
    return task;
  }

  /** Stop monitoring and restore the workspace if privacy mode is active. */
  async shutdown(): Promise<void> {
    this.activityMonitor.stop();
    try {
      if (this.enteringPromise) {
        try {
          await this.enteringPromise;
        } catch {
          // Entering already reports its own errors.
        }
      }
      if (this.active) {
        await this.exitPrivacyMode();
      }
    } finally {
      try {
        this.workspaceManager.setPrivacyUiHidden(false);
        this.workspaceManager.closeBlankLeaves();
      } catch (error) {
        console.error('Privacy Guard: failed to clean up workspace', error);
      }
    }
  }

  private async doEnter(): Promise<boolean> {
    const settings = this.getSettings();
    let snapshot: WorkspaceSnapshot | null = null;
    let collapseAttempted = false;

    try {
      snapshot = this.workspaceManager.captureSnapshot(settings);
      await this.workspaceManager.openBlankLeaf();

      if (settings.hideLeftSidebar || settings.hideRightSidebar) {
        this.workspaceManager.collapseSidebars(settings);
        collapseAttempted = true;
      }
      if (settings.hideSearchPanel) {
        snapshot.closedSearches = this.workspaceManager.closeSearchPanels();
        if (snapshot.closedSearches.length > 0) {
          await this.savePendingSearches(snapshot.closedSearches);
        }
      }

      this.workspaceManager.setPrivacyUiHidden(true);
      this.snapshot = snapshot;
      this.active = true;
      this.emitState();
      return true;
    } catch (error) {
      console.error('Privacy Guard: failed to enter privacy mode', error);
      await this.rollbackEnter(snapshot, collapseAttempted);
      this.activityMonitor.resume();
      return false;
    }
  }

  private async rollbackEnter(snapshot: WorkspaceSnapshot | null, collapseAttempted: boolean): Promise<void> {
    if (snapshot) {
      let restoredSearches: RestoredSearchLeaf[] = [];
      if (snapshot.closedSearches.length > 0) {
        try {
          const result = await this.workspaceManager.restoreSearchPanels(
            snapshot.closedSearches,
            { activate: false },
          );
          restoredSearches = result.restored;
          await this.savePendingSearches(result.failed);
        } catch (error) {
          console.error('Privacy Guard: failed to restore search panes during rollback', error);
        }
      }
      try {
        if (snapshot.previousLeaf || snapshot.previousViewState) {
          await this.workspaceManager.restorePreviousLeaf(snapshot, restoredSearches);
        }
      } catch (error) {
        console.error('Privacy Guard: failed to restore previous tab during rollback', error);
      }
      try {
        if (collapseAttempted) {
          this.workspaceManager.restoreSidebars(snapshot);
        }
      } catch (error) {
        console.error('Privacy Guard: failed to roll back sidebar state', error);
      }
    }
    try {
      this.workspaceManager.closeBlankLeaves();
    } catch (error) {
      console.error('Privacy Guard: failed to close blank tab during rollback', error);
    }
    try {
      this.workspaceManager.setPrivacyUiHidden(false);
    } catch (error) {
      console.error('Privacy Guard: failed to reset workspace UI during rollback', error);
    }
  }

  private async doExit(): Promise<boolean> {
    if (this.enteringPromise) {
      try {
        await this.enteringPromise;
      } catch {
        // Entering already reports its own errors.
      }
    }
    if (!this.active || !this.snapshot) {
      return false;
    }

    const snapshot = this.snapshot;
    const settings = this.getSettings();
    let restoredSearches: RestoredSearchLeaf[] = [];

    if (snapshot.closedSearches.length > 0) {
      try {
        const result = await this.workspaceManager.restoreSearchPanels(
          snapshot.closedSearches,
          { activate: false },
        );
        restoredSearches = result.restored;
        await this.savePendingSearches(result.failed);
      } catch (error) {
        console.error('Privacy Guard: failed to restore search panes', error);
      }
    }

    try {
      if (settings.restorePreviousTab) {
        await this.workspaceManager.restorePreviousLeaf(snapshot, restoredSearches);
      }
    } catch (error) {
      console.error('Privacy Guard: failed to restore previous tab', error);
    } finally {
      try {
        this.workspaceManager.restoreSidebars(snapshot);
      } catch (error) {
        console.error('Privacy Guard: failed to restore sidebars', error);
      }
      try {
        if (settings.closeBlankTabOnExit) {
          this.workspaceManager.closeBlankLeaves();
        }
      } catch (error) {
        console.error('Privacy Guard: failed to close blank tab', error);
      }
      this.workspaceManager.setPrivacyUiHidden(false);
      this.snapshot = null;
      this.active = false;
      this.emitState();
      this.activityMonitor.resume();
    }

    return true;
  }

  private async savePendingSearches(searches: readonly ClosedSearchSnapshot[]): Promise<void> {
    if (!this.onPendingSearchesChange) {
      return;
    }
    try {
      await this.onPendingSearchesChange(toPersistedSearchSnapshots(searches));
    } catch (error) {
      console.error('Privacy Guard: failed to persist pending search panes', error);
    }
  }

  private emitState(): void {
    try {
      this.onStateChange?.(this.active);
    } catch (error) {
      console.error('Privacy Guard: state change listener failed', error);
    }
  }
}
