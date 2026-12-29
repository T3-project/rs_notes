import { test as freshInstall } from '@playwright/test';
import { test, expect, type Page } from './vietnamese';
import type { Workspace } from '../src/types';

interface NativeWindowMock {
  calls: { command: string; args: Record<string, unknown> }[];
  trace: string[];
  savedWorkspace: Workspace | null;
  minimized: boolean;
  destroyed: boolean;
  maximized: boolean;
  fullscreen: boolean;
  tiled: boolean;
  holdFrameQuery: boolean;
  waitingFrameQueries: number;
  releaseFrameQueries: () => void;
  holdWrites: boolean;
  failWrites: boolean;
  waitingWrites: number;
  releaseWrites: () => void;
  zoom: number;
  holdZoom: boolean;
  failZoom: boolean;
  waitingZoom: number;
  activeZoom: number;
  maximumConcurrentZoom: number;
  releaseZoom: () => void;
  setWindowState: (state: { maximized?: boolean; fullscreen?: boolean; tiled?: boolean }) => Promise<void>;
}

declare global {
  interface Window { __mocWindowMock: NativeWindowMock }
}

const titleInput = (page: Page) => page.getByRole('textbox', { name: 'Tiêu đề ghi chú', exact: true });
const documentInput = (page: Page) => page.getByRole('textbox', { name: 'Nội dung ghi chú', exact: true });

/** Exercises the real Tauri JS API and App save queue through a mocked IPC bridge.
 * This is not a substitute for testing window movement/transparency in GNOME. */
