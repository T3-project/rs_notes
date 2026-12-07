import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveQueue } from './save-queue';

function deferred() {
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('SaveQueue persistence ordering', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('debounces typing and persists the latest snapshot rather than every intermediate keystroke', async () => {
    const write = vi.fn(async (_value: string) => {});
    const status = vi.fn();
    const queue = new SaveQueue(write, status, 350);

    queue.schedule('M');
    await vi.advanceTimersByTimeAsync(100);
    queue.schedule('Mộc');
    await vi.advanceTimersByTimeAsync(349);
    expect(write).not.toHaveBeenCalled();
    expect(queue.hasPending).toBe(true);

    await vi.advanceTimersByTimeAsync(1);
    expect(write).toHaveBeenCalledExactlyOnceWith('Mộc');
    expect(status).toHaveBeenLastCalledWith('saved');
    expect(queue.hasPending).toBe(false);
  });

  it('serializes writes and makes a close-time flush wait for the newest pending data', async () => {
    const first = deferred();
    const last = deferred();
    let concurrent = 0;
    let maximumConcurrent = 0;
    const write = vi.fn(async (value: string) => {
      concurrent += 1;
      maximumConcurrent = Math.max(maximumConcurrent, concurrent);
      await (value === 'first' ? first.promise : last.promise);
      concurrent -= 1;
    });
    const status = vi.fn();
    const queue = new SaveQueue(write, status, 20);

    queue.schedule('first');
    const initialFlush = queue.flush();
    queue.schedule('middle');
    queue.schedule('latest');
    const closeFlush = queue.flush();
    expect(closeFlush).toBe(initialFlush);

    // Even a fired debounce timer must not start a competing database write.
    await vi.advanceTimersByTimeAsync(20);
    expect(write.mock.calls.map(([value]) => value)).toEqual(['first']);
    first.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(write.mock.calls.map(([value]) => value)).toEqual(['first', 'latest']);
    expect(queue.hasPending).toBe(true);

    last.resolve();
    await closeFlush;
    expect(maximumConcurrent).toBe(1);
    expect(queue.hasPending).toBe(false);
    expect(status).toHaveBeenLastCalledWith('saved');
  });

  it('keeps a failed snapshot available for a manual retry', async () => {
    const write = vi.fn<(value: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('disk full'))
      .mockResolvedValueOnce(undefined);
    const status = vi.fn();
    const queue = new SaveQueue(write, status);

    queue.schedule('important note');
    await expect(queue.flush()).rejects.toThrow('disk full');
    expect(queue.hasPending).toBe(true);
    expect(status).toHaveBeenLastCalledWith('error', 'disk full');

    await queue.flush();
    expect(write.mock.calls.map(([value]) => value)).toEqual(['important note', 'important note']);
    expect(queue.hasPending).toBe(false);
    expect(status).toHaveBeenLastCalledWith('saved');
  });

  it('does not resurrect old content when a newer snapshot arrives during a failed write', async () => {
    const first = deferred();
    const write = vi.fn<(value: string) => Promise<void>>()
      .mockImplementationOnce(() => first.promise)
      .mockResolvedValue(undefined);
    const queue = new SaveQueue(write, vi.fn());

    queue.schedule('old content');
    const rejection = expect(queue.flush()).rejects.toThrow('database locked');
    queue.schedule('new content');
    first.reject(new Error('database locked'));
    await rejection;
    expect(queue.hasPending).toBe(true);

    await queue.flush();
    expect(write.mock.calls.map(([value]) => value)).toEqual(['old content', 'new content']);
    expect(queue.hasPending).toBe(false);
  });

  it('allows subsequent editing to retry after an autosave failure', async () => {
    const write = vi.fn<(value: string) => Promise<void>>()
      .mockRejectedValueOnce(new Error('temporary write failure'))
      .mockResolvedValue(undefined);
    const status = vi.fn();
    const queue = new SaveQueue(write, status, 50);

    queue.schedule('first version');
    await vi.advanceTimersByTimeAsync(50);
    expect(status).toHaveBeenLastCalledWith('error', 'temporary write failure');
    expect(queue.hasPending).toBe(true);

    queue.schedule('version after retry');
    await vi.advanceTimersByTimeAsync(50);
    expect(write.mock.calls.map(([value]) => value)).toEqual(['first version', 'version after retry']);
    expect(queue.hasPending).toBe(false);
    expect(status).toHaveBeenLastCalledWith('saved');
  });
});
