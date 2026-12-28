import { describe, expect, it, vi } from 'vitest';
import { BlankView } from '../src/blank-view';
import { PRIVACY_GUARD_ICON_ID } from '../src/logo';
import { BLANK_VIEW_TYPE } from '../src/types';
import { setMockLanguage } from './mocks/obsidian';

describe('BlankView', () => {
  it('uses a dedicated view type, shows no title and no sensitive labels', () => {
    const view = new BlankView({} as never, () => {}, 'My Vault');

    expect(view.getViewType()).toBe(BLANK_VIEW_TYPE);
    expect(BLANK_VIEW_TYPE).toBe('privacy-guard-blank');
    expect(view.getDisplayText()).toBe('');
    expect(view.getIcon()).toBe(PRIVACY_GUARD_ICON_ID);
    expect(PRIVACY_GUARD_ICON_ID).toBe('privacy-guard-logo');
  });

  it('renders a prominent centered SVG exit button with vault name and no note content', async () => {
    const onExitRequested = vi.fn();
    const view = new BlankView({} as never, onExitRequested, 'My Vault');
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
    expect(button!.getAttribute('aria-label')).toBe('Exit privacy mode and restore the previous tab');
    const icon = button!.querySelector('.privacy-guard-exit-icon svg');
    expect(icon).not.toBeNull();
    expect(icon!.getAttribute('data-icon')).toBe(PRIVACY_GUARD_ICON_ID);
    expect(icon!.getAttribute('aria-hidden')).toBeNull();
    expect(button!.querySelector('.privacy-guard-exit-icon')!.getAttribute('aria-hidden')).toBe('true');
    expect(button!.querySelector('.privacy-guard-exit-label')!.textContent).toBe('Exit Privacy Mode');
    expect(button!.querySelector('.privacy-guard-vault-name')!.textContent).toBe('Vault: My Vault');
    expect(Array.from(button!.children).map((child) => child.className)).toEqual([
      'privacy-guard-exit-icon',
      'privacy-guard-exit-label',
      'privacy-guard-vault-name',
    ]);
    expect(view.contentEl.querySelectorAll('button')).toHaveLength(1);
    expect(view.contentEl.textContent).not.toContain('Secret');
    expect(view.contentEl.textContent).not.toContain('confidential');

    expect(onExitRequested).not.toHaveBeenCalled();
    button!.click();
    expect(onExitRequested).toHaveBeenCalledTimes(1);
  });

  it('omits the vault name when it is empty', async () => {
    const view = new BlankView({} as never, () => {});

    await view.onOpen();

    expect(view.contentEl.querySelector('.privacy-guard-vault-name')).toBeNull();
    expect(view.contentEl.querySelector('.privacy-guard-exit-label')!.textContent).toBe('Exit Privacy Mode');
  });

  it('renders the vault name as text, not markup', async () => {
    const view = new BlankView({} as never, () => {}, '<b>Vault</b>');

    await view.onOpen();

    const vaultName = view.contentEl.querySelector('.privacy-guard-vault-name');
    expect(vaultName!.textContent).toBe('Vault: <b>Vault</b>');
    expect(vaultName!.querySelector('b')).toBeNull();
  });

  it('supports async exit handlers without throwing', async () => {
    const onExitRequested = vi.fn(async () => {});
    const view = new BlankView({} as never, onExitRequested, 'My Vault');

    await view.onOpen();
    view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button')!.click();
    await Promise.resolve();

    expect(onExitRequested).toHaveBeenCalledTimes(1);
  });

  it('renders the exit button in Chinese when Obsidian language is Chinese', async () => {
    setMockLanguage('zh-CN');
    const view = new BlankView({} as never, () => {}, '测试仓库');

    await view.onOpen();

    const button = view.contentEl.querySelector<HTMLButtonElement>('.privacy-guard-exit-button');
    expect(button).not.toBeNull();
    expect(button!.querySelector('.privacy-guard-exit-label')!.textContent).toBe('退出隐私模式');
    expect(button!.querySelector('.privacy-guard-vault-name')!.textContent).toBe('当前 Vault：测试仓库');
    expect(button!.getAttribute('aria-label')).toBe('退出隐私模式并恢复之前的标签页');
  });

  it('clears its content and button when closed', async () => {
    const view = new BlankView({} as never, () => {}, 'My Vault');
    await view.onOpen();
    expect(view.contentEl.querySelector('.privacy-guard-exit-button')).not.toBeNull();

    await view.onClose();

    expect(view.contentEl.childNodes).toHaveLength(0);
    expect(view.contentEl.querySelector('.privacy-guard-exit-button')).toBeNull();
  });
});
