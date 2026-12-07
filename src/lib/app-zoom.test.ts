import { describe, expect, it, vi } from 'vitest';
import { AppZoomController, normalizeZoom, stepZoom } from './app-zoom';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}

describe('app zoom', () => {
  it('normalizes stored preferences and clamps the selectable levels', () => {
    expect([undefined, '1.25', NaN, Infinity, null].map(normalizeZoom)).toEqual([1, 1, 1, 1, 1]);
    expect(normalizeZoom(-4)).toBe(0.75);
    expect(normalizeZoom(10)).toBe(1.5);
    expect(normalizeZoom(1.24)).toBe(1.25);
    expect(stepZoom(0.75, -1)).toBe(0.75);
    expect(stepZoom(1.5, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBe(0.9);
  });

  it('serializes calls and coalesces repeated hotkeys to the newest level', async () => {
    const first = deferred();
    const apply = vi.fn<(level: number) => Promise<void>>().mockImplementationOnce(() => first.promise).mockResolvedValue(undefined);
    const applied = vi.fn();
    const controller = new AppZoomController(apply, applied, vi.fn());
    controller.request(1.1);
    controller.request(stepZoom(controller.requested, 1));
    controller.request(stepZoom(controller.requested, 1));
    expect(apply.mock.calls).toEqual([[1.1]]);
    expect(applied).not.toHaveBeenCalled();
    first.resolve();
    await vi.waitFor(() => expect(applied).toHaveBeenLastCalledWith(1.5));
    expect(apply.mock.calls).toEqual([[1.1], [1.5]]);
  });

  it('honors reset while an earlier native request is still pending', async () => {
    const first = deferred();
    const apply = vi.fn<(level: number) => Promise<void>>().mockImplementationOnce(() => first.promise).mockResolvedValue(undefined);
    const applied = vi.fn();
    const controller = new AppZoomController(apply, applied, vi.fn());
    controller.request(1.25);
    controller.request(1);
    first.resolve();
    await vi.waitFor(() => expect(applied).toHaveBeenLastCalledWith(1));
    expect(apply.mock.calls).toEqual([[1.25], [1]]);
  });

  it('retains the successful level after an error and allows retry', async () => {
    const apply = vi.fn<(level: number) => Promise<void>>().mockRejectedValueOnce(new Error('permission denied')).mockResolvedValue(undefined);
    const applied = vi.fn();
    const failed = vi.fn();
    const controller = new AppZoomController(apply, applied, failed);
    controller.request(1.25);
    await vi.waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(controller.requested).toBe(1);
    expect(applied).not.toHaveBeenCalled();
    controller.request(1.25);
    await vi.waitFor(() => expect(applied).toHaveBeenLastCalledWith(1.25));
  });

  it('does not let an old rejection discard a newer request', async () => {
    const first = deferred();
    const apply = vi.fn<(level: number) => Promise<void>>().mockImplementationOnce(() => first.promise).mockResolvedValue(undefined);
    const applied = vi.fn();
    const failed = vi.fn();
    const controller = new AppZoomController(apply, applied, failed);
    controller.request(1.1);
    controller.request(0.9);
    first.reject(new Error('temporarily unavailable'));
    await vi.waitFor(() => expect(applied).toHaveBeenLastCalledWith(0.9));
    expect(apply.mock.calls).toEqual([[1.1], [0.9]]);
    expect(failed).not.toHaveBeenCalled();
  });

  it('settles initialization if reset cancels a pending stored zoom that fails', async () => {
    const first = deferred();
    const apply = vi.fn<(level: number) => Promise<void>>().mockImplementationOnce(() => first.promise);
    const applied = vi.fn();
    const failed = vi.fn();
    const settled = vi.fn();
    const controller = new AppZoomController(apply, applied, failed, settled);
    controller.request(1.25);
    controller.request(1);
    first.reject(new Error('permission denied'));
    await vi.waitFor(() => expect(settled).toHaveBeenCalledOnce());
    expect(controller.requested).toBe(1);
    expect(applied).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });
});
