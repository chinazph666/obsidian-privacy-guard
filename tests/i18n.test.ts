import { describe, expect, it } from 'vitest';
import {
  EN_STRINGS,
  TRANSLATIONS,
  ZH_STRINGS,
  detectLocale,
  detectObsidianLocale,
  getStrings,
  getStringsForLocale,
} from '../src/i18n';
import { setMockLanguage } from './mocks/obsidian';

function flattenStrings(value: unknown, prefix = ''): Record<string, string> {
  const result: Record<string, string> = {};
  if (typeof value === 'function') {
    result[prefix] = value(1, 86400, 60);
    return result;
  }
  if (typeof value === 'string') {
    result[prefix] = value;
    return result;
  }
  expect(value).toBeTypeOf('object');
  for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
    Object.assign(result, flattenStrings(child, prefix ? `${prefix}.${key}` : key));
  }
  return result;
}

describe('detectLocale', () => {
  it('maps all Chinese variants to zh', () => {
    for (const language of ['zh', 'zh-CN', 'zh-TW', 'zh-Hans', 'zh_HK', ' ZH-cn ']) {
      expect(detectLocale(language)).toBe('zh');
    }
  });

  it('defaults to English for English, other languages, and missing values', () => {
    for (const language of ['en', 'en-US', 'en-GB', 'fr', 'ja', 'de-DE', '', null, undefined]) {
      expect(detectLocale(language)).toBe('en');
    }
  });
});

describe('translations', () => {
  it('defines every key in both locales with non-empty text', () => {
    const en = flattenStrings(EN_STRINGS);
    const zh = flattenStrings(ZH_STRINGS);
    const enKeys = Object.keys(en).sort();
    const zhKeys = Object.keys(zh).sort();

    expect(enKeys).toEqual(zhKeys);
    expect(enKeys.length).toBeGreaterThan(20);
    for (const key of enKeys) {
      expect(en[key].trim().length, `English string for ${key}`).toBeGreaterThan(0);
      expect(zh[key].trim().length, `Chinese string for ${key}`).toBeGreaterThan(0);
    }
  });

  it('provides localized button, command, status, notice, and settings text', () => {
    expect(EN_STRINGS.exitButton).toBe('Exit Privacy Mode');
    expect(EN_STRINGS.commandExitName).toBe('Exit Privacy Mode');
    expect(EN_STRINGS.statusMonitoring).toBe('Privacy Guard: monitoring');
    expect(EN_STRINGS.noticeNotActive).toBe('Privacy Guard is not active.');
    expect(EN_STRINGS.settings.idleTimeoutDesc(1, 86400, 60)).toContain('default 60');

    expect(ZH_STRINGS.exitButton).toBe('退出隐私模式');
    expect(ZH_STRINGS.commandExitName).toBe('退出隐私模式');
    expect(ZH_STRINGS.statusMonitoring).toBe('Privacy Guard：监控中');
    expect(ZH_STRINGS.statusProtected).toBe('Privacy Guard：保护中');
    expect(ZH_STRINGS.statusOff).toBe('Privacy Guard：已关闭');
    expect(ZH_STRINGS.noticeNotActive).toBe('Privacy Guard 当前未处于保护模式。');
    expect(ZH_STRINGS.noticeDisabled).toBe('Privacy Guard 已在设置中禁用。');
    expect(ZH_STRINGS.settings.enableName).toBe('启用 Privacy Guard');
    expect(ZH_STRINGS.settings.idleTimeoutDesc(1, 86400, 60)).toContain('默认 60');

    expect(TRANSLATIONS.en).toBe(EN_STRINGS);
    expect(TRANSLATIONS.zh).toBe(ZH_STRINGS);
    expect(getStringsForLocale('en')).toBe(EN_STRINGS);
    expect(getStringsForLocale('zh')).toBe(ZH_STRINGS);
  });

  it('uses Obsidian getLanguage() when available', () => {
    setMockLanguage('zh-TW');
    expect(detectObsidianLocale()).toBe('zh');
    expect(getStrings().exitButton).toBe('退出隐私模式');

    setMockLanguage('en-GB');
    expect(detectObsidianLocale()).toBe('en');
    expect(getStrings().exitButton).toBe('Exit Privacy Mode');
  });

  it('falls back to localStorage language when getLanguage() returns nothing', () => {
    setMockLanguage('');
    window.localStorage.setItem('language', 'zh');
    expect(detectObsidianLocale()).toBe('zh');

    window.localStorage.setItem('language', 'en');
    expect(detectObsidianLocale()).toBe('en');
  });

  it('falls back to navigator.language when other sources are empty', () => {
    setMockLanguage('');
    const originalLanguage = navigator.language;
    Object.defineProperty(navigator, 'language', { value: 'zh-CN', configurable: true });
    try {
      expect(detectObsidianLocale()).toBe('zh');
    } finally {
      Object.defineProperty(navigator, 'language', { value: originalLanguage, configurable: true });
    }
  });
});
