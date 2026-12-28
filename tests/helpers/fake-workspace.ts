import type { EventRef, Workspace, WorkspaceLeaf } from 'obsidian';
import type { SearchSide } from '../../src/types';

export class FakeSidedock {
  collapsed = false;
  collapseCalls = 0;
  expandCalls = 0;

  collapse(): void {
    this.collapseCalls += 1;
    this.collapsed = true;
  }

  expand(): void {
    this.expandCalls += 1;
    this.collapsed = false;
  }

  toggle(): void {
    this.collapsed = !this.collapsed;
  }
}

export interface FakeLeafOptions {
  viewType: string;
  state?: Record<string, unknown>;
  side?: SearchSide;
}

export class FakeLeaf {
  viewType: string;
  state: Record<string, unknown>;
  side: SearchSide;
  parent: { parent?: unknown };
  detached = false;
  revealCount = 0;
  setViewStateCalls: Array<{ type: string; state?: Record<string, unknown>; active?: boolean }> = [];
  view: { getViewType: () => string; containerEl?: HTMLElement };
  app: unknown;

  constructor(
    private readonly workspace: FakeWorkspace,
    public readonly id: string,
    options: FakeLeafOptions,
  ) {
    this.viewType = options.viewType;
    this.state = options.state ? { ...options.state } : {};
    this.side = options.side ?? 'main';
    this.parent = {
      parent:
        this.side === 'left'
          ? workspace.leftSplit
          : this.side === 'right'
            ? workspace.rightSplit
            : workspace.rootSplit,
    };
    this.app = workspace.app;
    this.view = { getViewType: () => this.viewType };
  }

  get inRoot(): boolean {
    return this.side === 'main';
  }

  getViewState(): { type: string; state: Record<string, unknown> } {
    return { type: this.viewType, state: { ...this.state } };
  }

  async setViewState(viewState: { type: string; state?: Record<string, unknown>; active?: boolean }): Promise<void> {
    this.setViewStateCalls.push({ ...viewState });
    this.viewType = viewState.type;
    this.state = viewState.state ? { ...viewState.state } : {};
    if (viewState.active) {
      this.workspace.setActiveLeaf(this.asLeaf(), { focus: false });
    }
  }

  detach(): void {
    if (this.detached) {
      return;
    }
    this.detached = true;
    this.workspace.removeLeaf(this);
  }

  asLeaf(): WorkspaceLeaf {
    return this as unknown as WorkspaceLeaf;
  }
}

interface ListenerEntry {
  callback: (...args: unknown[]) => unknown;
}

export class FakeWorkspace {
  layoutReady = true;
  private layoutCallbacks: Array<() => unknown> = [];
  leaves: FakeLeaf[] = [];
  activeLeaf: FakeLeaf | null = null;
  mostRecentRootLeaf: FakeLeaf | null = null;
  leftSplit = new FakeSidedock();
  rightSplit = new FakeSidedock();
  rootSplit = {} as unknown;
  app: unknown = { workspace: this };
  getLeafCalls: Array<string | boolean | undefined> = [];
  getLeftLeafCalls: Array<boolean> = [];
  getRightLeafCalls: Array<boolean> = [];
  setActiveLeafCalls: Array<{ leaf: FakeLeaf; params: { focus?: boolean } | boolean | undefined }> = [];
  listeners = new Map<string, Set<ListenerEntry>>();
  emittedEvents: Array<{ name: string; args: unknown[] }> = [];
  private nextLeafId = 1;

  addRootLeaf(viewType: string, state?: Record<string, unknown>): FakeLeaf {
    const leaf = new FakeLeaf(this, `leaf-${this.nextLeafId++}`, { viewType, state, side: 'main' });
    this.leaves.push(leaf);
    this.activeLeaf = leaf;
    this.mostRecentRootLeaf = leaf;
    return leaf;
  }

  addSidebarLeaf(
    viewType: string,
    state?: Record<string, unknown>,
    side: 'left' | 'right' = 'left',
  ): FakeLeaf {
    const leaf = new FakeLeaf(this, `leaf-${this.nextLeafId++}`, { viewType, state, side });
    this.leaves.push(leaf);
    return leaf;
  }

  addLeftSidebarLeaf(viewType: string, state?: Record<string, unknown>): FakeLeaf {
    return this.addSidebarLeaf(viewType, state, 'left');
  }

  addRightSidebarLeaf(viewType: string, state?: Record<string, unknown>): FakeLeaf {
    return this.addSidebarLeaf(viewType, state, 'right');
  }

