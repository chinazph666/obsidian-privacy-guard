import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import PrivacyGuardPlugin from '../src/main';
import { BlankView } from '../src/blank-view';
import { PRIVACY_GUARD_ICON_ID } from '../src/logo';
import {
  BLANK_VIEW_TYPE,
  DEFAULT_SETTINGS,
  PRIVACY_UI_CLASS,
  type PrivacyGuardSettings,
} from '../src/types';
import { Notice, Plugin as MockPlugin, addedIcons, setMockLanguage } from './mocks/obsidian';
import { FakeWorkspace } from './helpers/fake-workspace';

interface PluginInternals {
  activityMonitor: {
    isRunning(): boolean;
    isPaused(): boolean;
  };
  privacyManager: {
    isPrivacyMode: boolean;
    shutdown(): Promise<void>;
  };
  workspaceManager: {
    setPrivacyUiHidden(hidden: boolean): void;
  };
}

function setup(
  initialData?: unknown,
  options: { layoutReady?: boolean; withSearch?: boolean } = {},
) {
  const workspace = new FakeWorkspace();
  workspace.layoutReady = options.layoutReady ?? true;
  const first = workspace.addRootLeaf('markdown', { file: 'secret.md' });
  const second = workspace.addRootLeaf('markdown', { file: 'other.md' });
  workspace.setActiveLeaf(first.asLeaf(), { focus: true });
  const searchLeaf =
    options.withSearch === false
      ? null
      : workspace.addSidebarLeaf('search', { query: 'secret query' });

  // Deliberately no fileManager, metadataCache, vault file access, or network.
  const app = { workspace: workspace.asWorkspace(), vault: { getName: () => 'Test Vault' } };
  const plugin = new PrivacyGuardPlugin(app as never, {
    id: 'privacy-guard',
    name: 'Privacy Guard',
    version: '1.0.0',
    minAppVersion: '1.13.0',
    description: 'test',
    author: 'cowrie',
  } as never);
  const mockPlugin = plugin as unknown as MockPlugin;
  const internals = plugin as unknown as PluginInternals;
  if (initialData !== undefined) {
    mockPlugin.setMockData(initialData);
  }

  return { workspace, first, second, searchLeaf, app, plugin, mockPlugin, internals };
}

async function flushAsync(): Promise<void> {
  for (let i = 0; i < 10; i += 1) {
    await Promise.resolve();
  }
}

async function advance(ms: number): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await flushAsync();
}

