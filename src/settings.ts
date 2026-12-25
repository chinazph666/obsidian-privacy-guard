import { PluginSettingTab, Setting, type App, type Plugin } from 'obsidian';
import { getStrings } from './i18n';
import {
  DEFAULT_SETTINGS,
  MAX_IDLE_TIMEOUT_SECONDS,
  MIN_IDLE_TIMEOUT_SECONDS,
  type PrivacyGuardSettings,
} from './types';

export interface PrivacyGuardSettingsHost {
  settings: PrivacyGuardSettings;
  updateSettings(patch: Partial<PrivacyGuardSettings>): Promise<void>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function readIdleTimeout(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return DEFAULT_SETTINGS.idleTimeoutSeconds;
  }
  const seconds = Math.floor(value);
  if (seconds < MIN_IDLE_TIMEOUT_SECONDS) {
    return MIN_IDLE_TIMEOUT_SECONDS;
  }
  if (seconds > MAX_IDLE_TIMEOUT_SECONDS) {
    return MAX_IDLE_TIMEOUT_SECONDS;
  }
  return seconds;
}

/** Merge persisted data with defaults and sanitize every field. */
export function normalizeSettings(raw: unknown): PrivacyGuardSettings {
  const input = isRecord(raw) ? raw : {};
  const defaults = DEFAULT_SETTINGS;
  return {
    enabled: readBoolean(input.enabled, defaults.enabled),
    idleTimeoutSeconds: readIdleTimeout(input.idleTimeoutSeconds),
    hideLeftSidebar: readBoolean(input.hideLeftSidebar, defaults.hideLeftSidebar),
    hideRightSidebar: readBoolean(input.hideRightSidebar, defaults.hideRightSidebar),
    hideSearchPanel: readBoolean(input.hideSearchPanel, defaults.hideSearchPanel),
    restorePreviousTab: readBoolean(input.restorePreviousTab, defaults.restorePreviousTab),
    closeBlankTabOnExit: readBoolean(input.closeBlankTabOnExit, defaults.closeBlankTabOnExit),
    showStatusIndicator: readBoolean(input.showStatusIndicator, defaults.showStatusIndicator),
  };
}

/**
 * Parse the idle timeout text field. Returns null for invalid input so the
 * caller can keep the previous value.
 */
export function parseIdleTimeoutInput(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }
  const seconds = Number(trimmed);
  if (!Number.isSafeInteger(seconds) || seconds < MIN_IDLE_TIMEOUT_SECONDS || seconds > MAX_IDLE_TIMEOUT_SECONDS) {
    return null;
  }
  return seconds;
}

export class PrivacyGuardSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly host: PrivacyGuardSettingsHost) {
    super(app, host as unknown as Plugin);
  }

  display(): void {
    const { containerEl } = this;
    const strings = getStrings();
    const t = strings.settings;
    containerEl.replaceChildren();

    new Setting(containerEl)
      .setName(t.enableName)
      .setDesc(t.enableDesc)
      .addToggle((toggle) =>
        toggle.setValue(this.host.settings.enabled).onChange(async (value) => {
          await this.host.updateSettings({ enabled: value });
        }),
      );

    new Setting(containerEl)
      .setName(t.idleTimeoutName)
      .setDesc(
        t.idleTimeoutDesc(
          MIN_IDLE_TIMEOUT_SECONDS,
          MAX_IDLE_TIMEOUT_SECONDS,
          DEFAULT_SETTINGS.idleTimeoutSeconds,
        ),
      )
      .addText((text) => {
        text.inputEl.type = 'number';
        text.inputEl.min = String(MIN_IDLE_TIMEOUT_SECONDS);
        text.inputEl.max = String(MAX_IDLE_TIMEOUT_SECONDS);
        text.setPlaceholder(String(DEFAULT_SETTINGS.idleTimeoutSeconds));
        text.setValue(String(this.host.settings.idleTimeoutSeconds));
        const applyValue = async (): Promise<void> => {
          const parsed = parseIdleTimeoutInput(text.getValue());
          if (parsed === null) {
            text.setValue(String(this.host.settings.idleTimeoutSeconds));
            return;
          }
          if (parsed !== this.host.settings.idleTimeoutSeconds) {
            await this.host.updateSettings({ idleTimeoutSeconds: parsed });
          }
        };
        // Commit on blur/Enter instead of every keystroke so intermediate
        // values (for example "1" while typing "120") are never applied.
        text.inputEl.addEventListener('change', () => {
          void applyValue();
        });
      });

    new Setting(containerEl)
      .setName(t.hideLeftName)
      .setDesc(t.hideLeftDesc)
      .addToggle((toggle) =>
        toggle.setValue(this.host.settings.hideLeftSidebar).onChange(async (value) => {
          await this.host.updateSettings({ hideLeftSidebar: value });
        }),
      );

    new Setting(containerEl)
      .setName(t.hideRightName)
      .setDesc(t.hideRightDesc)
      .addToggle((toggle) =>
        toggle.setValue(this.host.settings.hideRightSidebar).onChange(async (value) => {
          await this.host.updateSettings({ hideRightSidebar: value });
        }),
      );

    new Setting(containerEl)
      .setName(t.hideSearchName)
      .setDesc(t.hideSearchDesc)
      .addToggle((toggle) =>
        toggle.setValue(this.host.settings.hideSearchPanel).onChange(async (value) => {
          await this.host.updateSettings({ hideSearchPanel: value });
        }),
      );

    new Setting(containerEl)
      .setName(t.restorePreviousName)
      .setDesc(t.restorePreviousDesc)
      .addToggle((toggle) =>
        toggle.setValue(this.host.settings.restorePreviousTab).onChange(async (value) => {
          await this.host.updateSettings({ restorePreviousTab: value });
        }),
      );

    new Setting(containerEl)
      .setName(t.closeBlankName)
      .setDesc(t.closeBlankDesc)
      .addToggle((toggle) =>
        toggle.setValue(this.host.settings.closeBlankTabOnExit).onChange(async (value) => {
          await this.host.updateSettings({ closeBlankTabOnExit: value });
        }),
      );

    new Setting(containerEl)
      .setName(t.showStatusName)
      .setDesc(t.showStatusDesc)
      .addToggle((toggle) =>
        toggle.setValue(this.host.settings.showStatusIndicator).onChange(async (value) => {
          await this.host.updateSettings({ showStatusIndicator: value });
        }),
      );
  }
}