async function installNativeWindowMock(page: Page, options: { decorationLayout?: string; failBackup?: boolean; firstRun?: boolean; tiled?: boolean; holdFrameQuery?: boolean; holdZoom?: boolean } = {}) {
  await page.addInitScript(({ decorationLayout = 'close,minimize:', failBackup = false, firstRun = false, tiled = false, holdFrameQuery = false, holdZoom = false }) => {
    const initial = firstRun;
    type EventPayload = { event: string; id: number; payload: unknown };
    const callbacks = new Map<number, (event: EventPayload) => unknown>();
    const listeners = new Map<number, { event: string; handler: number }>();
    let nextId = 1;
    let writeGates: (() => void)[] = [];
    let frameQueryGates: (() => void)[] = [];
    let zoomGates: (() => void)[] = [];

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
      tiled, holdFrameQuery, waitingFrameQueries: 0,
      holdWrites: false, failWrites: false, waitingWrites: 0,
      zoom: 1, holdZoom, failZoom: false, waitingZoom: 0, activeZoom: 0, maximumConcurrentZoom: 0,
      releaseFrameQueries() {
        mock.holdFrameQuery = false;
        const gates = frameQueryGates;
        frameQueryGates = [];
        gates.forEach(resolve => resolve());
      },
      releaseWrites() {
        mock.holdWrites = false;
        const gates = writeGates;
        writeGates = [];
        gates.forEach(resolve => resolve());
      },
      releaseZoom() {
        mock.holdZoom = false;
        const gates = zoomGates;
        zoomGates = [];
        gates.forEach(resolve => resolve());
      },
      async setWindowState(state) {
        if (state.maximized !== undefined) mock.maximized = state.maximized;
        if (state.fullscreen !== undefined) mock.fullscreen = state.fullscreen;
        if (state.tiled !== undefined) {
          mock.tiled = state.tiled;
          await emit('pleiades:window-state', { tiled: mock.tiled, decorationLayout });
        }
        if (state.maximized !== undefined || state.fullscreen !== undefined) {
          await emit('tauri://resize', { width: innerWidth, height: innerHeight });
        }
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
            case 'plugin:window|is_focused': return true;
            case 'plugin:pleiades-desktop|close_ready': return;
            case 'plugin:window|is_maximized': return mock.maximized;
            case 'plugin:window|is_fullscreen': return mock.fullscreen;
            case 'plugin:webview|set_webview_zoom': {
              mock.activeZoom++;
              mock.maximumConcurrentZoom = Math.max(mock.maximumConcurrentZoom, mock.activeZoom);
              try {
                if (mock.holdZoom) {
                  mock.waitingZoom++;
                  await new Promise<void>(resolve => zoomGates.push(resolve));
                  mock.waitingZoom--;
                }
                if (mock.failZoom) throw new Error('Mock zoom permission denied');
                mock.zoom = args.value as number;
                return;
              } finally { mock.activeZoom--; }
            }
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
              await emit('pleiades:close-request', { requestId: 42 });
              return;
            case 'plugin:pleiades-desktop|close_response':
              if (args.requestId !== 42) throw new Error('Mismatched close request');
              if (!args.allow) { mock.trace.push('close:blocked'); return; }
              mock.trace.push('destroy');
              mock.destroyed = true;
              return;
            case 'choose_vault': firstRun = !args.suggested; return !firstRun;
            case 'read_preferences': return localStorage.getItem('notes.preferences.v2');
            case 'save_preferences':
            case 'set_language': return null;
            case 'vault_status': return { active: firstRun ? null : '/test/rs_notes', suggested: '/test/rs_notes', legacy: false };
            case 'confirm_workspace':
              if (failBackup) throw new Error('No space for backup');
              return { path: '/test/upgrade', bytes: 4096 };
            case 'finish_open': return null;
            case 'restore_backup': return '/test/recovered';
            case 'load_workspace': {
              if (initial) return {index:null,files:{}};
              const workspace = mock.savedWorkspace ?? JSON.parse(localStorage.getItem('notes.workspace.v2')!);
              mock.savedWorkspace = structuredClone(workspace);
              const documents = workspace.notes.map((n: Workspace['notes'][number]) =>
                ({id:n.id, markdown:n.plainText, path:'Notes/'+n.id+'.md', external:false}));
              const files = Object.fromEntries(documents.map((d:{path:string;markdown:string}) => [d.path,d.markdown]));
              return {index:{workspace,documents},files};
            }
            case 'plugin:pleiades-desktop|frame_state': {
              const snapshot = { tiled: mock.tiled, decorationLayout };
              if (mock.holdFrameQuery) {
                mock.waitingFrameQueries++;
                await new Promise<void>(resolve => frameQueryGates.push(resolve));
                mock.waitingFrameQueries--;
              }
              return snapshot;
            }
            case 'external_changes': return false;
            case 'save_changes':
            case 'save_workspace': {
              const workspace = structuredClone(args.workspace ?? mock.savedWorkspace) as Workspace;
              if (args.notes) {
                const changes = args.notes as Workspace['notes'];
                workspace.notes = workspace.notes.map(n => changes.find(other => other.id === n.id) ?? n);
              }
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
  }, options);
  await page.goto('/');
  if (options.firstRun || options.failBackup) return;
  await expect(titleInput(page)).toBeVisible();
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
}

test('browser preview shows the rounded frame with unavailable native controls', async ({ page }) => {
  await page.goto('/');
  await expect(titleInput(page)).toBeVisible();
  await expect(page.locator('.window-frame')).toHaveAttribute('data-native', 'false');
  await expect(page.locator('.window-frame')).toHaveCSS('border-radius', '8px');
  await expect(page.locator('.window-startup-toolbar')).toHaveCount(0);
  await expect(page.getByRole('group', { name: 'Điều khiển cửa sổ' })).toHaveCount(1);
  await expect(page.getByRole('group', { name: 'Điều khiển cửa sổ' }).getByRole('button')).toHaveCount(1);
  for (const name of ['Đóng cửa sổ']) {
    await expect(page.getByRole('button', { name, exact: true })).toBeDisabled();
    await expect(page.getByRole('button', { name, exact: true })).toHaveAttribute('title', 'Chỉ dùng trong ứng dụng desktop');
  }
});

test('mocked native controls route minimize, drag and resize; maximized/fullscreen edges are square', async ({ page }) => {
  await installNativeWindowMock(page);
  const frame = page.locator('.window-frame');
  // The client toolbar is the drag region. Its spacer is non-interactive;
  // clicking coordinates across the entire toolbar could hit an actual button.
  const header = page.locator('.document-topbar .topbar-spacer');
  await expect(frame).toHaveAttribute('data-native', 'true');
  await expect(frame).toHaveCSS('border-radius', '8px');

  await page.getByRole('button', { name: 'Thu nhỏ cửa sổ', exact: true }).click();
  expect(await page.evaluate(() => window.__mocWindowMock.minimized)).toBe(true);
  // A control must not also begin moving the window.
  expect(await page.evaluate(() => window.__mocWindowMock.calls.some(call => call.command === 'plugin:window|start_dragging'))).toBe(false);

  await header.click();
  expect(await page.evaluate(() => window.__mocWindowMock.calls.some(call => call.command === 'plugin:window|start_dragging'))).toBe(true);
  await page.locator('.p-window-resize-handle[data-direction="SouthEast"]').click();
  expect(await page.evaluate(() => window.__mocWindowMock.calls.find(call => call.command === 'plugin:window|start_resize_dragging')?.args))
    .toEqual({ label: 'main', value: 'SouthEast' });

  await header.dblclick();
  await expect(frame).toHaveAttribute('data-window-state', 'maximized');
  await expect(frame).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.p-window-resize-handle')).toHaveCount(0);
  await header.dblclick();
  await expect(frame).not.toHaveAttribute('data-window-state', 'maximized');
  await expect(frame).toHaveCSS('border-radius', '8px');

  await page.evaluate(() => window.__mocWindowMock.setWindowState({ fullscreen: true }));
  await expect(frame).toHaveAttribute('data-window-state', 'fullscreen');
  await expect(frame).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.p-window-resize-handle')).toHaveCount(0);
  await page.evaluate(() => window.__mocWindowMock.setWindowState({ fullscreen: false }));
  await expect(frame).toHaveCSS('border-radius', '8px');
});

test('restored tiled windows have square edges and update on native tile events', async ({ page }) => {
  await installNativeWindowMock(page, { tiled: true });
  const frame = page.locator('.window-frame');
  await expect(frame).toHaveAttribute('data-window-state', 'tiled');
  await expect(frame).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.p-window-resize-handle')).toHaveCount(0);

  const calls = await page.evaluate(() => window.__mocWindowMock.calls);
  const subscription = calls.findIndex(call => call.command === 'plugin:event|listen' && call.args.event === 'pleiades:window-state');
  const query = calls.findIndex(call => call.command === 'plugin:pleiades-desktop|frame_state');
  expect(subscription).toBeGreaterThanOrEqual(0);
  expect(query).toBeGreaterThan(subscription);

  // Tiling can change without a resize; the GTK event alone updates the frame.
  await page.evaluate(() => window.__mocWindowMock.setWindowState({ tiled: false }));
  await expect(frame).not.toHaveAttribute('data-window-state', 'tiled');
  await expect(frame).toHaveCSS('border-radius', '8px');
  await expect(page.locator('.p-window-resize-handle')).toHaveCount(8);
  await page.evaluate(() => window.__mocWindowMock.setWindowState({ tiled: true }));
  await expect(frame).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.p-window-resize-handle')).toHaveCount(0);
});

test('a delayed initial native frame snapshot cannot overwrite a newer tile event', async ({ page }) => {
  await installNativeWindowMock(page, { holdFrameQuery: true });
  const frame = page.locator('.window-frame');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.waitingFrameQueries)).toBeGreaterThan(0);

  // The initial query captured tiled=false. Deliver a newer event first, then
  // release that stale response to reproduce IPC delivery in the opposite order.
  await page.evaluate(() => window.__mocWindowMock.setWindowState({ tiled: true }));
  await expect(frame).toHaveAttribute('data-window-state', 'tiled');
  await page.evaluate(() => window.__mocWindowMock.releaseFrameQueries());
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.waitingFrameQueries)).toBe(0);
  await expect(frame).toHaveAttribute('data-window-state', 'tiled');
  await expect(frame).toHaveCSS('border-radius', '0px');
  await expect(page.locator('.p-window-resize-handle')).toHaveCount(0);
});

