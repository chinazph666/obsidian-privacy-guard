import { ItemView, WorkspaceLeaf, type IconName } from 'obsidian';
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
    const doc = contentEl.ownerDocument;
    const panel = doc.createElement('div');
    panel.className = 'privacy-guard-exit-panel';

    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'privacy-guard-exit-button';
    button.textContent = strings.exitButton;
    button.setAttribute('aria-label', strings.exitButtonAriaLabel);
    button.addEventListener('click', () => {
      void this.onExitRequested();
    });

    panel.appendChild(button);
    contentEl.appendChild(panel);
  }

  async onClose(): Promise<void> {
    this.contentEl.replaceChildren();
  }
}
