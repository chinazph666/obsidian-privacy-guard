import { Notice, Plugin, addIcon, type WorkspaceLeaf } from 'obsidian';
import { ActivityMonitor } from './activity-monitor';
import { BlankView } from './blank-view';
import { getStrings, type TranslationStrings } from './i18n';
import { PRIVACY_GUARD_ICON_ID, PRIVACY_GUARD_ICON_SVG } from './logo';
import { PrivacyManager } from './privacy-manager';
import {
  normalizeSettings,
  PrivacyGuardSettingTab,
  type PrivacyGuardSettingsHost,
} from './settings';
import { BLANK_VIEW_TYPE, type PrivacyGuardSettings } from './types';
import { WorkspaceManager } from './workspace-manager';

export default class PrivacyGuardPlugin extends Plugin implements PrivacyGuardSettingsHost {
  settings!: PrivacyGuardSettings;

  private workspaceManager!: WorkspaceManager;
  private activityMonitor!: ActivityMonitor;
  private privacyManager!: PrivacyManager;
  private statusBarEl: HTMLElement | null = null;
  private strings!: TranslationStrings;

  async onload(): Promise<void> {
    await this.loadSettings();
    this.strings = getStrings();
    addIcon(PRIVACY_GUARD_ICON_ID, PRIVACY_GUARD_ICON_SVG);

    this.workspaceManager = new WorkspaceManager(this.app.workspace, document);
    this.activityMonitor = new ActivityMonitor({
      workspace: this.app.workspace,
      document,
      onIdle: () => {
        void this.privacyManager.enterPrivacyMode();
      },
      getTimeoutMs: () => this.settings.idleTimeoutSeconds * 1000,
    });
    this.privacyManager = new PrivacyManager({
      workspaceManager: this.workspaceManager,
      activityMonitor: this.activityMonitor,
      getSettings: () => this.settings,
      onStateChange: () => this.updateStatusIndicator(),
    });

    this.registerView(
      BLANK_VIEW_TYPE,
      (leaf: WorkspaceLeaf) =>
        new BlankView(leaf, () => this.handleExitButton(), this.app.vault.getName()),
    );
    this.addSettingTab(new PrivacyGuardSettingTab(this.app, this));

    this.statusBarEl = this.addStatusBarItem();
    this.statusBarEl.classList.add('privacy-guard-status');
    this.updateStatusIndicator();

    this.addRibbonIcon(PRIVACY_GUARD_ICON_ID, this.strings.ribbonTitle, () => this.togglePrivacyMode());
    this.addCommand({
      id: 'exit-privacy-mode',
      name: this.strings.commandExitName,
      callback: () => this.handleExitRequested(),
    });

    this.app.workspace.onLayoutReady(() => {
      if (this.settings.enabled) {
        this.activityMonitor.start();
      }
      this.updateStatusIndicator();
    });
  }

  onunload(): void {
    this.activityMonitor?.stop();
    if (this.privacyManager) {
      void this.privacyManager.shutdown();
    }
    this.workspaceManager?.setPrivacyUiHidden(false);
    this.statusBarEl?.remove();
    this.statusBarEl = null;
  }

  async loadSettings(): Promise<void> {
    this.settings = normalizeSettings(await this.loadData());
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }

  async updateSettings(patch: Partial<PrivacyGuardSettings>): Promise<void> {
    const previous = this.settings;
    this.settings = normalizeSettings({ ...this.settings, ...patch });
    await this.saveSettings();

    if (!this.privacyManager) {
      return;
    }

    if (!this.settings.enabled) {
      this.activityMonitor.stop();
      // Also handles a privacy transition that was still in flight.
      await this.privacyManager.exitPrivacyMode();
    } else if (!this.activityMonitor.isRunning()) {
      this.activityMonitor.start();
    } else if (previous.idleTimeoutSeconds !== this.settings.idleTimeoutSeconds) {
      this.activityMonitor.reset();
    }

    this.updateStatusIndicator();
  }

  updateStatusIndicator(): void {
    const el = this.statusBarEl;
    if (!el) {
      return;
    }
    el.classList.toggle('privacy-guard-status-hidden', !this.settings.showStatusIndicator);
    if (!this.settings.showStatusIndicator) {
      return;
    }
    const strings = this.strings ?? getStrings();
    let label = strings.statusOff;
    if (this.privacyManager?.isPrivacyMode) {
      label = strings.statusProtected;
    } else if (this.settings.enabled) {
      label = strings.statusMonitoring;
    }
    el.textContent = label;
    el.classList.toggle('privacy-guard-status-active', Boolean(this.privacyManager?.isPrivacyMode));
  }

  private async togglePrivacyMode(): Promise<void> {
    if (this.privacyManager.isPrivacyMode) {
      await this.privacyManager.exitPrivacyMode();
      return;
    }
    if (!this.settings.enabled) {
      new Notice(this.strings.noticeDisabled);
      return;
    }
    await this.privacyManager.enterPrivacyMode();
  }

  private async handleExitRequested(): Promise<void> {
    if (!this.privacyManager.isPrivacyMode) {
      new Notice(this.strings.noticeNotActive);
      return;
    }
    await this.privacyManager.exitPrivacyMode();
  }

  /**
   * Handler for the centered button on the blank view. Outside an active
   * privacy session (for example after Obsidian restarted while protected),
   * close leftover blank tabs so Obsidian returns to a regular tab.
   */
  private async handleExitButton(): Promise<void> {
    try {
      if (this.privacyManager.isPrivacyMode) {
        await this.privacyManager.exitPrivacyMode();
        return;
      }
      const workspace = this.app.workspace;
      const blankLeaves = workspace.getLeavesOfType(BLANK_VIEW_TYPE);
      if (blankLeaves.length === 0) {
        new Notice(this.strings.noticeNotActive);
        return;
      }
      const activeLeaf = workspace.getMostRecentLeaf();
      const fallbackLeaf = workspace
        .getLeavesOfType('markdown')
        .find((leaf) => leaf !== activeLeaf);
      if (fallbackLeaf) {
        await workspace.revealLeaf(fallbackLeaf);
        workspace.setActiveLeaf(fallbackLeaf, { focus: true });
      }
      this.workspaceManager.closeBlankLeaves();
    } catch (error) {
      console.error('Privacy Guard: failed to exit privacy mode', error);
    }
  }
}
