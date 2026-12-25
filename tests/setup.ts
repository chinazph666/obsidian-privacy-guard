import { beforeEach, afterEach } from 'vitest';
import { Notice, resetMockIcons, setMockLanguage } from './mocks/obsidian';

beforeEach(() => {
  document.body.className = '';
  document.body.innerHTML = '';
  document.documentElement.lang = '';
  window.localStorage.clear();
  Notice.reset();
  setMockLanguage('en');
  resetMockIcons();
});

afterEach(() => {
  document.body.className = '';
  document.body.innerHTML = '';
});
