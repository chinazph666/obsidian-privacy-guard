import { beforeEach, afterEach } from 'vitest';
import { Notice } from './mocks/obsidian';

beforeEach(() => {
  document.body.className = '';
  document.body.innerHTML = '';
  Notice.reset();
});

afterEach(() => {
  document.body.className = '';
  document.body.innerHTML = '';
});