describe('PrivacyGuardPlugin', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('registers the blank view, ribbon icon, exit command, settings tab, and status indicator on load', async () => {
    const { workspace, plugin, mockPlugin, internals, app } = setup();

    await plugin.onload();

    expect(plugin.settings).toEqual(DEFAULT_SETTINGS);
    expect(app.vault).toEqual({ getName: expect.any(Function) });

    const viewCreator = mockPlugin.views.get(BLANK_VIEW_TYPE);
    expect(viewCreator).toBeTypeOf('function');
    const view = viewCreator!({ app: workspace.app }) as BlankView;
    expect(view).toBeInstanceOf(BlankView);
    expect(view.getViewType()).toBe(BLANK_VIEW_TYPE);
    expect(view.getDisplayText()).toBe('');
    await view.onOpen();
    expect(view.contentEl.querySelector('.privacy-guard-vault-name')!.textContent).toBe('Vault: Test Vault');

    expect(mockPlugin.commands).toHaveLength(1);
    expect(mockPlugin.commands[0]).toMatchObject({ id: 'exit-privacy-mode', name: 'Exit Privacy Mode' });

    expect(mockPlugin.ribbonIcons).toHaveLength(1);
    expect(mockPlugin.ribbonIcons[0]).toMatchObject({ icon: PRIVACY_GUARD_ICON_ID, title: 'Privacy Guard' });
    expect(addedIcons.get(PRIVACY_GUARD_ICON_ID)).toContain('<svg');

    expect(mockPlugin.settingTabs).toHaveLength(1);

    const statusBar = mockPlugin.statusBarItems[0];
    expect(statusBar.classList.contains('privacy-guard-status')).toBe(true);
    expect(statusBar.textContent).toBe('Privacy Guard: monitoring');
    expect(statusBar.classList.contains('privacy-guard-status-hidden')).toBe(false);

    expect(internals.activityMonitor.isRunning()).toBe(true);
    expect(workspace.getListenerCount('active-leaf-change')).toBe(1);
    expect(workspace.getListenerCount('file-open')).toBe(1);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
  });

  it('starts monitoring only after the workspace layout is ready', async () => {
    const { workspace, plugin, internals } = setup(undefined, { layoutReady: false });

    await plugin.onload();
    expect(internals.activityMonitor.isRunning()).toBe(false);

    workspace.finishLayout();
    expect(internals.activityMonitor.isRunning()).toBe(true);
  });

  it('normalizes persisted settings on load and applies the stored timeout', async () => {
    const { workspace, first, plugin } = setup({
      enabled: true,
      idleTimeoutSeconds: 120,
      hideLeftSidebar: false,
      unknownLegacyField: 'ignored',
    });

    await plugin.onload();

    expect(plugin.settings).toEqual({
      ...DEFAULT_SETTINGS,
      idleTimeoutSeconds: 120,
      hideLeftSidebar: false,
    });

    await advance(119_000);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);

    await advance(1000);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(true);
    expect(workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);
    expect(workspace.leftSplit.collapsed).toBe(false);
    expect(workspace.rightSplit.collapsed).toBe(true);
    expect(workspace.activeLeaf).not.toBe(first);
  });

  it('enters privacy mode after inactivity, exits via the ribbon icon, and resumes monitoring', async () => {
    const { workspace, first, searchLeaf, plugin, mockPlugin } = setup();
    await plugin.onload();

    await advance(59_999);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);

    await advance(1);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(true);
    expect(workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);
    expect(workspace.getLeavesOfType(BLANK_VIEW_TYPE)).toHaveLength(1);
    expect(workspace.leftSplit.collapsed).toBe(true);
    expect(workspace.rightSplit.collapsed).toBe(true);
    expect(searchLeaf?.detached).toBe(true);

    const statusBar = mockPlugin.statusBarItems[0];
    expect(statusBar.textContent).toBe('Privacy Guard: protected');
    expect(statusBar.classList.contains('privacy-guard-status-active')).toBe(true);

    // Activity during privacy mode must not exit or reset protection.
    document.dispatchEvent(new Event('mousemove'));
    document.dispatchEvent(new Event('keydown'));
    workspace.trigger('active-leaf-change', workspace.activeLeaf?.asLeaf() ?? null);
    await advance(60_000);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(true);
    expect(workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);

    await mockPlugin.triggerRibbon();

    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(workspace.activeLeaf).toBe(first);
    expect(workspace.leftSplit.collapsed).toBe(false);
    expect(workspace.rightSplit.collapsed).toBe(false);
    expect(workspace.getLeavesOfType(BLANK_VIEW_TYPE)).toHaveLength(0);
    expect(statusBar.textContent).toBe('Privacy Guard: monitoring');
    expect(statusBar.classList.contains('privacy-guard-status-active')).toBe(false);
    expect(workspace.getLeavesOfType('search')).toHaveLength(1);
    expect(
      workspace.findFakeLeaf(workspace.getLeavesOfType('search')[0])?.state,
    ).toEqual({ query: 'secret query' });

    await advance(60_000);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(true);
    expect(workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);
  });

  it('supports manual entry through the ribbon and exit through the command palette', async () => {
    const { workspace, first, plugin, mockPlugin } = setup();
    await plugin.onload();

    await mockPlugin.triggerRibbon();
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(true);
    expect(workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);
    expect(Notice.messages).toEqual([]);

    await mockPlugin.triggerCommand('exit-privacy-mode');
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(workspace.activeLeaf).toBe(first);
    expect(workspace.getLeavesOfType(BLANK_VIEW_TYPE)).toHaveLength(0);
    expect(Notice.messages).toEqual([]);

    await mockPlugin.triggerCommand('exit-privacy-mode');
    expect(Notice.messages).toEqual(['Privacy Guard is not active.']);
  });

  it('exits privacy mode when the centered exit button in the blank view is clicked', async () => {
    const { workspace, first, plugin, mockPlugin, internals } = setup();
    await plugin.onload();

    await mockPlugin.triggerRibbon();
    expect(internals.privacyManager.isPrivacyMode).toBe(true);
    expect(workspace.activeLeaf?.viewType).toBe(BLANK_VIEW_TYPE);

    const viewCreator = mockPlugin.views.get(BLANK_VIEW_TYPE)!;
    const view = viewCreator({ app: workspace.app }) as BlankView;
    await view.onOpen();
    const button = view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button');
    expect(button).not.toBeNull();
    expect(button!.querySelector('.privacy-guard-exit-label')!.textContent).toBe('Exit Privacy Mode');

    button!.click();
    await flushAsync();

    expect(internals.privacyManager.isPrivacyMode).toBe(false);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(workspace.activeLeaf).toBe(first);
    expect(workspace.getLeavesOfType(BLANK_VIEW_TYPE)).toHaveLength(0);
    expect(workspace.leftSplit.collapsed).toBe(false);
    expect(workspace.rightSplit.collapsed).toBe(false);
    expect(mockPlugin.statusBarItems[0].textContent).toBe('Privacy Guard: monitoring');
  });

  it('closes a leftover blank tab from its exit button outside an active privacy session', async () => {
    const { workspace, first, plugin, mockPlugin } = setup();
    await plugin.onload();

    const leftoverBlank = workspace.addRootLeaf(BLANK_VIEW_TYPE);
    expect(workspace.activeLeaf).toBe(leftoverBlank);

    const viewCreator = mockPlugin.views.get(BLANK_VIEW_TYPE)!;
    const view = viewCreator({ app: workspace.app }) as BlankView;
    await view.onOpen();
    view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button')!.click();
    await flushAsync();

    expect(workspace.getLeavesOfType(BLANK_VIEW_TYPE)).toHaveLength(0);
    expect(workspace.activeLeaf).toBe(first);
    expect(workspace.activeLeaf?.viewType).toBe('markdown');
    expect(Notice.messages).toEqual([]);
  });

  it('shows a notice when the exit button is clicked with no privacy mode or blank tab', async () => {
    const { workspace, plugin, mockPlugin, internals } = setup();
    await plugin.onload();
    const viewCreator = mockPlugin.views.get(BLANK_VIEW_TYPE)!;
    const view = viewCreator({ app: workspace.app }) as BlankView;
    await view.onOpen();

    view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button')!.click();
    await flushAsync();

    expect(internals.privacyManager.isPrivacyMode).toBe(false);
    expect(workspace.activeLeaf).toBeTypeOf('object');
    expect(Notice.messages).toEqual(['Privacy Guard is not active.']);
  });

  it('persists settings updates and stops monitoring, exiting privacy mode, when disabled', async () => {
    const { workspace, first, plugin, mockPlugin, internals } = setup();
    await plugin.onload();

    await mockPlugin.triggerRibbon();
    expect(internals.privacyManager.isPrivacyMode).toBe(true);

    await plugin.updateSettings({ enabled: false });

    expect(plugin.settings.enabled).toBe(false);
    expect(mockPlugin.getMockData()).toMatchObject({ enabled: false });
    expect(internals.activityMonitor.isRunning()).toBe(false);
    expect(internals.privacyManager.isPrivacyMode).toBe(false);
    expect(workspace.activeLeaf).toBe(first);
    expect(workspace.getLeavesOfType(BLANK_VIEW_TYPE)).toHaveLength(0);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(mockPlugin.statusBarItems[0].textContent).toBe('Privacy Guard: off');

    await mockPlugin.triggerRibbon();
    expect(Notice.messages).toEqual(['Privacy Guard is disabled in settings.']);
    expect(internals.privacyManager.isPrivacyMode).toBe(false);

    await advance(120_000);
    expect(internals.privacyManager.isPrivacyMode).toBe(false);

    await plugin.updateSettings({ enabled: true });
    expect(internals.activityMonitor.isRunning()).toBe(true);
    expect(mockPlugin.statusBarItems[0].textContent).toBe('Privacy Guard: monitoring');
    expect(mockPlugin.getMockData()).toMatchObject({ enabled: true });

    await advance(60_000);
    expect(internals.privacyManager.isPrivacyMode).toBe(true);
  });

  it('does not start monitoring when loaded in a disabled state', async () => {
    const { plugin, mockPlugin, internals } = setup({ enabled: false });
    await plugin.onload();

    expect(plugin.settings.enabled).toBe(false);
    expect(internals.activityMonitor.isRunning()).toBe(false);
    expect(mockPlugin.statusBarItems[0].textContent).toBe('Privacy Guard: off');

    await mockPlugin.triggerRibbon();
    expect(Notice.messages).toEqual(['Privacy Guard is disabled in settings.']);

    await advance(120_000);
    expect(internals.privacyManager.isPrivacyMode).toBe(false);
  });

  it('restarts the idle countdown with the new timeout when the setting changes', async () => {
    const { plugin, mockPlugin, internals } = setup();
    await plugin.onload();

    await advance(50_000);
    await plugin.updateSettings({ idleTimeoutSeconds: 5 });
    expect(mockPlugin.getMockData()).toMatchObject({ idleTimeoutSeconds: 5 });

    await advance(4999);
    expect(internals.privacyManager.isPrivacyMode).toBe(false);

    await advance(1);
    expect(internals.privacyManager.isPrivacyMode).toBe(true);
  });

  it('uses Chinese UI strings when Obsidian language is Chinese', async () => {
    setMockLanguage('zh-CN');
    const { workspace, plugin, mockPlugin, internals } = setup();

    await plugin.onload();

    expect(addedIcons.get(PRIVACY_GUARD_ICON_ID)).toContain('<svg');
    expect(mockPlugin.ribbonIcons[0]).toMatchObject({
      icon: PRIVACY_GUARD_ICON_ID,
      title: 'Privacy Guard 隐私保护',
    });
    expect(mockPlugin.commands[0]).toMatchObject({
      id: 'exit-privacy-mode',
      name: '退出隐私模式',
    });
    expect(mockPlugin.statusBarItems[0].textContent).toBe('Privacy Guard：监控中');

    await mockPlugin.triggerCommand('exit-privacy-mode');
    expect(Notice.messages).toEqual(['Privacy Guard 当前未处于保护模式。']);

    await mockPlugin.triggerRibbon();
    expect(mockPlugin.statusBarItems[0].textContent).toBe('Privacy Guard：保护中');

    const viewCreator = mockPlugin.views.get(BLANK_VIEW_TYPE)!;
    const view = viewCreator({ app: workspace.app }) as BlankView;
    await view.onOpen();
    const button = view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button');
    expect(button!.querySelector('.privacy-guard-exit-label')!.textContent).toBe('退出隐私模式');
    expect(button!.querySelector('.privacy-guard-vault-name')!.textContent).toBe('当前 Vault：Test Vault');

    button!.click();
    await flushAsync();
    expect(internals.privacyManager.isPrivacyMode).toBe(false);
    expect(mockPlugin.statusBarItems[0].textContent).toBe('Privacy Guard：监控中');

    await plugin.updateSettings({ enabled: false });
    expect(mockPlugin.statusBarItems[0].textContent).toBe('Privacy Guard：已关闭');
    await mockPlugin.triggerRibbon();
    expect(Notice.messages[Notice.messages.length - 1]).toBe('Privacy Guard 已在设置中禁用。');
  });

  it('shows and hides the status indicator according to the setting', async () => {
    const { plugin, mockPlugin } = setup();
    await plugin.onload();
    const statusBar = mockPlugin.statusBarItems[0];

    await plugin.updateSettings({ showStatusIndicator: false });
    expect(statusBar.classList.contains('privacy-guard-status-hidden')).toBe(true);
    expect(mockPlugin.getMockData()).toMatchObject({ showStatusIndicator: false });

    await plugin.updateSettings({ showStatusIndicator: true });
    expect(statusBar.classList.contains('privacy-guard-status-hidden')).toBe(false);
    expect(statusBar.textContent).toBe('Privacy Guard: monitoring');

    await mockPlugin.triggerRibbon();
    expect(statusBar.textContent).toBe('Privacy Guard: protected');
    await mockPlugin.triggerRibbon();
    expect(statusBar.textContent).toBe('Privacy Guard: monitoring');
  });

  it('keeps working after a simulated restart with persisted settings', async () => {
    const firstRun = setup();
    await firstRun.plugin.onload();
    await firstRun.plugin.updateSettings({
      idleTimeoutSeconds: 30,
      hideRightSidebar: false,
      closeBlankTabOnExit: false,
    });
    const persisted = firstRun.mockPlugin.getMockData();
    expect(persisted).toMatchObject({
      idleTimeoutSeconds: 30,
      hideRightSidebar: false,
      closeBlankTabOnExit: false,
    });

    const secondRun = setup(persisted);
    await secondRun.plugin.onload();
    const expected: PrivacyGuardSettings = {
      ...DEFAULT_SETTINGS,
      idleTimeoutSeconds: 30,
      hideRightSidebar: false,
      closeBlankTabOnExit: false,
    };
    expect(secondRun.plugin.settings).toEqual(expected);

    await advance(29_999);
    expect(secondRun.internals.privacyManager.isPrivacyMode).toBe(false);
    await advance(1);
    expect(secondRun.internals.privacyManager.isPrivacyMode).toBe(true);
    expect(secondRun.workspace.leftSplit.collapsed).toBe(true);
    expect(secondRun.workspace.rightSplit.collapsed).toBe(false);

    await secondRun.mockPlugin.triggerCommand('exit-privacy-mode');
    expect(secondRun.internals.privacyManager.isPrivacyMode).toBe(false);
    expect(secondRun.workspace.activeLeaf).toBe(secondRun.first);
    expect(secondRun.workspace.getLeavesOfType(BLANK_VIEW_TYPE)).toHaveLength(1);
  });

  it('keeps persisted settings while pending search restores still exist', async () => {
    const { plugin, mockPlugin } = setup();
    await plugin.onload();
    await mockPlugin.triggerRibbon();

    expect(mockPlugin.getMockData()).toMatchObject({
      pendingSearchRestore: [
        { side: 'left', viewState: { type: 'search', state: { query: 'secret query' } } },
      ],
    });

    await plugin.updateSettings({ idleTimeoutSeconds: 30 });
    expect(mockPlugin.getMockData()).toMatchObject({
      idleTimeoutSeconds: 30,
      pendingSearchRestore: [
        { side: 'left', viewState: { type: 'search', state: { query: 'secret query' } } },
      ],
    });

    await mockPlugin.triggerRibbon();
    expect(mockPlugin.getMockData()).not.toHaveProperty('pendingSearchRestore');
    expect(mockPlugin.getMockData()).toMatchObject({ idleTimeoutSeconds: 30 });
  });

  it('restores pending search panels on startup and clears the persisted snapshot', async () => {
    const initialData = {
      ...DEFAULT_SETTINGS,
      pendingSearchRestore: [
        { side: 'left', viewState: { type: 'search', state: { query: 'saved query' } } },
      ],
    };
    const { workspace, first, plugin, mockPlugin, internals } = setup(initialData, {
      withSearch: false,
    });

    await plugin.onload();
    await flushAsync();

    expect(workspace.getLeftLeafCalls).toEqual([false]);
    const searches = workspace.getLeavesOfType('search');
    expect(searches).toHaveLength(1);
    const restored = workspace.findFakeLeaf(searches[0])!;
    expect(restored.side).toBe('left');
    expect(restored.state).toEqual({ query: 'saved query' });
    expect(restored.setViewStateCalls[0]?.active).toBe(false);
    expect(workspace.activeLeaf).toBe(first);
    expect(restored.revealCount).toBe(0);
    expect(mockPlugin.getMockData()).not.toHaveProperty('pendingSearchRestore');
    expect(internals.activityMonitor.isRunning()).toBe(true);
  });

  it('ignores malformed pending search entries and restores valid ones', async () => {
    const initialData = {
      ...DEFAULT_SETTINGS,
      pendingSearchRestore: [
        null,
        { side: 'top', viewState: { type: 'search', state: { query: 'bad side' } } },
        { side: 'main', viewState: { type: 'markdown', state: { file: 'x.md' } } },
        { side: 'right', viewState: { type: 'search', state: { query: 'kept' } } },
      ],
    };
    const { workspace, plugin } = setup(initialData, { withSearch: false });

    await plugin.onload();
    await flushAsync();

    expect(workspace.getLeftLeafCalls).toEqual([]);
    expect(workspace.getRightLeafCalls).toEqual([false]);
    expect(workspace.getLeafCalls).toEqual([]);
    const searches = workspace.getLeavesOfType('search');
    expect(searches).toHaveLength(1);
    expect(workspace.findFakeLeaf(searches[0])?.side).toBe('right');
    expect(workspace.findFakeLeaf(searches[0])?.state).toEqual({ query: 'kept' });
  });

  it('restores search panels after a restart during privacy mode', async () => {
    const firstRun = setup();
    await firstRun.plugin.onload();
    await firstRun.mockPlugin.triggerRibbon();
    expect(firstRun.searchLeaf?.detached).toBe(true);

    const persisted = firstRun.mockPlugin.getMockData();
    const secondRun = setup(persisted, { withSearch: false });
    await secondRun.plugin.onload();
    await flushAsync();

    expect(secondRun.workspace.getLeftLeafCalls).toEqual([false]);
    const searches = secondRun.workspace.getLeavesOfType('search');
    expect(searches).toHaveLength(1);
    const restored = secondRun.workspace.findFakeLeaf(searches[0])!;
    expect(restored.side).toBe('left');
    expect(restored.state).toEqual({ query: 'secret query' });
    expect(restored.setViewStateCalls[0]?.active).toBe(false);
    expect(secondRun.workspace.activeLeaf).toBe(secondRun.first);
    expect(secondRun.mockPlugin.getMockData()).not.toHaveProperty('pendingSearchRestore');
    expect(secondRun.internals.activityMonitor.isRunning()).toBe(true);
  });

  it('cleans up timers, listeners, blank tabs, and workspace state on unload', async () => {
    const { workspace, first, plugin, mockPlugin, internals } = setup();
    await plugin.onload();
    await mockPlugin.triggerRibbon();
    const statusBar = mockPlugin.statusBarItems[0];
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(true);
    expect(statusBar.isConnected).toBe(true);

    mockPlugin.onunload();
    await advance(0);

    expect(internals.activityMonitor.isRunning()).toBe(false);
    expect(internals.privacyManager.isPrivacyMode).toBe(false);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
    expect(workspace.activeLeaf).toBe(first);
    expect(workspace.getLeavesOfType(BLANK_VIEW_TYPE)).toHaveLength(0);
    expect(workspace.getListenerCount('active-leaf-change')).toBe(0);
    expect(workspace.getListenerCount('file-open')).toBe(0);
    expect(statusBar.isConnected).toBe(false);

    await advance(120_000);
    expect(document.body.classList.contains(PRIVACY_UI_CLASS)).toBe(false);
  });
});
