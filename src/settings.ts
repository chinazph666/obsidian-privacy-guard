import { PluginSettingTab, type App, type Plugin, type SettingDefinitionItem } from 'obsidian';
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

export class PrivacyGuardSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly host: PrivacyGuardSettingsHost) {
    super(app, host as unknown as Plugin);
  }

  getControlValue(key: string): unknown {
    return this.host.settings[key as keyof PrivacyGuardSettings];
  }

  async setControlValue(key: string, value: unknown): Promise<void> {
    await this.host.updateSettings({ [key]: value } as Partial<PrivacyGuardSettings>);
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    const t = getStrings().settings;
    const toggle = (name: string, desc: string, key: keyof PrivacyGuardSettings): SettingDefinitionItem => ({
      name,
      desc,
      control: { type: 'toggle', key },
    });

    return [
      toggle(t.enableName, t.enableDesc, 'enabled'),
      {
        name: t.idleTimeoutName,
        desc: t.idleTimeoutDesc(
          MIN_IDLE_TIMEOUT_SECONDS,
          MAX_IDLE_TIMEOUT_SECONDS,
          DEFAULT_SETTINGS.idleTimeoutSeconds,
        ),
        control: {
          type: 'number',
          key: 'idleTimeoutSeconds',
          defaultValue: DEFAULT_SETTINGS.idleTimeoutSeconds,
          min: MIN_IDLE_TIMEOUT_SECONDS,
          max: MAX_IDLE_TIMEOUT_SECONDS,
          step: 1,
          validate: (value) => {
            if (
              !Number.isInteger(value) ||
              value < MIN_IDLE_TIMEOUT_SECONDS ||
              value > MAX_IDLE_TIMEOUT_SECONDS
            ) {
              return t.idleTimeoutInvalid(MIN_IDLE_TIMEOUT_SECONDS, MAX_IDLE_TIMEOUT_SECONDS);
            }
            return;
          },
        },
      },
      toggle(t.hideLeftName, t.hideLeftDesc, 'hideLeftSidebar'),
      toggle(t.hideRightName, t.hideRightDesc, 'hideRightSidebar'),
      toggle(t.hideSearchName, t.hideSearchDesc, 'hideSearchPanel'),
      toggle(t.restorePreviousName, t.restorePreviousDesc, 'restorePreviousTab'),
      toggle(t.closeBlankName, t.closeBlankDesc, 'closeBlankTabOnExit'),
      toggle(t.showStatusName, t.showStatusDesc, 'showStatusIndicator'),
    ];
  }
}
