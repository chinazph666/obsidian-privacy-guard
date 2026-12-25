import type { EventRef, Workspace } from 'obsidian';

export const ACTIVITY_DOM_EVENTS = ['mousemove', 'mousedown', 'keydown', 'wheel', 'touchstart'] as const;

const DEFAULT_THROTTLE_MS = 500;

export interface ActivityMonitorOptions {
  workspace: Workspace;
  /** Document to listen on. Defaults to the global document. */
  document?: Document;
  /** Called once the idle timeout elapses while monitoring is active. */
  onIdle: () => void;
  /** Read the timeout dynamically so settings changes apply on the next reset. */
  getTimeoutMs: () => number;
  now?: () => number;
  /** Minimum gap between accepted activity events. Defaults to 500 ms. */
  throttleMs?: number;
}

/**
 * Tracks user activity and invokes onIdle after the configured period of
 * inactivity. It never records what the user typed or clicked.
 */
export class ActivityMonitor {
  private readonly workspace: Workspace;
  private readonly doc: Document;
  private readonly onIdle: () => void;
  private readonly getTimeoutMs: () => number;
  private readonly now: () => number;
  private readonly throttleMs: number;

  private running = false;
  private paused = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastActivityAt = 0;
  private workspaceRefs: EventRef[] = [];
  private domListening = false;

  constructor(options: ActivityMonitorOptions) {
    this.workspace = options.workspace;
    this.doc = options.document ?? document;
    this.onIdle = options.onIdle;
    this.getTimeoutMs = options.getTimeoutMs;
    this.now = options.now ?? (() => Date.now());
    this.throttleMs = options.throttleMs ?? DEFAULT_THROTTLE_MS;
  }

  /** Begin monitoring. Calling start() while running is a no-op. */
  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.paused = false;
    this.attachListeners();
    this.lastActivityAt = this.now();
    this.schedule();
  }

  /** Stop monitoring and release all listeners and timers. */
  stop(): void {
    this.running = false;
    this.paused = false;
    this.clearTimer();
    this.detachListeners();
  }

  /** Suspend monitoring (used while privacy mode is active). */
  pause(): void {
    this.paused = true;
    this.clearTimer();
  }

  /** Resume monitoring with a fresh idle countdown. */
  resume(): void {
    if (!this.running || !this.paused) {
      return;
    }
    this.paused = false;
    this.lastActivityAt = this.now();
    this.schedule();
  }

  /** Restart the idle countdown, e.g. after the timeout setting changed. */
  reset(): void {
    if (!this.running || this.paused) {
      return;
    }
    this.lastActivityAt = this.now();
    this.schedule();
  }

  /** Record a user activity event. High-frequency events are throttled. */
  noteActivity(): void {
    if (!this.running || this.paused) {
      return;
    }
    const timestamp = this.now();
    if (timestamp - this.lastActivityAt < this.throttleMs) {
      return;
    }
    this.lastActivityAt = timestamp;
    this.schedule();
  }

  isRunning(): boolean {
    return this.running;
  }

  isPaused(): boolean {
    return this.paused;
  }

  getLastActivityAt(): number {
    return this.lastActivityAt;
  }

  private readonly handleDomActivity = (): void => {
    this.noteActivity();
  };

  private readonly handleWorkspaceActivity = (): void => {
    this.noteActivity();
  };

  private attachListeners(): void {
    if (!this.domListening) {
      for (const eventName of ACTIVITY_DOM_EVENTS) {
        this.doc.addEventListener(eventName, this.handleDomActivity, { capture: true, passive: true });
      }
      this.domListening = true;
    }
    this.workspaceRefs.push(this.workspace.on('active-leaf-change', this.handleWorkspaceActivity));
    this.workspaceRefs.push(this.workspace.on('file-open', this.handleWorkspaceActivity));
  }

  private detachListeners(): void {
    if (this.domListening) {
      for (const eventName of ACTIVITY_DOM_EVENTS) {
        this.doc.removeEventListener(eventName, this.handleDomActivity, { capture: true });
      }
      this.domListening = false;
    }
    for (const ref of this.workspaceRefs) {
      this.workspace.offref(ref);
    }
    this.workspaceRefs = [];
  }

  private clearTimer(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private schedule(): void {
    this.clearTimer();
    const delay = Math.max(0, this.getTimeoutMs());
    this.timer = setTimeout(this.handleTimeout, delay);
  }

  private readonly handleTimeout = (): void => {
    this.timer = null;
    if (!this.running || this.paused) {
      return;
    }
    this.lastActivityAt = this.now();
    try {
      this.onIdle();
    } finally {
      // If the handler did not pause monitoring (for example entering privacy
      // mode failed), wait for another full idle period before trying again.
      if (this.running && !this.paused && this.timer === null) {
        this.schedule();
      }
    }
  };
}