test('three left-side desktop controls leave room for navigation, search and suggestions', async ({ page }) => {
  await installNativeWindowMock(page, { decorationLayout: 'close,minimize,maximize:' });
  const bar = page.locator('.document-topbar');
  await expect(bar.locator('.document-navigation .p-window-control')).toHaveCount(3);
  for (const width of [960, 720, 719, 480, 360, 320]) {
    await page.setViewportSize({ width, height: 480 });
    await expect(page.locator('#notes-panel')).toHaveJSProperty('inert', width < 720);
    const nav = (await bar.locator('.document-navigation').boundingBox())!;
    const search = (await bar.locator('.search-field').boundingBox())!;
    const actions = (await bar.locator('.document-actions').boundingBox())!;
    expect(nav.x + nav.width).toBeLessThan(search.x);
    expect(search.x + search.width).toBeLessThan(actions.x);
    expect(actions.x + actions.width).toBeLessThanOrEqual(width);
    await bar.locator('input').fill('yen');
    const results = bar.locator('.matches');
    await expect(results).toBeVisible();
    const box = (await results.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await page.keyboard.press('Escape');
  }
});

test('one fixed controls group remains available across folder and focus modes', async ({ page }) => {
  await installNativeWindowMock(page);
  const controls = page.getByRole('group', { name: 'Điều khiển cửa sổ' });
  const expectControls = async () => {
    await expect(controls).toHaveCount(1);
    await expect(page.locator('.document-topbar').getByRole('group', { name: 'Điều khiển cửa sổ' })).toBeVisible();
    await expect(controls.getByRole('button')).toHaveCount(2);
    await expect(page.locator('.window-startup-toolbar')).toHaveCount(0);
  };

  await expectControls();
  await page.getByRole('button', { name: 'Ẩn thư mục', exact: true }).click();
  await expectControls();
  await controls.getByRole('button', { name: 'Thu nhỏ cửa sổ', exact: true }).click();
  expect(await page.evaluate(() => window.__mocWindowMock.minimized)).toBe(true);

  await page.evaluate(() => { window.__mocWindowMock.minimized = false; });
  await page.getByRole('button', { name: 'Chế độ tập trung', exact: true }).click();
  await expectControls();
  await controls.getByRole('button', { name: 'Thu nhỏ cửa sổ', exact: true }).click();
  expect(await page.evaluate(() => window.__mocWindowMock.minimized)).toBe(true);
  await page.getByRole('button', { name: 'Thoát chế độ tập trung', exact: true }).click();
  await expectControls();
  await page.getByRole('button', { name: 'Hiện thư mục', exact: true }).click();
  await expectControls();

  // Every interaction above was a button; moving/recreating controls must not
  // turn any of those actions into a native drag operation.
  expect(await page.evaluate(() => window.__mocWindowMock.calls.some(call => call.command === 'plugin:window|start_dragging'))).toBe(false);
});

test('dialog keyboard focus returns from native window controls after minimize', async ({ page }) => {
  await installNativeWindowMock(page);
  await page.getByRole('button', { name: 'Cài đặt và sao lưu', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Cài đặt', exact: true });
  const first = dialog.getByRole('button', { name: 'Đóng hộp thoại', exact: true });
  const last = dialog.getByRole('button', { name: 'Nhập bản sao lưu', exact: true });
  const minimize = page.getByRole('button', { name: 'Thu nhỏ cửa sổ', exact: true });
  await expect(dialog).toBeVisible();

  // Window controls remain clickable above the modal backdrop. A real window
  // can restore with its minimize button still focused; the mock preserves it.
  await minimize.click();
  expect(await page.evaluate(() => window.__mocWindowMock.minimized)).toBe(true);
  await expect(minimize).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();

  // Reverse navigation must also return to the dialog, never to an underlying
  // app toolbar button. Normal first/last wrapping still works afterwards.
  await minimize.focus();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await expect(dialog).toBeVisible();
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
  const batches = await page.evaluate(() => window.__mocWindowMock.calls
    .filter(call => call.command === 'save_changes').map(call => call.args));
  expect(batches).toHaveLength(2);
  for (const batch of batches) {
    expect(batch.notes).toHaveLength(1);
    expect(batch.documents).toHaveLength(1);
    expect(batch.workspace).toBeUndefined();
  }
  expect(result.trace.indexOf('destroy')).toBeGreaterThan(result.trace.lastIndexOf('save:complete'));
  expect(result.trace.filter(event => event === 'close:requested')).toHaveLength(1);
});

test('a failed close-time save keeps the window open and can be retried', async ({ page }) => {
  await installNativeWindowMock(page);
  await page.evaluate(() => { window.__mocWindowMock.failWrites = true; });
  await documentInput(page).fill('Nội dung chưa được phép mất.');
  await page.getByRole('button', { name: 'Đóng cửa sổ', exact: true }).click();
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.trace.includes('close:blocked'))).toBe(true);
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

test('native zoom shortcuts use the webview API, preserve input and restore the saved level', async ({ page }) => {
  await installNativeWindowMock(page, { holdZoom: true });
  await page.evaluate(() => { window.__mocWindowMock.holdZoom = false; });
  await documentInput(page).fill('Xin chào, nội dung không đổi khi thu phóng.');
  await page.keyboard.press('Control+Equal');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.zoom)).toBe(1.1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2') || '{}').zoom)).toBe(1.1);
  expect(await page.evaluate(() => window.__mocWindowMock.calls.filter(call => call.command === 'plugin:webview|set_webview_zoom')))
    .toEqual([{ command: 'plugin:webview|set_webview_zoom', args: { label: 'main', value: 1.1 } }]);
  await expect(documentInput(page)).toHaveText('Xin chào, nội dung không đổi khi thu phóng.');
  // Native execution must not also apply browser CSS zoom. The IPC mock tests
  // routing and state; the real WebKit rendering is exercised on the desktop.
  expect(await page.evaluate(() => document.documentElement.style.zoom)).toBe('');
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--p-css-zoom').trim())).toBe('1');

  await page.evaluate(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: '-', code: 'Minus', ctrlKey: true, isComposing: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: '-', code: 'Minus', ctrlKey: true, altKey: true }));
  });
  expect(await page.evaluate(() => window.__mocWindowMock.calls.filter(call => call.command === 'plugin:webview|set_webview_zoom'))).toHaveLength(1);

  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.reload();
  await expect(titleInput(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.waitingZoom)).toBe(1);
  // A delayed startup application must not replace the existing preference
  // with the initial WebKit default while the request is still pending.
  expect(await page.evaluate(() => window.__mocWindowMock.zoom)).toBe(1);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2') || '{}').zoom)).toBe(1.1);
  await page.evaluate(() => window.__mocWindowMock.releaseZoom());
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.zoom)).toBe(1.1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2') || '{}').zoom)).toBe(1.1);
  expect(await page.evaluate(() => window.__mocWindowMock.calls.filter(call => call.command === 'plugin:webview|set_webview_zoom').map(call => call.args.value))).toEqual([1.1]);

  await page.keyboard.press('Control+Minus');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.zoom)).toBe(1);
  await page.keyboard.press('Control+Minus');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.zoom)).toBe(0.9);
  await page.keyboard.press('Control+Digit0');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.zoom)).toBe(1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2') || '{}').zoom)).toBe(1);
});

