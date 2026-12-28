import { describe, expect, it, vi } from 'vitest';
import { normalizeSettings, PrivacyGuardSettingTab } from '../src/settings';
import {
  DEFAULT_SETTINGS,
  MAX_IDLE_TIMEOUT_SECONDS,
  MIN_IDLE_TIMEOUT_SECONDS,
  type PrivacyGuardSettings,
} from '../src/types';

describe('DEFAULT_SETTINGS', () => {
  it('matches the documented defaults', () => {
    expect(DEFAULT_SETTINGS).toEqual({
      enabled: true,
      idleTimeoutSeconds: 60,
      hideLeftSidebar: true,
      hideRightSidebar: true,
      hideSearchPanel: true,
      restorePreviousTab: true,
      closeBlankTabOnExit: true,
      showStatusIndicator: true,
    });
  });
});

describe('normalizeSettings', () => {
  it('returns defaults for null, undefined, primitives, and arrays', () => {
    for (const raw of [null, undefined, 42, 'text', true, []]) {
      expect(normalizeSettings(raw)).toEqual(DEFAULT_SETTINGS);
    }
  });

  it('keeps valid stored values', () => {
    const stored = {
      enabled: false,
      idleTimeoutSeconds: 120,
      hideLeftSidebar: false,
      hideRightSidebar: false,
      hideSearchPanel: false,
      restorePreviousTab: false,
      closeBlankTabOnExit: false,
      showStatusIndicator: false,
    };
    expect(normalizeSettings(stored)).toEqual(stored);
  });

  it('fills missing fields from defaults', () => {
    expect(normalizeSettings({ idleTimeoutSeconds: 30 })).toEqual({
      ...DEFAULT_SETTINGS,
      idleTimeoutSeconds: 30,
    });
  });

  it('ignores wrong-typed boolean fields', () => {
    const result = normalizeSettings({
      enabled: 'no',
      hideLeftSidebar: 0,
      hideRightSidebar: null,
      hideSearchPanel: 'true',
      restorePreviousTab: 1,
      closeBlankTabOnExit: {},
      showStatusIndicator: [],
    });
    expect(result).toEqual(DEFAULT_SETTINGS);
  });

  it('floors fractional timeouts and clamps them to the allowed range', () => {
    expect(normalizeSettings({ idleTimeoutSeconds: 12.9 }).idleTimeoutSeconds).toBe(12);
    expect(normalizeSettings({ idleTimeoutSeconds: 0 }).idleTimeoutSeconds).toBe(MIN_IDLE_TIMEOUT_SECONDS);
    expect(normalizeSettings({ idleTimeoutSeconds: -50 }).idleTimeoutSeconds).toBe(MIN_IDLE_TIMEOUT_SECONDS);
    expect(normalizeSettings({ idleTimeoutSeconds: MAX_IDLE_TIMEOUT_SECONDS + 10 }).idleTimeoutSeconds).toBe(
      MAX_IDLE_TIMEOUT_SECONDS,
    );
  });

  it('falls back to the default timeout for non-numeric or non-finite values', () => {
    for (const value of [undefined, null, '30', NaN, Infinity, -Infinity, {}, []]) {
      expect(normalizeSettings({ idleTimeoutSeconds: value }).idleTimeoutSeconds).toBe(
        DEFAULT_SETTINGS.idleTimeoutSeconds,
      );
    }
  });
});

function createSettingTab(initial: PrivacyGuardSettings = DEFAULT_SETTINGS) {
  const settings = { ...initial };
  const updateSettings = vi.fn(async (patch: Partial<PrivacyGuardSettings>) => {
    Object.assign(settings, normalizeSettings({ ...settings, ...patch }));
  });
  const tab = new PrivacyGuardSettingTab({} as never, { settings, updateSettings });
  return { tab, settings, updateSettings };
}

describe('PrivacyGuardSettingTab', () => {
  it('exposes every setting through declarative definitions', () => {
    const { tab } = createSettingTab();
    const definitions = tab.getSettingDefinitions();
    const controls = definitions.map((definition) => {
      if (!('control' in definition) || !definition.control) {
        throw new Error('Expected a control definition');
      }
      return { key: definition.control.key, type: definition.control.type };
    });

    expect(controls).toEqual([
      { key: 'enabled', type: 'toggle' },
      { key: 'idleTimeoutSeconds', type: 'number' },
      { key: 'hideLeftSidebar', type: 'toggle' },
      { key: 'hideRightSidebar', type: 'toggle' },
      { key: 'hideSearchPanel', type: 'toggle' },
      { key: 'restorePreviousTab', type: 'toggle' },
      { key: 'closeBlankTabOnExit', type: 'toggle' },
      { key: 'showStatusIndicator', type: 'toggle' },
    ]);
    for (const definition of definitions) {
      if (!('control' in definition) || !definition.control) {
        throw new Error('Expected a control definition');
      }
      expect(definition.name.trim().length).toBeGreaterThan(0);
      expect(definition.desc).toBeTruthy();
    }
  });

  it('reads control values from the current settings', () => {
    const { tab } = createSettingTab({
      ...DEFAULT_SETTINGS,
      enabled: false,
      idleTimeoutSeconds: 120,
    });

    expect(tab.getControlValue('enabled')).toBe(false);
    expect(tab.getControlValue('idleTimeoutSeconds')).toBe(120);
  });

  it('persists control changes through the host', async () => {
    const { tab, settings, updateSettings } = createSettingTab();

    await tab.setControlValue('idleTimeoutSeconds', 45);
    await tab.setControlValue('hideSearchPanel', false);

    expect(updateSettings).toHaveBeenCalledWith({ idleTimeoutSeconds: 45 });
    expect(updateSettings).toHaveBeenCalledWith({ hideSearchPanel: false });
    expect(settings.idleTimeoutSeconds).toBe(45);
    expect(settings.hideSearchPanel).toBe(false);
  });

  it('validates the idle timeout control range and integer constraint', () => {
    const { tab } = createSettingTab();
    const timeout = tab.getSettingDefinitions().find((definition) => {
      return 'control' in definition && definition.control?.type === 'number';
    });
    if (!timeout || !('control' in timeout) || timeout.control?.type !== 'number') {
      throw new Error('Expected number control');
    }
    const validate = timeout.control.validate!;

    expect(validate(MIN_IDLE_TIMEOUT_SECONDS)).toBeUndefined();
    expect(validate(DEFAULT_SETTINGS.idleTimeoutSeconds)).toBeUndefined();
    expect(validate(MAX_IDLE_TIMEOUT_SECONDS)).toBeUndefined();
    for (const value of [MIN_IDLE_TIMEOUT_SECONDS - 1, MAX_IDLE_TIMEOUT_SECONDS + 1, 12.5, NaN]) {
      expect(typeof validate(value)).toBe('string');
    }
  });
});
