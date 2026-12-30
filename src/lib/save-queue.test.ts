import { afterEach, test, expect, vi } from 'vitest';
import { newNote } from './model';
import { SaveQueue } from './save-queue';
afterEach(() => vi.useRealTimers());
test('lazy snapshots, IME and dragging suppress commits', async () => {
  vi.useFakeTimers();
  const read = vi.fn(() => newNote('q').content),
    write = vi.fn(async () => 2);
  const q = new SaveQueue(write, vi.fn(), vi.fn());
  q.composing = true;
  q.edit(newNote('q'), { content: read });
  await vi.advanceTimersByTimeAsync(5000);
  q.composing = false;
  q.dragging = true;
  q.schedule();
  await vi.advanceTimersByTimeAsync(5000);
  expect(read).not.toHaveBeenCalled();
  q.dragging = false;
  q.schedule();
  await vi.advanceTimersByTimeAsync(350);
  expect(write).toHaveBeenCalledTimes(1);
});
test('keeps changes after failure, retries and serializes late edits by revision', async () => {
  const n = newNote('q');
  const write = vi.fn(async (data: typeof n) => data.revision + 1).mockRejectedValueOnce(Error('disk full'));
  const q = new SaveQueue(write, vi.fn(), vi.fn());
  q.edit(n, { title: 'draft' });
  await expect(q.flush()).rejects.toThrow('disk full');
  expect(q.pending).toBe(true);
  const first = q.flush();
  q.edit(n, { title: 'newer' });
  await first;
  await q.flush();
  expect(write.mock.calls[2][0]).toMatchObject({ revision: 2, title: 'newer' });
  expect(q.pending).toBe(false);
});
test('forces a save at five seconds while typing', async () => {
  vi.useFakeTimers();
  const write = vi.fn(async () => 2);
  const q = new SaveQueue(write, vi.fn(), vi.fn()),
    n = newNote('q');
  for (let i = 0; i < 20; i++) {
    q.edit(n, { title: String(i) });
    await vi.advanceTimersByTimeAsync(250);
  }
  expect(write).toHaveBeenCalledTimes(1);
});
