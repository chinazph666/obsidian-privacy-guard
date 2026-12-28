/**
 * Minimal runtime stand-in for the `obsidian` module so unit tests can run in
 * Node without the Obsidian desktop app. Type checking still uses the real
 * `obsidian` typings from node_modules.
 */


let mockLanguage = 'en';
export const addedIcons = new Map<string, string>();

export function setMockLanguage(language: string): void {
  mockLanguage = language;
}

export function getLanguage(): string {
  return mockLanguage;
}

export function addIcon(iconId: string, svgContent: string): void {
  addedIcons.set(iconId, svgContent);
}

export function resetMockIcons(): void {
  addedIcons.clear();
}

export function setIcon(parent: HTMLElement, iconId: string): void {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('data-icon', iconId);
  parent.appendChild(svg);
}

export class Notice {
  static messages: string[] = [];

  constructor(public readonly message: string, public readonly timeout?: number) {
    Notice.messages.push(message);
  }

  static reset(): void {
    Notice.messages = [];
  }
}

export class ItemView {
  app: unknown;
  leaf: unknown;
  containerEl: HTMLElement;
  contentEl: HTMLElement;

  constructor(leaf: unknown) {
    this.leaf = leaf;
    this.app = (leaf as { app?: unknown } | null)?.app;
    this.containerEl = document.createElement('div');
    this.contentEl = document.createElement('div');
    this.containerEl.appendChild(this.contentEl);
  }

  getViewType(): string {
    throw new Error('getViewType() must be implemented');
  }

  getDisplayText(): string {
    return '';
  }

  getIcon(): string {
    return '';
  }

  async onOpen(): Promise<void> {}

  async onClose(): Promise<void> {}
}

export interface MockCommand {
  id: string;
  name: string;
  callback: (...args: unknown[]) => unknown;
}

export interface MockRibbonIcon {
  icon: string;
  title: string;
  callback: (evt: MouseEvent) => unknown;
  el: HTMLElement;
}

export class Plugin {
  private mockData: unknown = null;

  views = new Map<string, (leaf: unknown) => unknown>();
  ribbonIcons: MockRibbonIcon[] = [];
  commands: MockCommand[] = [];
  settingTabs: unknown[] = [];
  statusBarItems: HTMLElement[] = [];

  constructor(public app: unknown, public manifest: unknown = {}) {}

  addRibbonIcon(icon: string, title: string, callback: (evt: MouseEvent) => unknown): HTMLElement {
    const el = document.createElement('div');
    el.classList.add('side-dock-ribbon-action');
    this.ribbonIcons.push({ icon, title, callback, el });
    return el;
  }

  addCommand(command: MockCommand): MockCommand {
    this.commands.push(command);
    return command;
  }

  addSettingTab(tab: unknown): void {
    this.settingTabs.push(tab);
  }

  registerView(type: string, viewCreator: (leaf: unknown) => unknown): void {
    this.views.set(type, viewCreator);
  }

  addStatusBarItem(): HTMLElement {
    const el = document.createElement('div');
    el.classList.add('status-bar-item');
    this.statusBarItems.push(el);
    document.body.appendChild(el);
    return el;
  }

  async loadData(): Promise<unknown> {
    return this.mockData;
  }

  async saveData(data: unknown): Promise<void> {
    this.mockData = JSON.parse(JSON.stringify(data));
  }

  setMockData(data: unknown): void {
    this.mockData = data;
  }

  getMockData(): unknown {
    return this.mockData;
  }

  async onload(): Promise<void> {}

  onunload(): void {}

  triggerRibbon(index = 0): unknown {
    const entry = this.ribbonIcons[index];
    if (!entry) {
      throw new Error(`No ribbon icon at index ${index}`);
    }
    return entry.callback(new MouseEvent('click'));
  }

  async triggerCommand(id: string): Promise<unknown> {
    const command = this.commands.find((item) => item.id === id);
    if (!command) {
      throw new Error(`No command registered with id ${id}`);
    }
    return await command.callback();
  }
}

export class PluginSettingTab {
  containerEl: HTMLElement;

  constructor(public app: unknown, public plugin: unknown) {
    this.containerEl = document.createElement('div');
  }

  display(): void {}

  hide(): void {}
}

interface MockTextComponent {
  inputEl: HTMLInputElement;
  setPlaceholder(value: string): MockTextComponent;
  setValue(value: string): MockTextComponent;
  getValue(): string;
  onChange(callback: (value: string) => unknown): MockTextComponent;
}

interface MockToggleComponent {
  setValue(value: boolean): MockToggleComponent;
  onChange(callback: (value: boolean) => unknown): MockToggleComponent;
}

export class Setting {
  constructor(public containerEl: HTMLElement) {}

  setName(_name: string): this {
    return this;
  }

  setDesc(_desc: string): this {
    return this;
  }

  addText(callback: (component: MockTextComponent) => unknown): this {
    const inputEl = document.createElement('input');
    const component: MockTextComponent = {
      inputEl,
      setPlaceholder: () => component,
      setValue: (value) => {
        inputEl.value = value;
        return component;
      },
      getValue: () => inputEl.value,
      onChange: () => component,
    };
    callback(component);
    return this;
  }

  addToggle(callback: (component: MockToggleComponent) => unknown): this {
    const component: MockToggleComponent = {
      setValue: () => component,
      onChange: () => component,
    };
    callback(component);
    return this;
  }
}
