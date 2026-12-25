import { describe, expect, it } from 'vitest';
import { normalizeSettings, parseIdleTimeoutInput } from '../src/settings';
import {
  DEFAULT_SETTINGS,
  MAX_IDLE_TIMEOUT_SECONDS,
  MIN_IDLE_TIMEOUT_SECONDS,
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

describe('parseIdleTimeoutInput', () => {
  it('parses valid positive integer strings', () => {
    expect(parseIdleTimeoutInput('1')).toBe(1);
    expect(parseIdleTimeoutInput('60')).toBe(60);
    expect(parseIdleTimeoutInput('  120  ')).toBe(120);
    expect(parseIdleTimeoutInput(String(MAX_IDLE_TIMEOUT_SECONDS))).toBe(MAX_IDLE_TIMEOUT_SECONDS);
  });

  it('rejects invalid, empty, fractional, negative, and out-of-range input', () => {
    for (const value of ['', '   ', 'abc', '12abc', '12.5', '-5', '0', '1e3', String(MAX_IDLE_TIMEOUT_SECONDS + 1)]) {
      expect(parseIdleTimeoutInput(value)).toBeNull();
    }
  });
});
