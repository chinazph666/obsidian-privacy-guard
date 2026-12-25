import { getLanguage } from 'obsidian';

export type Locale = 'en' | 'zh';

export interface TranslationStrings {
  ribbonTitle: string;
  commandExitName: string;
  exitButton: string;
  exitButtonAriaLabel: string;
  statusOff: string;
  statusMonitoring: string;
  statusProtected: string;
  noticeDisabled: string;
  noticeNotActive: string;
  settings: {
    enableName: string;
    enableDesc: string;
    idleTimeoutName: string;
    idleTimeoutDesc: (min: number, max: number, defaultSeconds: number) => string;
    hideLeftName: string;
    hideLeftDesc: string;
    hideRightName: string;
    hideRightDesc: string;
    hideSearchName: string;
    hideSearchDesc: string;
    restorePreviousName: string;
    restorePreviousDesc: string;
    closeBlankName: string;
    closeBlankDesc: string;
    showStatusName: string;
    showStatusDesc: string;
  };
}

export const EN_STRINGS: TranslationStrings = {
  ribbonTitle: 'Privacy Guard',
  commandExitName: 'Exit Privacy Mode',
  exitButton: 'Exit Privacy Mode',
  exitButtonAriaLabel: 'Exit privacy mode and restore the previous tab',
  statusOff: 'Privacy Guard: off',
  statusMonitoring: 'Privacy Guard: monitoring',
  statusProtected: 'Privacy Guard: protected',
  noticeDisabled: 'Privacy Guard is disabled in settings.',
  noticeNotActive: 'Privacy Guard is not active.',
  settings: {
    enableName: 'Enable Privacy Guard',
    enableDesc: 'Automatically enter privacy mode after a period of inactivity.',
    idleTimeoutName: 'Idle Timeout',
    idleTimeoutDesc: (min, max, defaultSeconds) =>
      `Seconds of inactivity before privacy mode starts (${min}-${max}, default ${defaultSeconds}).`,
    hideLeftName: 'Hide Left Sidebar',
    hideLeftDesc: 'Collapse the left sidebar (file explorer) when privacy mode starts.',
    hideRightName: 'Hide Right Sidebar',
    hideRightDesc: 'Collapse the right sidebar when privacy mode starts.',
    hideSearchName: 'Hide Search Panel',
    hideSearchDesc: 'Close open search panes when privacy mode starts.',
    restorePreviousName: 'Restore Previous Tab',
    restorePreviousDesc: 'Return to the tab that was active before privacy mode when exiting.',
    closeBlankName: 'Close Blank Tab On Exit',
    closeBlankDesc: 'Close the blank privacy tab when leaving privacy mode. Turn off to keep it open.',
    showStatusName: 'Show Status Indicator',
    showStatusDesc: 'Show Privacy Guard status in the status bar.',
  },
};

export const ZH_STRINGS: TranslationStrings = {
  ribbonTitle: 'Privacy Guard 隐私保护',
  commandExitName: '退出隐私模式',
  exitButton: '退出隐私模式',
  exitButtonAriaLabel: '退出隐私模式并恢复之前的标签页',
  statusOff: 'Privacy Guard：已关闭',
  statusMonitoring: 'Privacy Guard：监控中',
  statusProtected: 'Privacy Guard：保护中',
  noticeDisabled: 'Privacy Guard 已在设置中禁用。',
  noticeNotActive: 'Privacy Guard 当前未处于保护模式。',
  settings: {
    enableName: '启用 Privacy Guard',
    enableDesc: '空闲超时后自动进入隐私保护模式。',
    idleTimeoutName: '空闲超时',
    idleTimeoutDesc: (min, max, defaultSeconds) =>
      `无操作多少秒后进入隐私保护模式（${min}-${max}，默认 ${defaultSeconds}）。`,
    hideLeftName: '隐藏左侧边栏',
    hideLeftDesc: '进入隐私保护模式时收起左侧边栏（文件树）。',
    hideRightName: '隐藏右侧边栏',
    hideRightDesc: '进入隐私保护模式时收起右侧边栏。',
    hideSearchName: '隐藏搜索面板',
    hideSearchDesc: '进入隐私保护模式时关闭搜索面板。',
    restorePreviousName: '恢复之前的标签页',
    restorePreviousDesc: '退出隐私保护模式时回到进入前的活动标签页。',
    closeBlankName: '退出时关闭空白标签页',
    closeBlankDesc: '退出隐私保护模式时关闭空白标签页；关闭后则保留该标签页。',
    showStatusName: '显示状态栏指示器',
    showStatusDesc: '在状态栏显示 Privacy Guard 状态。',
  },
};

export const TRANSLATIONS: Record<Locale, TranslationStrings> = {
  en: EN_STRINGS,
  zh: ZH_STRINGS,
};

/** Map an Obsidian/BCP-47 language code to one of the supported locales. */
export function detectLocale(language?: string | null): Locale {
  if (typeof language === 'string' && language.trim().toLowerCase().startsWith('zh')) {
    return 'zh';
  }
  return 'en';
}

/**
 * Read Obsidian's configured language. Obsidian 1.8.7+ provides
 * `getLanguage()`; older versions (and some tests) fall back to localStorage
 * and finally navigator.language.
 */
function readConfiguredLanguage(): string | null {
  try {
    const read = getLanguage as unknown;
    if (typeof read === 'function') {
      const language = (read as () => string)();
      if (typeof language === 'string' && language.trim() !== '') {
        return language;
      }
    }
  } catch {
    // Ignore and try the next source.
  }
  try {
    const stored = window.localStorage.getItem('language');
    if (typeof stored === 'string' && stored.trim() !== '') {
      return stored;
    }
  } catch {
    // Ignore unavailable storage.
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.language) {
      return navigator.language;
    }
  } catch {
    // Ignore unavailable navigator.
  }
  return null;
}

export function detectObsidianLocale(): Locale {
  return detectLocale(readConfiguredLanguage());
}

export function getStringsForLocale(locale: Locale): TranslationStrings {
  return TRANSLATIONS[locale];
}

export function getStrings(): TranslationStrings {
  return getStringsForLocale(detectObsidianLocale());
}
