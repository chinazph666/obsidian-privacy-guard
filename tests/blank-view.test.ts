import { describe, expect, it, vi } from 'vitest';
import { BlankView } from '../src/blank-view';
import { PRIVACY_GUARD_ICON_ID } from '../src/logo';
import { BLANK_VIEW_TYPE } from '../src/types';
import { setMockLanguage } from './mocks/obsidian';

describe('BlankView', () => {
  it('uses a dedicated view type, shows no title and no sensitive labels', () => {
    const view = new BlankView({} as never, () => {});

    expect(view.getViewType()).toBe(BLANK_VIEW_TYPE);
    expect(BLANK_VIEW_TYPE).toBe('privacy-guard-blank');
    expect(view.getDisplayText()).toBe('');
    expect(view.getIcon()).toBe(PRIVACY_GUARD_ICON_ID);
    expect(PRIVACY_GUARD_ICON_ID).toBe('privacy-guard-logo');
  });

  it('renders only a prominent centered exit button, with no note content', async () => {
    const onExitRequested = vi.fn();
    const view = new BlankView({} as never, onExitRequested);
    const staleChild = document.createElement('div');
    staleChild.textContent = 'Secret note content';
    view.contentEl.appendChild(staleChild);
    view.contentEl.appendChild(document.createElement('pre')).textContent = 'confidential body';

    await view.onOpen();

    expect(view.contentEl.classList.contains('privacy-guard-blank-view')).toBe(true);
    expect(view.contentEl.querySelector('.privacy-guard-exit-panel')).not.toBeNull();
    const button = view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button');
    expect(button).not.toBeNull();
    expect(button!.type).toBe('button');
    expect(button!.textContent).toBe('Exit Privacy Mode');
    expect(button!.getAttribute('aria-label')).toBe('Exit privacy mode and restore the previous tab');
    expect(view.contentEl.querySelectorAll('button')).toHaveLength(1);
    expect(view.contentEl.textContent).toBe('Exit Privacy Mode');
    expect(view.contentEl.textContent).not.toContain('Secret');
    expect(view.contentEl.textContent).not.toContain('confidential');

    expect(onExitRequested).not.toHaveBeenCalled();
    button!.click();
    expect(onExitRequested).toHaveBeenCalledTimes(1);
  });

  it('supports async exit handlers without throwing', async () => {
    const onExitRequested = vi.fn(async () => {});
    const view = new BlankView({} as never, onExitRequested);

    await view.onOpen();
    view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button')!.click();
    await Promise.resolve();

    expect(onExitRequested).toHaveBeenCalledTimes(1);
  });

  it('renders the exit button in Chinese when Obsidian language is Chinese', async () => {
    setMockLanguage('zh-CN');
    const view = new BlankView({} as never, () => {});

    await view.onOpen();

    const button = view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button');
    expect(button).not.toBeNull();
    expect(button!.textContent).toBe('退出隐私模式');
    expect(button!.getAttribute('aria-label')).toBe('退出隐私模式并恢复之前的标签页');
  });

  it('clears its content and button when closed', async () => {
    const view = new BlankView({} as never, () => {});
    await view.onOpen();
    expect(view.contentEl.querySelector('.privacy-guard-exit-button')).not.toBeNull();

    await view.onClose();

    expect(view.contentEl.childNodes).toHaveLength(0);
    expect(view.contentEl.querySelector('.privacy-guard-exit-button')).toBeNull();
  });
});
