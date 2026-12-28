import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceManager } from '../src/workspace-manager';
import { BLANK_VIEW_TYPE, PRIVACY_UI_CLASS, PRIVACY_VISIBLE_CLASS, type WorkspaceSnapshot } from '../src/types';
import { FakeLeaf, FakeWorkspace } from './helpers/fake-workspace';

function createManager(workspace: FakeWorkspace): WorkspaceManager {
  return new WorkspaceManager(workspace.asWorkspace(), document);
}

describe('WorkspaceManager', () => {
  beforeEach(() => {
    document.body.className = '';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('captures the active main-area leaf, its view state, and sidebar states', () => {
    const workspace = new FakeWorkspace();
    const first = workspace.addRootLeaf('markdown', { file: 'first.md', mode: 'source' });
    workspace.addRootLeaf('markdown', { file: 'second.md' });
    workspace.setActiveLeaf(first.asLeaf(), { focus: true });
    workspace.leftSplit.collapsed = false;
    workspace.rightSplit.collapsed = true;

    const manager = createManager(workspace);
    const snapshot = manager.captureSnapshot({ hideLeftSidebar: true, hideRightSidebar: true });

    expect(snapshot.previousLeaf).toBe(first.asLeaf());
    expect(snapshot.previousViewState).toEqual({
      type: 'markdown',
      state: { file: 'first.md', mode: 'source' },
    });
    expect(snapshot.leftCollapsed).toBe(false);
    expect(snapshot.rightCollapsed).toBe(true);
  });

  it('does not record sidebar state for sidebars that will not be hidden', () => {
    const workspace = new FakeWorkspace();
    workspace.addRootLeaf('markdown');
    workspace.leftSplit.collapsed = false;
    workspace.rightSplit.collapsed = true;
    const manager = createManager(workspace);

    const snapshot = manager.captureSnapshot({ hideLeftSidebar: false, hideRightSidebar: false });

    expect(snapshot.leftCollapsed).toBeNull();
    expect(snapshot.rightCollapsed).toBeNull();
  });

  it('treats a blank view as having no previous tab', () => {
    const workspace = new FakeWorkspace();
    workspace.addRootLeaf(BLANK_VIEW_TYPE);
    const manager = createManager(workspace);

    const snapshot = manager.captureSnapshot({ hideLeftSidebar: true, hideRightSidebar: true });

    expect(snapshot.previousLeaf).toBeNull();
    expect(snapshot.previousViewState).toBeNull();
  });

  it('captures an empty snapshot when there is no main-area leaf', () => {
    const workspace = new FakeWorkspace();
    const manager = createManager(workspace);

    const snapshot = manager.captureSnapshot({ hideLeftSidebar: true, hideRightSidebar: true });

    expect(snapshot.previousLeaf).toBeNull();
    expect(snapshot.previousViewState).toBeNull();
  });

  it('creates, reveals, and activates a blank leaf when none exists', async () => {
    const workspace = new FakeWorkspace();
    workspace.addRootLeaf('markdown', { file: 'note.md' });
    const manager = createManager(workspace);

    const leaf = await manager.openBlankLeaf();
    const fakeLeaf = workspace.findFakeLeaf(leaf)!;

    expect(workspace.getLeafCalls).toEqual(['tab']);
    expect(fakeLeaf.viewType).toBe(BLANK_VIEW_TYPE);
    expect(fakeLeaf.setViewStateCalls).toEqual([{ type: BLANK_VIEW_TYPE, active: true }]);
    expect(fakeLeaf.revealCount).toBe(1);
    expect(workspace.activeLeaf).toBe(fakeLeaf);
    expect(workspace.mostRecentRootLeaf).toBe(fakeLeaf);
    expect(workspace.setActiveLeafCalls[workspace.setActiveLeafCalls.length - 1]?.params).toEqual({ focus: true });
  });

  it('reuses an existing blank leaf without creating a new tab', async () => {
    const workspace = new FakeWorkspace();
    const note = workspace.addRootLeaf('markdown', { file: 'note.md' });
    const existingBlank = workspace.addRootLeaf(BLANK_VIEW_TYPE);
    workspace.setActiveLeaf(note.asLeaf(), { focus: true });
    const manager = createManager(workspace);

    const leaf = await manager.openBlankLeaf();

    expect(leaf).toBe(existingBlank.asLeaf());
    expect(workspace.getLeafCalls).toEqual([]);
    expect(existingBlank.revealCount).toBe(1);
    expect(existingBlank.setViewStateCalls).toEqual([]);
    expect(workspace.activeLeaf).toBe(existingBlank);
  });

  it('collapses only the sidebars enabled in settings', () => {
    const workspace = new FakeWorkspace();
    const manager = createManager(workspace);

    manager.collapseSidebars({ hideLeftSidebar: true, hideRightSidebar: false });

    expect(workspace.leftSplit.collapsed).toBe(true);
    expect(workspace.leftSplit.collapseCalls).toBe(1);
    expect(workspace.rightSplit.collapsed).toBe(false);
    expect(workspace.rightSplit.collapseCalls).toBe(0);
  });

  it('restores sidebar states recorded in the snapshot and ignores untouched ones', () => {
    const workspace = new FakeWorkspace();
    workspace.leftSplit.collapsed = true;
    workspace.rightSplit.collapsed = false;
    const manager = createManager(workspace);
    const snapshot: WorkspaceSnapshot = {
      previousLeaf: null,
      previousViewState: null,
      leftCollapsed: false,
      rightCollapsed: true,
      closedSearches: [],
    };

    manager.restoreSidebars(snapshot);

    expect(workspace.leftSplit.collapsed).toBe(false);
    expect(workspace.leftSplit.expandCalls).toBe(1);
    expect(workspace.rightSplit.collapsed).toBe(true);
    expect(workspace.rightSplit.collapseCalls).toBe(1);

    const untouched: WorkspaceSnapshot = {
      previousLeaf: null,
      previousViewState: null,
      leftCollapsed: null,
      rightCollapsed: null,
      closedSearches: [],
    };
    workspace.leftSplit.collapsed = true;
    workspace.rightSplit.collapsed = false;
    manager.restoreSidebars(untouched);
    expect(workspace.leftSplit.collapsed).toBe(true);
    expect(workspace.rightSplit.collapsed).toBe(false);
  });

  it('does not call collapse/expand when the sidebar is already in the target state', () => {
    const workspace = new FakeWorkspace();
    workspace.leftSplit.collapsed = true;
    workspace.rightSplit.collapsed = false;
    const manager = createManager(workspace);

    manager.restoreSidebars({
      previousLeaf: null,
      previousViewState: null,
      leftCollapsed: true,
      rightCollapsed: false,
      closedSearches: [],
    });

    expect(workspace.leftSplit.collapseCalls).toBe(0);
    expect(workspace.leftSplit.expandCalls).toBe(0);
    expect(workspace.rightSplit.collapseCalls).toBe(0);
    expect(workspace.rightSplit.expandCalls).toBe(0);
  });

  it('records and closes every search leaf with its container and view state', () => {
    const workspace = new FakeWorkspace();
    const note = workspace.addRootLeaf('markdown');
    const leftSearch = workspace.addLeftSidebarLeaf('search', { query: 'left secret' });
    const rightSearch = workspace.addRightSidebarLeaf('search', { query: 'right secret' });
    const mainSearch = workspace.addRootLeaf('search', { query: 'other' });
    const manager = createManager(workspace);

    const closed = manager.closeSearchPanels();

    expect(closed).toHaveLength(3);
    expect(closed[0]).toMatchObject({
      side: 'left',
      viewState: { type: 'search', state: { query: 'left secret' } },
    });
    expect(closed[0].leaf).toBe(leftSearch.asLeaf());
    expect(closed[1]).toMatchObject({
      side: 'right',
      viewState: { type: 'search', state: { query: 'right secret' } },
    });
    expect(closed[2]).toMatchObject({
      side: 'main',
      viewState: { type: 'search', state: { query: 'other' } },
    });
    expect(leftSearch.detached).toBe(true);
    expect(rightSearch.detached).toBe(true);
    expect(mainSearch.detached).toBe(true);
    expect(note.detached).toBe(false);
    expect(workspace.getLeavesOfType('search')).toEqual([]);
  });

  it('closes all blank leaves and leaves other views alone', () => {
    const workspace = new FakeWorkspace();
    const note = workspace.addRootLeaf('markdown');
    const blankOne = workspace.addRootLeaf(BLANK_VIEW_TYPE);
    const blankTwo = workspace.addSidebarLeaf(BLANK_VIEW_TYPE);
    const manager = createManager(workspace);

    manager.closeBlankLeaves();

    expect(blankOne.detached).toBe(true);
    expect(blankTwo.detached).toBe(true);
    expect(note.detached).toBe(false);
  });

  it('toggles the privacy UI body class', () => {
    const workspace = new FakeWorkspace();
    const manager = createManager(workspace);

    manager.setPrivacyUiHidden(true);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(true);

    manager.setPrivacyUiHidden(false);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
  });

  it('marks the blank view path while hidden and removes the marks afterwards', () => {
    const workspace = new FakeWorkspace();
    const split = document.createElement('div');
    split.className = 'workspace-split mod-root';
    const otherTabGroup = document.createElement('div');
    otherTabGroup.className = 'workspace-tabs';
    otherTabGroup.classList.add(PRIVACY_VISIBLE_CLASS);
    split.appendChild(otherTabGroup);
    const blankGroup = document.createElement('div');
    blankGroup.className = 'workspace-tabs';
    const blankLeafEl = document.createElement('div');
    blankLeafEl.className = 'workspace-leaf';
    const blankContentEl = document.createElement('div');
    blankContentEl.className = 'workspace-leaf-content';
    blankLeafEl.appendChild(blankContentEl);
    blankGroup.appendChild(blankLeafEl);
    split.appendChild(blankGroup);
    document.body.appendChild(split);

    const blank = workspace.addRootLeaf(BLANK_VIEW_TYPE);
    blank.view.containerEl = blankContentEl;
    const manager = createManager(workspace);

    manager.setPrivacyUiHidden(true);

    expect(blankContentEl.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(true);
    expect(blankLeafEl.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(true);
    expect(blankGroup.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(true);
    expect(split.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(true);
    // Pre-existing marks outside the blank leaf path are cleared.
    expect(otherTabGroup.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(false);

    manager.setPrivacyUiHidden(false);

    expect(blankContentEl.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(false);
    expect(blankLeafEl.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(false);
    expect(blankGroup.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(false);
    expect(split.classList.contains(PRIVACY_VISIBLE_CLASS)).toBe(false);
  });

  it('detects attached and detached leaves', () => {
    const workspace = new FakeWorkspace();
    const note = workspace.addRootLeaf('markdown');
    const manager = createManager(workspace);

    expect(manager.isLeafAttached(note.asLeaf())).toBe(true);
    note.detach();
    expect(manager.isLeafAttached(note.asLeaf())).toBe(false);
  });

  it('restores an attached previous leaf via revealLeaf and setActiveLeaf', async () => {
    const workspace = new FakeWorkspace();
    const note = workspace.addRootLeaf('markdown', { file: 'note.md' });
    const blank = workspace.addRootLeaf(BLANK_VIEW_TYPE);
    workspace.setActiveLeaf(blank.asLeaf(), { focus: true });
    const manager = createManager(workspace);
    const snapshot: WorkspaceSnapshot = {
      previousLeaf: note.asLeaf(),
      previousViewState: note.getViewState(),
      leftCollapsed: null,
      rightCollapsed: null,
      closedSearches: [],
    };

    await manager.restorePreviousLeaf(snapshot);

    expect(note.revealCount).toBe(1);
    expect(workspace.activeLeaf).toBe(note);
    expect(workspace.setActiveLeafCalls[workspace.setActiveLeafCalls.length - 1]?.params).toEqual({ focus: true });
    expect(workspace.getLeafCalls).toEqual([]);
  });

  it('recreates the previous leaf from its view state when it was detached', async () => {
    const workspace = new FakeWorkspace();
    const search = workspace.addRootLeaf('search', { query: 'secret' });
    const blank = workspace.addRootLeaf(BLANK_VIEW_TYPE);
    workspace.setActiveLeaf(blank.asLeaf(), { focus: true });
    const manager = createManager(workspace);
    const snapshot: WorkspaceSnapshot = {
      previousLeaf: search.asLeaf(),
      previousViewState: { type: 'search', state: { query: 'secret' } },
      leftCollapsed: null,
      rightCollapsed: null,
      closedSearches: [],
    };
    search.detach();

    await manager.restorePreviousLeaf(snapshot);

    expect(workspace.getLeafCalls).toEqual(['tab']);
    const restored = workspace.activeLeaf!;
    expect(restored).not.toBe(blank);
    expect(restored.viewType).toBe('search');
    expect(restored.state).toEqual({ query: 'secret' });
    expect(restored.revealCount).toBe(1);
    expect(restored.setViewStateCalls[0]).toEqual({ type: 'search', state: { query: 'secret' }, active: true });
  });

  it('falls back to recreating the tab if revealing the previous leaf fails', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const workspace = new FakeWorkspace();
    const note = workspace.addRootLeaf('markdown', { file: 'note.md' });
    workspace.addRootLeaf(BLANK_VIEW_TYPE);
    const manager = createManager(workspace);
    const snapshot: WorkspaceSnapshot = {
      previousLeaf: note.asLeaf(),
      previousViewState: note.getViewState(),
      leftCollapsed: null,
      rightCollapsed: null,
      closedSearches: [],
    };
    vi.spyOn(workspace, 'revealLeaf').mockRejectedValueOnce(new Error('reveal failed'));

    await manager.restorePreviousLeaf(snapshot);

    expect(workspace.getLeafCalls).toEqual(['tab']);
    const restored = workspace.activeLeaf!;
    expect(restored).not.toBe(note);
    expect(restored.viewType).toBe('markdown');
    expect(restored.state).toEqual({ file: 'note.md' });
    expect(errorSpy).toHaveBeenCalled();
  });

  it('does nothing when there is no previous leaf or view state to restore', async () => {
    const workspace = new FakeWorkspace();
    const blank = workspace.addRootLeaf(BLANK_VIEW_TYPE);
    workspace.setActiveLeaf(blank.asLeaf(), { focus: true });
    const manager = createManager(workspace);
    const blankLeaf = workspace.findFakeLeaf(blank.asLeaf()) as FakeLeaf;

    await manager.restorePreviousLeaf({
      previousLeaf: null,
      previousViewState: null,
      leftCollapsed: null,
      rightCollapsed: null,
      closedSearches: [],
    });

    expect(workspace.getLeafCalls).toEqual([]);
    expect(workspace.activeLeaf).toBe(blankLeaf);
  });

  it('restores closed search panels into their original containers without activating them', async () => {
    const workspace = new FakeWorkspace();
    const note = workspace.addRootLeaf('markdown', { file: 'note.md' });
    workspace.addLeftSidebarLeaf('search', { query: 'left query' });
    workspace.addRightSidebarLeaf('search', { query: 'right query' });
    workspace.addRootLeaf('search', { query: 'main query' });
    workspace.setActiveLeaf(note.asLeaf(), { focus: true });
    const manager = createManager(workspace);

    const closed = manager.closeSearchPanels();
    const result = await manager.restoreSearchPanels(closed, { activate: false });

    expect(result.failed).toEqual([]);
    expect(result.restored).toHaveLength(3);
    expect(workspace.getLeftLeafCalls).toEqual([false]);
    expect(workspace.getRightLeafCalls).toEqual([false]);
    expect(workspace.getLeafCalls).toEqual(['tab']);

    const searches = workspace
      .getLeavesOfType('search')
      .map((leaf) => workspace.findFakeLeaf(leaf)!);
    expect(searches).toHaveLength(3);
    const bySide = new Map(searches.map((leaf) => [leaf.side, leaf]));
    expect(bySide.get('left')?.state).toEqual({ query: 'left query' });
    expect(bySide.get('right')?.state).toEqual({ query: 'right query' });
    expect(bySide.get('main')?.state).toEqual({ query: 'main query' });
    for (const leaf of searches) {
      expect(leaf.setViewStateCalls[0]?.active).toBe(false);
      expect(leaf.revealCount).toBe(0);
    }
    expect(workspace.activeLeaf).toBe(note);
  });

  it('reuses existing search leaves instead of creating duplicates', async () => {
    const workspace = new FakeWorkspace();
    const leftSearch = workspace.addLeftSidebarLeaf('search', { query: 'old query' });
    const rightSearch = workspace.addRightSidebarLeaf('search', { query: 'same query' });
    const manager = createManager(workspace);

    const result = await manager.restoreSearchPanels([
      { side: 'left', viewState: { type: 'search', state: { query: 'saved query' } } },
      { side: 'right', viewState: { type: 'search', state: { query: 'same query' } } },
    ]);

    expect(result.failed).toEqual([]);
    expect(result.restored[0].leaf).toBe(leftSearch.asLeaf());
    expect(result.restored[1].leaf).toBe(rightSearch.asLeaf());
    expect(leftSearch.state).toEqual({ query: 'saved query' });
    expect(leftSearch.setViewStateCalls).toEqual([
      { type: 'search', state: { query: 'saved query' }, active: false },
    ]);
    expect(rightSearch.setViewStateCalls).toEqual([]);
    expect(workspace.getLeftLeafCalls).toEqual([]);
    expect(workspace.getRightLeafCalls).toEqual([]);
    expect(workspace.getLeavesOfType('search')).toHaveLength(2);
  });

  it('does not duplicate a sidebar search when restoring repeatedly', async () => {
    const workspace = new FakeWorkspace();
    const manager = createManager(workspace);
    const snaps = [
      { side: 'left' as const, viewState: { type: 'search', state: { query: 'saved' } } },
    ];

    const first = await manager.restoreSearchPanels(snaps);
    const second = await manager.restoreSearchPanels(snaps);

    expect(second.restored[0].leaf).toBe(first.restored[0].leaf);
    expect(workspace.getLeftLeafCalls).toEqual([false]);
    expect(workspace.getLeavesOfType('search')).toHaveLength(1);
  });

  it('reports snapshots that cannot be restored when the sidebar leaf is unavailable', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const workspace = new FakeWorkspace();
    vi.spyOn(workspace, 'getLeftLeaf').mockReturnValue(null);
    const manager = createManager(workspace);
    const snapshot = [
      { side: 'left' as const, viewState: { type: 'search', state: { query: 'lost' } } },
    ];

    const result = await manager.restoreSearchPanels(snapshot);

    expect(result.restored).toEqual([]);
    expect(result.failed).toEqual(snapshot);
    expect(errorSpy).toHaveBeenCalled();
    expect(workspace.getLeavesOfType('search')).toEqual([]);
  });

  it('focuses the restored search pane instead of creating a main-area duplicate', async () => {
    const workspace = new FakeWorkspace();
    workspace.addRootLeaf('markdown', { file: 'note.md' });
    const leftSearch = workspace.addLeftSidebarLeaf('search', { query: 'secret' });
    const blank = workspace.addRootLeaf(BLANK_VIEW_TYPE);
    workspace.setActiveLeaf(blank.asLeaf(), { focus: true });
    const manager = createManager(workspace);
    const closed = manager.closeSearchPanels();
    const snapshot: WorkspaceSnapshot = {
      previousLeaf: leftSearch.asLeaf(),
      previousViewState: { type: 'search', state: { query: 'secret' } },
      leftCollapsed: null,
      rightCollapsed: null,
      closedSearches: closed,
    };

    const restored = await manager.restoreSearchPanels(closed, { activate: false });
    await manager.restorePreviousLeaf(snapshot, restored.restored);

    expect(workspace.getLeafCalls).toEqual([]);
    expect(workspace.activeLeaf?.viewType).toBe('search');
    const active = workspace.findFakeLeaf(workspace.activeLeaf!.asLeaf())!;
    expect(active.side).toBe('left');
    expect(active.state).toEqual({ query: 'secret' });
    expect(active.revealCount).toBe(1);
    expect(workspace.setActiveLeafCalls[workspace.setActiveLeafCalls.length - 1]?.params).toEqual({ focus: true });
    expect(workspace.getLeavesOfType('search')).toHaveLength(1);
  });
});
