import { afterEach, expect, test, vi } from 'vitest';
import { VisibleImages } from './visible-images';

afterEach(() => vi.restoreAllMocks());

function setup() {
  const done: ((blob: Blob) => void)[] = [];
  const read = vi.fn((_key: string) => new Promise<Blob>((resolve) => done.push(resolve)));
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  return { images: new VisibleImages(read), create, revoke, read, done };
}

test('shares both pending and visible images until the last node leaves', async () => {
  const { images, create, revoke, read, done } = setup();
  const a = vi.fn(), b = vi.fn(), c = vi.fn();
  const first = images.watch('photo', a);
  const second = images.watch('photo', b);
  first();
  done[0](new Blob());
  await Promise.resolve();
  const third = images.watch('photo', c);
  expect(read).toHaveBeenCalledTimes(1);
  expect(create).toHaveBeenCalledTimes(1);
  expect(a).not.toHaveBeenCalled();
  expect(b).toHaveBeenCalledWith('blob:test');
  expect(c).toHaveBeenCalledWith('blob:test');
  second();
  expect(revoke).not.toHaveBeenCalled();
  third();
  third();
  expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:test');
});

test('skips scrolled-past requests and drops late responses after a note switch', async () => {
  const { images, create, read, done } = setup();
  const listener = vi.fn();
  const stop = images.watch('a', listener);
  images.watch('b', vi.fn());
  images.watch('c', vi.fn())();
  images.watch('d', vi.fn());
  expect(read.mock.calls.flat()).toEqual(['a', 'b']);
  stop();
  done[0](new Blob());
  await Promise.resolve();
  expect(read.mock.calls.flat()).toEqual(['a', 'b', 'd']);
  expect(create).not.toHaveBeenCalled();
  expect(listener).not.toHaveBeenCalled();
});

test('retries a failed transfer when the asset re-enters view', async () => {
  const { images, read, done } = setup();
  read.mockRejectedValueOnce(new Error('missing'));
  const listener = vi.fn();
  const release = images.watch('a', listener);
  await Promise.resolve();
  expect(listener).toHaveBeenCalledWith(undefined);
  release();
  images.watch('a', listener);
  done[0](new Blob());
  await Promise.resolve();
  expect(listener).toHaveBeenLastCalledWith('blob:test');
});
