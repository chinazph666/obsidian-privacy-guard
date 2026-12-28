import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityMonitor } from '../src/activity-monitor';
import { PrivacyManager } from '../src/privacy-manager';
import { WorkspaceManager } from '../src/workspace-manager';
import {
  BLANK_VIEW_TYPE,
  DEFAULT_SETTINGS,
  PRIVACY_UI_CLASS,
  type ClosedSearchSnapshot,
  type PrivacyGuardSettings,
} from '../src/types';
import { FakeLeaf, FakeWorkspace } from './helpers/fake-workspace';

function setup(options: { settings?: Partial<PrivacyGuardSettings>; timeoutMs?: number } = {}) {
  const workspace = new FakeWorkspace();
  const first = workspace.addRootLeaf('markdown', { file: 'secret.md' });
  const second = workspace.addRootLeaf('markdown', { file: 'other.md' });
  workspace.setActiveLeaf(first.asLeaf(), { focus: true });
  const searchLeaf = workspace.addSidebarLeaf('search', { query: 'top secret' });

  const settings: PrivacyGuardSettings = {
    ...DEFAULT_SETTINGS,
    idleTimeoutSeconds: (options.timeoutMs ?? 5000) / 1000,
    ...options.settings,
  };
  const workspaceManager = new WorkspaceManager(workspace.asWorkspace(), document);
  let privacyManager!: PrivacyManager;
  const activityMonitor = new ActivityMonitor({
    workspace: workspace.asWorkspace(),
    document,
    onIdle: () => {
      void privacyManager.enterPrivacyMode();
    },
    getTimeoutMs: () => settings.idleTimeoutSeconds * 1000,
    throttleMs: 0,
  });
  const states: boolean[] = [];
  const pendingSaves: ClosedSearchSnapshot[][] = [];
  privacyManager = new PrivacyManager({
    workspaceManager,
    activityMonitor,
    getSettings: () => settings,
    onStateChange: (active) => states.push(active),
    onPendingSearchesChange: (searches) => {
      pendingSaves.push(searches);
    },
  });

  return {
    workspace,
    first,
    second,
    searchLeaf,
    settings,
    workspaceManager,
    activityMonitor,
    privacyManager,
    states,
    pendingSaves,
  };
}

function searchLeaves(workspace: FakeWorkspace): FakeLeaf[] {
  return workspace
    .getLeavesOfType('search')
    .map((leaf) => workspace.findFakeLeaf(leaf))
    .filter((leaf): leaf is FakeLeaf => Boolean(leaf));
}

function blankLeaves(workspace: FakeWorkspace): FakeLeaf[] {
  return workspace
    .getLeavesOfType(BLANK_VIEW_TYPE)
    .map((leaf) => workspace.findFakeLeaf(leaf))
    .filter((leaf): leaf is FakeLeaf => Boolean(leaf));
}

