import { test, expect, type Page } from '@playwright/test';
import type { Workspace } from '../src/types';

interface NativeWindowMock {
  calls: { command: string; args: Record<string, unknown> }[];
  trace: string[];
  savedWorkspace: Workspace | null;
  minimized: boolean;
  destroyed: boolean;
  maximized: boolean;
  fullscreen: boolean;
  holdWrites: boolean;
  failWrites: boolean;
  waitingWrites: number;
  releaseWrites: () => void;
  setWindowState: (state: { maximized?: boolean; fullscreen?: boolean }) => Promise<void>;
}

declare global {
  interface Window { __mocWindowMock: NativeWindowMock }
}

const titleInput = (page: Page) => page.getByRole('textbox', { name: 'Tiêu đề ghi chú', exact: true });
const documentInput = (page: Page) => page.getByRole('textbox', { name: 'Nội dung ghi chú', exact: true });

/** Exercises the real Tauri JS API and App save queue through a mocked IPC bridge.
 * This is not a substitute for testing window movement/transparency in GNOME. */
async function installNativeWindowMock(page: Page) {
  await page.addInitScript(() => {
    type EventPayload = { event: string; id: number; payload: unknown };
    const callbacks = new Map<number, (event: EventPayload) => unknown>();
    const listeners = new Map<number, { event: string; handler: number }>();
    let nextId = 1;
    let writeGates: (() => void)[] = [];

    const emit = async (event: string, payload: unknown) => {
      for (const [id, listener] of [...listeners]) {
        if (listener.event === event) {
          await callbacks.get(listener.handler)?.({ event, id, payload });
        }
      }
    };

    const mock: NativeWindowMock = {
      calls: [], trace: [], savedWorkspace: null,
      minimized: false, destroyed: false, maximized: false, fullscreen: false,
      holdWrites: false, failWrites: false, waitingWrites: 0,
      releaseWrites() {
        mock.holdWrites = false;
        const gates = writeGates;
        writeGates = [];
        gates.forEach(resolve => resolve());
      },
      async setWindowState(state) {
        if (state.maximized !== undefined) mock.maximized = state.maximized;
        if (state.fullscreen !== undefined) mock.fullscreen = state.fullscreen;
        await emit('tauri://resize', { width: innerWidth, height: innerHeight });
      },
    };

    Object.assign(window, {
      isTauri: true,
      __mocWindowMock: mock,
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
        transformCallback(callback: (event: EventPayload) => unknown) {
          const id = nextId++;
          callbacks.set(id, callback);
          return id;
        },
        async invoke(command: string, args: Record<string, unknown> = {}) {
          mock.calls.push({ command, args: structuredClone(args) });
          switch (command) {
            case 'plugin:event|listen': {
              const id = nextId++;
              listeners.set(id, { event: args.event as string, handler: args.handler as number });
              return id;
            }
            case 'plugin:event|unlisten':
              listeners.delete(args.eventId as number);
              return;
            case 'plugin:window|is_maximized': return mock.maximized;
            case 'plugin:window|is_fullscreen': return mock.fullscreen;
            case 'plugin:window|minimize':
              mock.minimized = true;
              return;
            case 'plugin:window|start_dragging':
            case 'plugin:window|start_resize_dragging': return;
            case 'plugin:window|toggle_maximize':
              await mock.setWindowState({ maximized: !mock.maximized });
              return;
            case 'plugin:window|close':
              mock.trace.push('close:requested');
              await emit('tauri://close-requested', null);
              return;
            case 'plugin:window|destroy':
              mock.trace.push('destroy');
              mock.destroyed = true;
              return;
            case 'load_workspace': return structuredClone(mock.savedWorkspace);
            case 'save_workspace': {
              const workspace = structuredClone(args.workspace) as Workspace;
              mock.trace.push('save:start');
              if (mock.holdWrites) {
                mock.waitingWrites++;
                await new Promise<void>(resolve => writeGates.push(resolve));
                mock.waitingWrites--;
              }
              if (mock.failWrites) {
                mock.trace.push('save:failed');
                throw new Error('Mock disk write failed');
              }
              mock.savedWorkspace = workspace;
              mock.trace.push('save:complete');
              return;
            }
            default: throw new Error(`Unexpected mocked IPC command: ${command}`);
          }
        },
      },
      __TAURI_EVENT_PLUGIN_INTERNALS__: {
        unregisterListener(_event: string, id: number) {
          const listener = listeners.get(id);
          if (listener) callbacks.delete(listener.handler);
          listeners.delete(id);
        },
      },
    });
  });
  await page.goto('/');
  await expect(titleInput(page)).toBeVisible();
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
}