test('native zoom requests are serialized and a failed change preserves the applied preference', async ({ page }) => {
  await installNativeWindowMock(page);
  await page.evaluate(() => { window.__mocWindowMock.holdZoom = true; });
  await page.keyboard.press('Control+Equal');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.waitingZoom)).toBe(1);
  await page.keyboard.press('Control+Equal');
  await page.keyboard.press('Control+Equal');
  expect(await page.evaluate(() => window.__mocWindowMock.calls.filter(call => call.command === 'plugin:webview|set_webview_zoom').map(call => call.args.value))).toEqual([1.1]);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2') || '{}').zoom)).toBe(1);

  await page.evaluate(() => window.__mocWindowMock.releaseZoom());
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.zoom)).toBe(1.5);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2') || '{}').zoom)).toBe(1.5);
  expect(await page.evaluate(() => window.__mocWindowMock.calls.filter(call => call.command === 'plugin:webview|set_webview_zoom').map(call => call.args.value))).toEqual([1.1, 1.5]);
  expect(await page.evaluate(() => window.__mocWindowMock.maximumConcurrentZoom)).toBe(1);

  await page.evaluate(() => { window.__mocWindowMock.failZoom = true; });
  await page.keyboard.press('Control+Minus');
  await expect(page.getByRole('status')).toContainText('Không thể đổi mức thu phóng');
  expect(await page.evaluate(() => window.__mocWindowMock.zoom)).toBe(1.5);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2') || '{}').zoom)).toBe(1.5);

  await page.evaluate(() => { window.__mocWindowMock.failZoom = false; });
  await page.keyboard.press('Control+Digit0');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.zoom)).toBe(1);
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2') || '{}').zoom)).toBe(1);
});

