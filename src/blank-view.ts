import { ItemView, WorkspaceLeaf, setIcon, type IconName } from 'obsidian';
import { getStrings } from './i18n';
import { PRIVACY_GUARD_ICON_ID } from './logo';
import { BLANK_VIEW_TYPE } from './types';

export type ExitRequestHandler = () => void | Promise<void>;

/**
 * A dedicated blank view with a single centered exit button. It is not backed
 * by a file, so it cannot reveal a file name, note content, or search result.
 */
export class BlankView extends ItemView {
  constructor(
    leaf: WorkspaceLeaf,
    private readonly onExitRequested: ExitRequestHandler,
    private readonly vaultName = '',
  ) {
    super(leaf);
  }

  getViewType(): string {
    return BLANK_VIEW_TYPE;
  }

  getDisplayText(): string {
    return '';
  }

  getIcon(): IconName {
    return PRIVACY_GUARD_ICON_ID;
  }

  async onOpen(): Promise<void> {
    const contentEl = this.contentEl;
    contentEl.replaceChildren();
    contentEl.classList.add('privacy-guard-blank-view');

    const strings = getStrings();
    const panel = contentEl.createDiv({ cls: 'privacy-guard-exit-panel' });
    const button = panel.createEl('button', {
      cls: 'privacy-guard-exit-button',
      attr: {
        type: 'button',
        'aria-label': strings.exitButtonAriaLabel,
      },
    });
    const iconEl = button.createEl('span', {
      cls: 'privacy-guard-exit-icon',
      attr: { 'aria-hidden': 'true' },
    });
    setIcon(iconEl, PRIVACY_GUARD_ICON_ID);
    button.createEl('span', {
      cls: 'privacy-guard-exit-label',
      text: strings.exitButton,
    });
    if (this.vaultName.trim() !== '') {
      button.createEl('span', {
        cls: 'privacy-guard-vault-name',
        text: strings.currentVault(this.vaultName),
      });
    }
    button.addEventListener('click', () => {
      void this.onExitRequested();
    });
  }

  async onClose(): Promise<void> {
    this.contentEl.replaceChildren();
  }
}