describe('PrivacyManager', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('enters privacy mode automatically when the idle timeout elapses', async () => {
    const harness = setup();
    harness.activityMonitor.start();

    await vi.advanceTimersByTimeAsync(4999);
    expect(harness.privacyManager.isPrivacyMode).toBe(false);

    await vi.advanceTimersByTimeAsync(1);

    expect(harness.privacyManager.isPrivacyMode).toBe(true);
    expect(harness.states).toEqual([true]);
    expect(harness.activityMonitor.isPaused()).toBe(true);
    expect(blankLeaves(harness.workspace)).toHaveLength(1);
    expect(harness.workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);
    expect(harness.workspace.leftSplit.collapsed).toBe(true);
    expect(harness.workspace.rightSplit.collapsed).toBe(true);
    expect(harness.searchLeaf.detached).toBe(true);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(true);
    expect(harness.first.detached).toBe(false);
  });

  it('ignores mouse, keyboard, and workspace events while privacy mode is active', async () => {
    const harness = setup();
    harness.activityMonitor.start();
    await vi.advanceTimersByTimeAsync(5000);
    expect(harness.privacyManager.isPrivacyMode).toBe(true);
    const activeBlank = harness.workspace.activeLeaf;

    document.dispatchEvent(new Event('mousemove'));
    document.dispatchEvent(new Event('mousedown'));
    document.dispatchEvent(new Event('keydown'));
    harness.workspace.trigger('active-leaf-change', activeBlank?.asLeaf() ?? null);
    harness.workspace.trigger('file-open', null);
    await vi.advanceTimersByTimeAsync(60000);

    expect(harness.privacyManager.isPrivacyMode).toBe(true);
    expect(harness.workspace.activeLeaf).toBe(activeBlank);
    expect(harness.states).toEqual([true]);
    expect(harness.activityMonitor.isPaused()).toBe(true);
  });

  it('restores the previous tab, sidebars, and blank tab handling on manual exit', async () => {
    const harness = setup();
    harness.activityMonitor.start();

    await expect(harness.privacyManager.enterPrivacyMode()).resolves.toBe(true);
    expect(harness.privacyManager.isPrivacyMode).toBe(true);
    expect(blankLeaves(harness.workspace)).toHaveLength(1);

    await expect(harness.privacyManager.exitPrivacyMode()).resolves.toBe(true);

    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    expect(harness.workspace.activeLeaf).toBe(harness.first);
    expect(harness.workspace.leftSplit.collapsed).toBe(false);
    expect(harness.workspace.rightSplit.collapsed).toBe(false);
    expect(blankLeaves(harness.workspace)).toHaveLength(0);
    expect(searchLeaves(harness.workspace)).toHaveLength(1);
    const restoredSearch = searchLeaves(harness.workspace)[0];
    expect(restoredSearch.side).toBe('left');
    expect(restoredSearch.state).toEqual({ query: 'top secret' });
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(harness.activityMonitor.isRunning()).toBe(true);
    expect(harness.activityMonitor.isPaused()).toBe(false);
    expect(harness.states).toEqual([true, false]);
    expect(harness.pendingSaves[harness.pendingSaves.length - 1]).toEqual([]);

    await vi.advanceTimersByTimeAsync(4999);
    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(harness.privacyManager.isPrivacyMode).toBe(true);
  });

  it('is a no-op when already active or when exiting while inactive', async () => {
    const harness = setup();

    await expect(harness.privacyManager.exitPrivacyMode()).resolves.toBe(false);
    expect(harness.states).toEqual([]);

    await expect(harness.privacyManager.enterPrivacyMode()).resolves.toBe(true);
    const snapshot = harness.workspace.activeLeaf;
    await expect(harness.privacyManager.enterPrivacyMode()).resolves.toBe(false);

    expect(harness.workspace.activeLeaf).toBe(snapshot);
    expect(blankLeaves(harness.workspace)).toHaveLength(1);
    expect(harness.workspace.getLeafCalls).toEqual(['tab']);
    expect(harness.states).toEqual([true]);

    await expect(harness.privacyManager.exitPrivacyMode()).resolves.toBe(true);
    await expect(harness.privacyManager.exitPrivacyMode()).resolves.toBe(false);
    expect(harness.states).toEqual([true, false]);
    expect(harness.workspace.activeLeaf).toBe(harness.first);
  });

  it('does not restore the previous tab when Restore Previous Tab is disabled', async () => {
    const harness = setup({ settings: { restorePreviousTab: false } });
    const restoreSpy = vi.spyOn(harness.workspaceManager, 'restorePreviousLeaf');

    await harness.privacyManager.enterPrivacyMode();
    await harness.privacyManager.exitPrivacyMode();

    expect(restoreSpy).not.toHaveBeenCalled();
    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    expect(blankLeaves(harness.workspace)).toHaveLength(0);
    expect(harness.workspace.activeLeaf?.viewType).toBe('markdown');
    expect(harness.workspace.activeLeaf).not.toBe(harness.first);
  });

  it('keeps the blank tab open when Close Blank Tab On Exit is disabled', async () => {
    const harness = setup({ settings: { closeBlankTabOnExit: false } });

    await harness.privacyManager.enterPrivacyMode();
    await harness.privacyManager.exitPrivacyMode();

    expect(harness.workspace.activeLeaf).toBe(harness.first);
    expect(blankLeaves(harness.workspace)).toHaveLength(1);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(harness.privacyManager.isPrivacyMode).toBe(false);

    await harness.privacyManager.enterPrivacyMode();
    expect(harness.workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);
    expect(harness.workspace.getLeafCalls).toEqual(['tab']);

    await harness.privacyManager.exitPrivacyMode();
    expect(harness.workspace.activeLeaf).toBe(harness.first);
    expect(blankLeaves(harness.workspace)).toHaveLength(1);
  });

  it('can keep the blank tab active when restore is off and closing is off', async () => {
    const harness = setup({ settings: { restorePreviousTab: false, closeBlankTabOnExit: false } });

    await harness.privacyManager.enterPrivacyMode();
    await harness.privacyManager.exitPrivacyMode();

    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    expect(harness.workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);
    expect(blankLeaves(harness.workspace)).toHaveLength(1);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
  });

  it('leaves the left sidebar and search alone when those protections are disabled', async () => {
    const harness = setup({
      settings: { hideLeftSidebar: false, hideRightSidebar: true, hideSearchPanel: false },
    });
    const restoreSpy = vi.spyOn(harness.workspaceManager, 'restoreSearchPanels');

    await harness.privacyManager.enterPrivacyMode();
    expect(harness.workspace.leftSplit.collapsed).toBe(false);
    expect(harness.workspace.leftSplit.collapseCalls).toBe(0);
    expect(harness.workspace.rightSplit.collapsed).toBe(true);
    expect(harness.searchLeaf.detached).toBe(false);

    await harness.privacyManager.exitPrivacyMode();
    expect(harness.workspace.leftSplit.collapsed).toBe(false);
    expect(harness.workspace.leftSplit.expandCalls).toBe(0);
    expect(harness.workspace.rightSplit.collapsed).toBe(false);
    expect(harness.searchLeaf.detached).toBe(false);
    expect(restoreSpy).not.toHaveBeenCalled();
    expect(harness.pendingSaves).toEqual([]);
  });

  it('restores a sidebar that was already collapsed before entering', async () => {
    const harness = setup();
    harness.workspace.leftSplit.collapsed = true;
    harness.workspace.rightSplit.collapsed = false;

    await harness.privacyManager.enterPrivacyMode();
    expect(harness.workspace.leftSplit.collapsed).toBe(true);
    expect(harness.workspace.leftSplit.collapseCalls).toBe(0);
    expect(harness.workspace.rightSplit.collapsed).toBe(true);

    await harness.privacyManager.exitPrivacyMode();
    expect(harness.workspace.leftSplit.collapsed).toBe(true);
    expect(harness.workspace.leftSplit.expandCalls).toBe(0);
    expect(harness.workspace.rightSplit.collapsed).toBe(false);
    expect(harness.workspace.rightSplit.expandCalls).toBe(1);
  });

  it('restores a previous search tab once, in its container, and focuses it', async () => {
    const harness = setup();
    const mainSearch = harness.workspace.addRootLeaf('search', { query: 'my secret query' });
    harness.workspace.setActiveLeaf(mainSearch.asLeaf(), { focus: true });

    await harness.privacyManager.enterPrivacyMode();
    expect(mainSearch.detached).toBe(true);
    expect(harness.searchLeaf.detached).toBe(true);
    expect(harness.workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);

    await harness.privacyManager.exitPrivacyMode();

    const restored = harness.workspace.activeLeaf!;
    expect(restored).not.toBe(mainSearch);
    expect(restored.detached).toBe(false);
    expect(restored.viewType).toBe('search');
    expect(restored.state).toEqual({ query: 'my secret query' });
    expect(harness.workspace.findFakeLeaf(restored.asLeaf())?.side).toBe('main');
    expect(harness.workspace.setActiveLeafCalls[harness.workspace.setActiveLeafCalls.length - 1]?.params).toEqual({ focus: true });

    const searches = searchLeaves(harness.workspace);
    expect(searches.filter((leaf) => leaf.side === 'main')).toHaveLength(1);
    expect(searches.filter((leaf) => leaf.side === 'left')).toHaveLength(1);
    expect(harness.pendingSaves[harness.pendingSaves.length - 1]).toEqual([]);
  });

  it('persists closed search panes while protected and restores them without duplicates across cycles', async () => {
    const harness = setup();

    await harness.privacyManager.enterPrivacyMode();
    expect(harness.pendingSaves).toEqual([
      [{ side: 'left', viewState: { type: 'search', state: { query: 'top secret' } } }],
    ]);
    expect(JSON.stringify(harness.pendingSaves[0])).not.toContain('leaf');

    await harness.privacyManager.exitPrivacyMode();
    expect(harness.pendingSaves[harness.pendingSaves.length - 1]).toEqual([]);

    await harness.privacyManager.enterPrivacyMode();
    expect(searchLeaves(harness.workspace)).toEqual([]);
    await harness.privacyManager.exitPrivacyMode();

    const searches = searchLeaves(harness.workspace);
    expect(searches).toHaveLength(1);
    expect(searches[0].side).toBe('left');
    expect(searches[0].state).toEqual({ query: 'top secret' });
  });

  it('keeps privacy mode working when persisting pending searches fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const harness = setup();
    const callback = vi.fn(() => {
      throw new Error('disk full');
    });
    const manager = new PrivacyManager({
      workspaceManager: harness.workspaceManager,
      activityMonitor: harness.activityMonitor,
      getSettings: () => harness.settings,
      onPendingSearchesChange: callback,
    });

    await expect(manager.enterPrivacyMode()).resolves.toBe(true);
    expect(manager.isPrivacyMode).toBe(true);
    expect(harness.searchLeaf.detached).toBe(true);
    expect(callback).toHaveBeenCalledTimes(1);

    await expect(manager.exitPrivacyMode()).resolves.toBe(true);
    expect(manager.isPrivacyMode).toBe(false);
    expect(searchLeaves(harness.workspace)).toHaveLength(1);
    expect(searchLeaves(harness.workspace)[0].state).toEqual({ query: 'top secret' });
    expect(callback).toHaveBeenCalledTimes(2);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('keeps failed search restores persisted for a later retry', async () => {
    const harness = setup();
    const failed = [
      { side: 'left' as const, viewState: { type: 'search', state: { query: 'top secret' } } },
    ];
    vi.spyOn(harness.workspaceManager, 'restoreSearchPanels').mockResolvedValueOnce({
      restored: [],
      failed,
    });

    await harness.privacyManager.enterPrivacyMode();
    await harness.privacyManager.exitPrivacyMode();

    expect(harness.pendingSaves[harness.pendingSaves.length - 1]).toEqual([
      { side: 'left', viewState: { type: 'search', state: { query: 'top secret' } } },
    ]);
  });

  it('rolls back and resumes monitoring when opening the blank tab fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const harness = setup();
    harness.activityMonitor.start();
    vi.spyOn(harness.workspaceManager, 'openBlankLeaf').mockRejectedValueOnce(new Error('boom'));

    await expect(harness.privacyManager.enterPrivacyMode()).resolves.toBe(false);

    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    expect(harness.states).toEqual([]);
    expect(harness.workspace.activeLeaf).toBe(harness.first);
    expect(blankLeaves(harness.workspace)).toHaveLength(0);
    expect(harness.workspace.leftSplit.collapsed).toBe(false);
    expect(harness.workspace.rightSplit.collapsed).toBe(false);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(harness.activityMonitor.isRunning()).toBe(true);
    expect(harness.activityMonitor.isPaused()).toBe(false);
    expect(errorSpy).toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5000);
    expect(harness.privacyManager.isPrivacyMode).toBe(true);
  });

  it('rolls back sidebars, blank tab, and active leaf when a later step fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const harness = setup();
    harness.activityMonitor.start();
    vi.spyOn(harness.workspaceManager, 'closeSearchPanels').mockImplementationOnce(() => {
      throw new Error('close search failed');
    });

    await expect(harness.privacyManager.enterPrivacyMode()).resolves.toBe(false);

    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    expect(harness.states).toEqual([]);
    expect(harness.workspace.activeLeaf).toBe(harness.first);
    expect(blankLeaves(harness.workspace)).toHaveLength(0);
    expect(harness.workspace.leftSplit.collapsed).toBe(false);
    expect(harness.workspace.rightSplit.collapsed).toBe(false);
    expect(harness.searchLeaf.detached).toBe(false);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(harness.activityMonitor.isPaused()).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('rolls back closed search panes and clears pending state when a later step fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const harness = setup();
    harness.activityMonitor.start();
    vi.spyOn(harness.workspaceManager, 'setPrivacyUiHidden').mockImplementationOnce(() => {
      throw new Error('ui hide failed');
    });

    await expect(harness.privacyManager.enterPrivacyMode()).resolves.toBe(false);

    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    expect(harness.workspace.activeLeaf).toBe(harness.first);
    expect(blankLeaves(harness.workspace)).toHaveLength(0);
    expect(harness.workspace.leftSplit.collapsed).toBe(false);
    expect(blankLeaves(harness.workspace)).toHaveLength(0);
    expect(searchLeaves(harness.workspace)).toHaveLength(1);
    const restored = searchLeaves(harness.workspace)[0];
    expect(restored.side).toBe('left');
    expect(restored.state).toEqual({ query: 'top secret' });
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(harness.activityMonitor.isRunning()).toBe(true);
    expect(harness.activityMonitor.isPaused()).toBe(false);
    expect(harness.pendingSaves[0]).toEqual([
      { side: 'left', viewState: { type: 'search', state: { query: 'top secret' } } },
    ]);
    expect(harness.pendingSaves[harness.pendingSaves.length - 1]).toEqual([]);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('waits for an in-flight enter when exit is requested', async () => {
    const harness = setup();
    const originalOpen = harness.workspaceManager.openBlankLeaf.bind(harness.workspaceManager);
    let releaseOpen!: () => void;
    vi.spyOn(harness.workspaceManager, 'openBlankLeaf').mockImplementationOnce(
      () =>
        new Promise((resolve, reject) => {
          releaseOpen = () => {
            originalOpen().then(resolve, reject);
          };
        }),
    );

    const enterPromise = harness.privacyManager.enterPrivacyMode();
    const exitPromise = harness.privacyManager.exitPrivacyMode();
    releaseOpen();

    await expect(enterPromise).resolves.toBe(true);
    await expect(exitPromise).resolves.toBe(true);

    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    expect(harness.workspace.activeLeaf).toBe(harness.first);
    expect(blankLeaves(harness.workspace)).toHaveLength(0);
    expect(harness.states).toEqual([true, false]);
  });

  it('keeps working if a state change listener throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const harness = setup();
    const throwingManager = new PrivacyManager({
      workspaceManager: harness.workspaceManager,
      activityMonitor: harness.activityMonitor,
      getSettings: () => harness.settings,
      onStateChange: () => {
        throw new Error('listener failed');
      },
    });

    await expect(throwingManager.enterPrivacyMode()).resolves.toBe(true);
    expect(throwingManager.isPrivacyMode).toBe(true);
    await expect(throwingManager.exitPrivacyMode()).resolves.toBe(true);
    expect(throwingManager.isPrivacyMode).toBe(false);
    expect(errorSpy).toHaveBeenCalled();
  });

  it('shutdown restores the workspace, closes blank tabs, and stops monitoring', async () => {
    const harness = setup();
    harness.activityMonitor.start();
    await harness.privacyManager.enterPrivacyMode();
    expect(harness.privacyManager.isPrivacyMode).toBe(true);

    await harness.privacyManager.shutdown();

    expect(harness.privacyManager.isPrivacyMode).toBe(false);
    expect(harness.activityMonitor.isRunning()).toBe(false);
    expect(harness.activityMonitor.isPaused()).toBe(false);
    expect(harness.workspace.activeLeaf).toBe(harness.first);
    expect(blankLeaves(harness.workspace)).toHaveLength(0);
    expect(harness.workspace.leftSplit.collapsed).toBe(false);
    expect(harness.workspace.rightSplit.collapsed).toBe(false);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
  });

  it('shutdown without active privacy mode just stops monitoring and cleans up UI state', async () => {
    const harness = setup();
    harness.activityMonitor.start();
    harness.workspaceManager.setPrivacyUiHidden(true);

    await harness.privacyManager.shutdown();

    expect(harness.activityMonitor.isRunning()).toBe(false);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(harness.states).toEqual([]);
  });
});