freshInstall('first launch waits for a vault choice, and cancelling the picker writes nothing', async ({ page }) => {
  await installNativeWindowMock(page, { firstRun: true });
  await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'Welcome to Notes' })).toBeVisible();
  await page.getByRole('button', { name: 'Tiếng Việt' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'vi');
  await expect.poll(() => page.evaluate(() => window.__mocWindowMock.calls.filter(c => c.command === 'set_language').at(-1)?.args.language)).toBe('vi');
  await page.getByText('Tiếp tục').click();
  await page.getByText('Tiếp tục').click();
  await page.getByText('Chọn thư mục khác…').click();
  await expect(page.getByText('Dùng thư mục mặc định')).toBeEnabled();
  expect(await page.evaluate(() => window.__mocWindowMock.savedWorkspace)).toBeNull();
  await page.getByText('Dùng thư mục mặc định').click();
  await expect(page.getByText('Tạo thư mục đầu tiên')).toBeVisible();
  expect(await page.evaluate(() => window.__mocWindowMock.savedWorkspace)).toEqual({version:1,folders:[],notes:[],tags:[]});
  const commands = await page.evaluate(() => window.__mocWindowMock.calls.map(c=>c.command));
  expect(commands.indexOf('save_workspace')).toBeLessThan(commands.indexOf('finish_open'));
});


test('a failed snapshot blocks initial saves and sample notes', async ({ page }) => {
  await installNativeWindowMock(page, { failBackup: true });
  await expect(page.getByText(/No space for backup/)).toBeVisible();
  await expect(titleInput(page)).toHaveCount(0);
  expect(await page.evaluate(() => window.__mocWindowMock.calls.some(call => call.command === 'save_workspace'))).toBe(false);
});

test('restore creates a separate copy without switching libraries', async ({ page }) => {
  await installNativeWindowMock(page);
  const title = await titleInput(page).innerText();
  await page.getByRole('button', { name: 'Cài đặt và sao lưu', exact: true }).click();
  await page.getByText(/Bản sao trước nâng cấp/).click();
  await page.getByRole('button', { name: 'Khôi phục bản sao…' }).click();
  await expect(page.getByText(/Đã khôi phục tại/)).toContainText('/test/recovered');
  await page.keyboard.press('Escape');
  await expect(titleInput(page)).toHaveText(title);
  const commands = await page.evaluate(() => window.__mocWindowMock.calls.map(c => c.command));
  expect(commands.indexOf('confirm_workspace')).toBeLessThan(commands.indexOf('finish_open'));
  expect(commands).not.toContain('choose_vault');
});
