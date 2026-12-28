import { beforeEach, afterEach } from 'vitest';
import { Notice, resetMockIcons, setMockLanguage } from './mocks/obsidian';

interface DomElementInfoLike {
  cls?: string | string[];
  text?: string;
  attr?: Record<string, string>;
}

function applyDomInfo(el: HTMLElement, info?: DomElementInfoLike | string): void {
  if (!info) {
    return;
  }
  if (typeof info === 'string') {
    el.className = info;
    return;
  }
  if (info.cls) {
    const classes = Array.isArray(info.cls) ? info.cls : info.cls.split(/\s+/);
    el.classList.add(...classes.filter(Boolean));
  }
  if (info.text !== undefined) {
    el.textContent = info.text;
  }
  if (info.attr) {
    for (const [name, value] of Object.entries(info.attr)) {
      el.setAttribute(name, value);
    }
  }
}

function createEl(this: HTMLElement, tag: string, info?: DomElementInfoLike | string): HTMLElement {
  const el = this.ownerDocument.createElement(tag);
  applyDomInfo(el, info);
  this.appendChild(el);
  return el;
}

if (typeof HTMLElement.prototype.createEl !== 'function') {
  Object.defineProperty(HTMLElement.prototype, 'createEl', { value: createEl, configurable: true });
  Object.defineProperty(HTMLElement.prototype, 'createDiv', {
    value: function createDiv(this: HTMLElement, info?: DomElementInfoLike | string): HTMLElement {
      return createEl.call(this, 'div', info);
    },
    configurable: true,
  });
}

beforeEach(() => {
  document.body.className = '';
  document.body.innerHTML = '';
  document.documentElement.lang = '';
  Notice.reset();
  setMockLanguage('en');
  resetMockIcons();
});

afterEach(() => {
  document.body.className = '';
  document.body.innerHTML = '';
});