test('browser preview shows the rounded frame with unavailable native controls', async ({ page }) => {
  await page.goto('/');
  await expect(titleInput(page)).toBeVisible();
  await expect(page.locator('.window-frame')).toHaveAttribute('data-native', 'false');
  await expect(page.locator('.window-frame')).toHaveCSS('border-radius', '8px');
  await expect(page.getByRole('group', { name: 'Điều khiển cửa sổ' }).getByRole('button')).toHaveCount(2);
  for (const name of ['Đóng cửa sổ', 'Thu nhỏ cửa sổ']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('title', 'Chỉ dùng trong ứng dụng desktop');
  }
});

test('mocked native controls route minimize, drag and resize; maximized/fullscreen edges are square', async ({ page }) => {
  await installNativeWindowMock(page);
  const frame = page.locator('.window-frame');
  const header = page.locator('.window-titlebar');
  await expect(frame).toHaveAttribute('data-native', 'true');
  await expect(frame).toHaveCSS('border-radius', '8px');

  await page.getByRole('button', { name: 'Thu nhỏ cửa sổ', exact: true }).click();
  expect(await page.evaluate(() => window.__mocWindowMock.minimized)).toBe(true);
  // A control must not also begin moving the window.
  expect(await page.evaluate(() => window.__mocWindowMock.calls.some(call => call.command === 'plugin:window|start_dragging'))).toBe(false);

  await header.click({ position: { x: 300, y: 16 } });
  expect(await page.evaluate(() => window.__mocWindowMock.calls.some(call => call.command === 'plugin:window|start_dragging'))).toBe(true);
  await page.locator('.window-resize-handle[data-direction="SouthEast"]').click();
  expect(await page.evaluate(() => window.__mocWindowMock.calls.find(call => call.command === 'plugin:window|start_resize_dragging')?.args))
    .toEqual({ label: 'main', value: 'SouthEast' });

  await header.dblclick({ position: { x: 300, y: 16 } });
  await expect(frame).toHaveClass(/is-maximized/);
  await expect(frame).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.window-resize-handle')).toHaveCount(0);
  await header.dblclick({ position: { x: 300, y: 16 } });
  await expect(frame).not.toHaveClass(/is-maximized/);
  await expect(frame).toHaveCSS('border-radius', '8px');

  await page.evaluate(() => window.__mocWindowMock.setWindowState({ fullscreen: true }));
  await expect(frame).toHaveClass(/is-fullscreen/);
  await expect(frame).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.window-resize-handle')).toHaveCount(0);
  await page.evaluate(() => window.__mocWindowMock.setWindowState({ fullscreen: false }));
  await expect(frame).toHaveCSS('border-radius', '8px');
});

test('custom close waits for an in-flight save and the newest pending edit before destruction', async ({ page }) => {
  await installNativeWindowMock(page);
  await page.evaluate(() => {
    window.__mocWindowMock.trace.length = 0;
    window.__mocWindowMock.holdWrites = true;
  });
  await titleInput(page).fill('Đóng sau khi lưu');
  await documentInput(page).fill('Bản đang ghi xuống đĩa');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.waitingWrites)).toBe(1);
  // A newer snapshot arrives while the first write is still running.
  await documentInput(page).fill('Bản cuối cùng phải được giữ lại.');
  await page.getByRole('button', { name: 'Đóng cửa sổ', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.trace.includes('close:requested'))).toBe(true);
  expect(await page.evaluate(() => window.__mocWindowMock.destroyed)).toBe(false);

  await page.evaluate(() => window.__mocWindowMock.releaseWrites());
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.destroyed)).toBe(true);
  const result = await page.evaluate(() => ({
    trace: window.__mocWindowMock.trace,
    note: window.__mocWindowMock.savedWorkspace?.notes.find(note => note.title === 'Đóng sau khi lưu'),
  }));
  expect(result.note?.plainText).toBe('Bản cuối cùng phải được giữ lại.');
  expect(result.trace.filter(event => event === 'save:complete')).toHaveLength(2);
  expect(result.trace.indexOf('destroy')).toBeGreaterThan(result.trace.lastIndexOf('save:complete'));
  expect(result.trace.filter(event => event === 'close:requested')).toHaveLength(2);
});

test('a failed close-time save keeps the window open and can be retried', async ({ page }) => {
  await installNativeWindowMock(page);
  await page.evaluate(() => { window.__mocWindowMock.failWrites = true; });
  await documentInput(page).fill('Nội dung chưa được phép mất.');
  await page.getByRole('button', { name: 'Đóng cửa sổ', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Chưa lưu được');
  await expect(page.getByRole('status')).toContainText('Hãy thử lưu lại trước khi đóng');
  expect(await page.evaluate(() => window.__mocWindowMock.destroyed)).toBe(false);

  await page.evaluate(() => { window.__mocWindowMock.failWrites = false; });
  await page.getByRole('button', { name: 'Thử lưu lại', exact: true }).click();
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.getByRole('button', { name: 'Đóng cửa sổ', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.destroyed)).toBe(true);
  expect(await page.evaluate(() => window.__mocWindowMock.savedWorkspace?.notes.some(note => note.plainText === 'Nội dung chưa được phép mất.'))).toBe(true);
});
