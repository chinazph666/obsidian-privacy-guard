import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActivityMonitor, ACTIVITY_DOM_EVENTS } from '../src/activity-monitor';
import { FakeWorkspace } from './helpers/fake-workspace';

function createMonitor(options: {
  timeoutMs?: number;
  throttleMs?: number;
  onIdle?: () => void;
} = {}) {
  const workspace = new FakeWorkspace();
  let timeoutMs = options.timeoutMs ?? 1000;
  const onIdle = options.onIdle ?? vi.fn();
  const monitor = new ActivityMonitor({
    workspace: workspace.asWorkspace(),
    document,
    onIdle,
    getTimeoutMs: () => timeoutMs,
    throttleMs: options.throttleMs ?? 0,
  });
  return {
    workspace,
    monitor,
    onIdle,
    setTimeoutMs: (value: number) => {
      timeoutMs = value;
    },
  };
}

describe('ActivityMonitor', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires onIdle only after the configured idle timeout', () => {
    const { monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.start();
    vi.advanceTimersByTime(999);
    expect(onIdle).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it.each(ACTIVITY_DOM_EVENTS)('resets the idle timer on %s', (eventName) => {
    const { monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.start();
    vi.advanceTimersByTime(600);
    document.dispatchEvent(new Event(eventName));
    vi.advanceTimersByTime(600);
    expect(onIdle).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('resets the idle timer on workspace active-leaf-change and file-open events', () => {
    const { workspace, monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.start();
    expect(workspace.getListenerCount('active-leaf-change')).toBe(1);
    expect(workspace.getListenerCount('file-open')).toBe(1);

    vi.advanceTimersByTime(600);
    workspace.trigger('active-leaf-change', null);
    vi.advanceTimersByTime(600);
    expect(onIdle).not.toHaveBeenCalled();

    workspace.trigger('file-open', null);
    vi.advanceTimersByTime(600);
    expect(onIdle).not.toHaveBeenCalled();

    vi.advanceTimersByTime(400);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('throttles high-frequency activity events', () => {
    const { monitor, onIdle } = createMonitor({ timeoutMs: 1000, throttleMs: 500 });

    monitor.start();
    const startedAt = monitor.getLastActivityAt();

    vi.advanceTimersByTime(300);
    document.dispatchEvent(new Event('mousemove'));
    expect(monitor.getLastActivityAt()).toBe(startedAt);

    vi.advanceTimersByTime(300);
    document.dispatchEvent(new Event('mousemove'));
    expect(monitor.getLastActivityAt()).toBe(startedAt + 600);

    vi.advanceTimersByTime(999);
    expect(onIdle).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('ignores activity while paused and resumes with a fresh timeout', () => {
    const { monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.start();
    vi.advanceTimersByTime(500);
    const pausedAt = monitor.getLastActivityAt();
    monitor.pause();

    document.dispatchEvent(new Event('mousemove'));
    document.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(10000);

    expect(onIdle).not.toHaveBeenCalled();
    expect(monitor.isPaused()).toBe(true);
    expect(monitor.getLastActivityAt()).toBe(pausedAt);

    monitor.resume();
    expect(monitor.isPaused()).toBe(false);
    vi.advanceTimersByTime(999);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('does not resume when stopped or not paused', () => {
    const { monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.resume();
    expect(monitor.isPaused()).toBe(false);

    monitor.start();
    monitor.resume();
    expect(monitor.isPaused()).toBe(false);
    vi.advanceTimersByTime(1000);
    expect(onIdle).toHaveBeenCalledTimes(1);

    monitor.stop();
    monitor.resume();
    expect(monitor.isRunning()).toBe(false);
    expect(monitor.isPaused()).toBe(false);
  });

  it('removes DOM and workspace listeners and clears the timer on stop', () => {
    const { workspace, monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.start();
    monitor.stop();

    expect(monitor.isRunning()).toBe(false);
    expect(workspace.getListenerCount('active-leaf-change')).toBe(0);
    expect(workspace.getListenerCount('file-open')).toBe(0);

    vi.advanceTimersByTime(5000);
    document.dispatchEvent(new Event('mousemove'));
    expect(onIdle).not.toHaveBeenCalled();
  });

  it('can be restarted after stop', () => {
    const { workspace, monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.start();
    monitor.stop();
    monitor.start();

    expect(workspace.getListenerCount('active-leaf-change')).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('ignores duplicate start calls', () => {
    const { workspace, monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.start();
    monitor.start();

    expect(workspace.getListenerCount('active-leaf-change')).toBe(1);
    vi.advanceTimersByTime(1000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('reset() restarts the countdown using the latest timeout value', () => {
    const { monitor, onIdle, setTimeoutMs } = createMonitor({ timeoutMs: 5000 });

    monitor.start();
    vi.advanceTimersByTime(3000);
    setTimeoutMs(1000);
    monitor.reset();

    vi.advanceTimersByTime(999);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('does not retry immediately when the idle handler pauses the monitor', () => {
    const { monitor, onIdle } = createMonitor({ timeoutMs: 1000, onIdle: vi.fn() });
    (onIdle as ReturnType<typeof vi.fn>).mockImplementation(() => monitor.pause());

    monitor.start();
    vi.advanceTimersByTime(1000);
    expect(onIdle).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(10000);
    expect(onIdle).toHaveBeenCalledTimes(1);
    expect(monitor.isPaused()).toBe(true);
  });

  it('retries after another full timeout if the idle handler leaves the monitor running', () => {
    const { monitor, onIdle } = createMonitor({ timeoutMs: 1000 });

    monitor.start();
    vi.advanceTimersByTime(1000);
    expect(onIdle).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(999);
    expect(onIdle).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(onIdle).toHaveBeenCalledTimes(2);
  });
});