  getLeaf(newLeaf?: string | boolean): WorkspaceLeaf {
    this.getLeafCalls.push(newLeaf);
    const leaf = new FakeLeaf(this, `leaf-${this.nextLeafId++}`, {
      viewType: 'empty',
      side: 'main',
    });
    this.leaves.push(leaf);
    return leaf.asLeaf();
  }

  getLeftLeaf(split: boolean): WorkspaceLeaf | null {
    this.getLeftLeafCalls.push(split);
    return this.addLeftSidebarLeaf('empty').asLeaf();
  }

  getRightLeaf(split: boolean): WorkspaceLeaf | null {
    this.getRightLeafCalls.push(split);
    return this.addRightSidebarLeaf('empty').asLeaf();
  }

  getMostRecentLeaf(_root?: unknown): WorkspaceLeaf | null {
    return this.mostRecentRootLeaf ? this.mostRecentRootLeaf.asLeaf() : null;
  }

  getLeavesOfType(viewType: string): WorkspaceLeaf[] {
    return this.leaves.filter((leaf) => !leaf.detached && leaf.viewType === viewType).map((leaf) => leaf.asLeaf());
  }

  iterateAllLeaves(callback: (leaf: WorkspaceLeaf) => unknown): void {
    for (const leaf of this.leaves.filter((item) => !item.detached)) {
      callback(leaf.asLeaf());
    }
  }

  detachLeavesOfType(viewType: string): void {
    for (const leaf of this.leaves.filter((item) => !item.detached && item.viewType === viewType)) {
      leaf.detach();
    }
  }

  async revealLeaf(leaf: WorkspaceLeaf): Promise<void> {
    const fakeLeaf = this.findFakeLeaf(leaf);
    if (!fakeLeaf || fakeLeaf.detached) {
      throw new Error('Cannot reveal a detached leaf');
    }
    fakeLeaf.revealCount += 1;
  }

  setActiveLeaf(leaf: WorkspaceLeaf, params?: { focus?: boolean } | boolean): void {
    const fakeLeaf = this.findFakeLeaf(leaf);
    if (!fakeLeaf || fakeLeaf.detached) {
      throw new Error('Cannot activate a detached leaf');
    }
    this.setActiveLeafCalls.push({ leaf: fakeLeaf, params: params as { focus?: boolean } | boolean | undefined });
    this.activeLeaf = fakeLeaf;
    if (fakeLeaf.inRoot) {
      this.mostRecentRootLeaf = fakeLeaf;
    }
  }

  on(name: string, callback: (...args: unknown[]) => unknown): EventRef {
    let entries = this.listeners.get(name);
    if (!entries) {
      entries = new Set();
      this.listeners.set(name, entries);
    }
    const entry: ListenerEntry = { callback };
    entries.add(entry);
    return { name, entry } as unknown as EventRef;
  }

  offref(ref: EventRef): void {
    const token = ref as unknown as { name: string; entry: ListenerEntry };
    this.listeners.get(token.name)?.delete(token.entry);
  }

  trigger(name: string, ...args: unknown[]): void {
    this.emittedEvents.push({ name, args });
    const entries = this.listeners.get(name);
    if (!entries) {
      return;
    }
    for (const entry of [...entries]) {
      entry.callback(...args);
    }
  }

  getListenerCount(name: string): number {
    return this.listeners.get(name)?.size ?? 0;
  }

  onLayoutReady(callback: () => unknown): void {
    if (this.layoutReady) {
      callback();
    } else {
      this.layoutCallbacks.push(callback);
    }
  }

  finishLayout(): void {
    this.layoutReady = true;
    const callbacks = this.layoutCallbacks;
    this.layoutCallbacks = [];
    for (const callback of callbacks) {
      callback();
    }
  }

  removeLeaf(leaf: FakeLeaf): void {
    const index = this.leaves.indexOf(leaf);
    if (index >= 0) {
      this.leaves.splice(index, 1);
    }
    if (this.mostRecentRootLeaf === leaf) {
      const remainingRoot = [...this.leaves].reverse().find((item) => item.inRoot && !item.detached) ?? null;
      this.mostRecentRootLeaf = remainingRoot;
    }
    if (this.activeLeaf === leaf) {
      this.activeLeaf = this.mostRecentRootLeaf ?? this.leaves.find((item) => !item.detached) ?? null;
    }
  }

  findFakeLeaf(leaf: WorkspaceLeaf): FakeLeaf | undefined {
    return this.leaves.find((item) => item.asLeaf() === leaf);
  }

  asWorkspace(): Workspace {
    return this as unknown as Workspace;
  }
}
