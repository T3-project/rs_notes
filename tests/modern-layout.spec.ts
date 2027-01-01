import { expect, test, type Locator, type Page } from './vietnamese';

const PREFERENCES_KEY = 'notes.preferences.v2';
const titleInput = (page: Page) => page.getByRole('textbox', { name: 'Tiêu đề ghi chú', exact: true });
const documentInput = (page: Page) => page.getByRole('textbox', { name: 'Nội dung ghi chú', exact: true });

async function openApp(page: Page, zoom = 1) {
  await page.addInitScript(({ key, level }) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ theme: 'light', folders: true, zoom: level }));
  }, { key: PREFERENCES_KEY, level: zoom });
  await page.goto('/');
  await expect(titleInput(page)).toBeVisible();
}

async function preferences(page: Page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) || '{}'), PREFERENCES_KEY);
}

async function dragBy(page: Page, separator: Locator, delta: number) {
  const bounds = await separator.boundingBox();
  expect(bounds).not.toBeNull();
  const x = bounds!.x + bounds!.width / 2;
  const y = bounds!.y + Math.min(100, bounds!.height / 2);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + delta, y, { steps: 8 });
  await page.mouse.up();
}

async function expectFits(page: Page, element: Locator) {
  await expect(element).toBeVisible();
  await expect.poll(async () => {
    const bounds = await element.boundingBox();
    if (!bounds) return false;
    const viewport = page.viewportSize()!;
    return bounds.x >= -1 && bounds.y >= -1
      && bounds.x + bounds.width <= viewport.width + 1
      && bounds.y + bounds.height <= viewport.height + 1;
  }).toBe(true);
}

async function expectCaretAligned(page: Page) {
  const caret = page.locator('.editor-smooth-caret');
  await expect(caret).toBeVisible();
  await expect.poll(() => caret.evaluate(element => {
    const selection = document.getSelection();
    if ((element as HTMLElement).hidden || !selection?.isCollapsed || !selection.rangeCount) return Infinity;
    const native = selection.getRangeAt(0).getBoundingClientRect();
    const visual = element.getBoundingClientRect();
    return Math.max(Math.abs(visual.left - native.left), Math.abs(visual.top - native.top));
  })).toBeLessThan(2.5);
}

test('joined folder and list surfaces align with editor and tags, compact mode hides icons', async ({ page }) => {
  await openApp(page);
  await expect(page.locator('.workspace-label, .folder-bottom, .list-footer, .editor-footer')).toHaveCount(0);
  const surfaces = page.locator('.panel-surface.folder-surface, .panel-surface.notes-surface, .tags-surface, .editor-panel > .rich-editor');
  await expect(surfaces).toHaveCount(4);
  const bounds = await surfaces.evaluateAll(elements => elements.map(element => ({
    top: element.getBoundingClientRect().top,
    radius: parseFloat(getComputedStyle(element).borderTopLeftRadius),
  })));
  expect(Math.max(...bounds.map(value => value.top)) - Math.min(...bounds.map(value => value.top))).toBeLessThan(2);
  expect(bounds.map(value => value.radius)).toEqual([8, 0, 8, 8]);

  const cards = page.locator('.note-card');
  await expect(cards).toHaveCount(4);
  await expect(cards.locator('.note-card-time')).toHaveCount(4);
  const rows = page.locator('.note-group');
  const firstGap = await cards.first().evaluate(card =>
    card.getBoundingClientRect().top - card.closest('.notes-scroll')!.getBoundingClientRect().top);
  expect(firstGap).toBe(10);
  await expect(rows.locator('.card-preview')).toHaveCount(0);
  await expect(rows.locator('.card-folder svg')).toHaveCount(4);
  await expect(rows.first().locator('.card-folder')).toHaveText('');
  await expect(cards.first()).toHaveAccessibleDescription('Ghi chú');
  await expect(rows.locator('.card-tags')).toHaveCount(0);
  expect(await rows.evaluateAll(items => items.map(el => el.getBoundingClientRect().height))).toEqual([52, 52, 52, 52]);
  await page.getByLabel('Sắp xếp và chọn danh sách').click();
  await page.getByText('Danh sách gọn').click();
  await expect(cards.locator('.card-preview')).toHaveCount(0);
  const allHeight = (await cards.first().boundingBox())!.height;
  await expect(rows.first()).toHaveCSS('height', '52px');

  const folders = page.getByRole('complementary', { name: 'Thư mục' });
  await folders.getByRole('button', { name: /^Cá nhân/ }).click();
  await expect(cards).toHaveCount(2);
  await expect(rows.locator('.card-folder')).toHaveCount(0);
  expect((await cards.first().boundingBox())!.height).toBe(allHeight);

  await folders.getByRole('button', { name: /^Đã ghim/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.note-card-time')).toHaveCount(1);
  await page.getByRole('button', { name: 'Thao tác ghi chú', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Lưu trữ', exact: true }).click();
  await folders.getByRole('button', { name: /^Kho lưu trữ/ }).click();
  await expect(cards).toHaveCount(1);
  await expect(cards.locator('.note-card-time')).toHaveCount(1);
});

test('column dividers support pointer and keyboard resizing, retain preferences and recover after a narrow window', async ({ page }) => {
  await openApp(page);
  const folder = page.locator('.folder-panel');
  const notes = page.locator('.notes-panel');
  const folderDivider = page.getByRole('separator', { name: 'Độ rộng cột thư mục', exact: true });
  const notesDivider = page.getByRole('separator', { name: 'Độ rộng danh sách ghi chú', exact: true });
  const originalEditor = await documentInput(page).elementHandle();
  const originalText = await documentInput(page).innerText();
  const beforeFolder = (await folder.boundingBox())!.width;
  const beforeNotes = (await notes.boundingBox())!.width;

  await dragBy(page, folderDivider, 65);
  await expect.poll(async () => (await folder.boundingBox())!.width).toBeCloseTo(beforeFolder + 65, 0);
  await dragBy(page, notesDivider, 85);
  await expect.poll(async () => (await notes.boundingBox())!.width).toBeCloseTo(beforeNotes + 85, 0);
  await folderDivider.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await folder.boundingBox())!.width).toBeCloseTo(beforeFolder + 69, 0);
  await notesDivider.dblclick();
  await expect.poll(async () => (await notes.boundingBox())!.width).toBeCloseTo(beforeNotes, 0);
  await dragBy(page, notesDivider, 40);
  expect(await originalEditor!.evaluate(element => element.isConnected)).toBe(true);
  await expect(documentInput(page)).toHaveText(originalText, { useInnerText: true });

  const wanted = (await preferences(page)).columnWidths;
  expect(wanted.folderWidth).toBeCloseTo(beforeFolder + 69, 0);
  expect(wanted.notesWidth).toBeCloseTo(beforeNotes + 40, 0);
  await page.setViewportSize({ width: 720, height: 480 });
  await expectFits(page, page.locator('.editor-panel'));
  expect((await preferences(page)).columnWidths).toEqual(wanted);
  await page.setViewportSize({ width: 1440, height: 960 });
  await expect.poll(async () => (await folder.boundingBox())!.width).toBeCloseTo(wanted.folderWidth, 0);
  await expect.poll(async () => (await notes.boundingBox())!.width).toBeCloseTo(wanted.notesWidth, 0);

  await page.reload();
  await expect(titleInput(page)).toBeVisible();
  await expect.poll(async () => (await folder.boundingBox())!.width).toBeCloseTo(wanted.folderWidth, 0);
  await expect.poll(async () => (await notes.boundingBox())!.width).toBeCloseTo(wanted.notesWidth, 0);
});

test('app zoom keeps the editor mounted, input immediate and the smooth caret aligned', async ({ page }) => {
  await openApp(page);
  await page.locator('.folder-items .nav-item').first().click();
  await page.getByRole('button', { name: 'Ghi chú mới (Ctrl+N)', exact: true }).click();
  await titleInput(page).fill('Thu phóng khi đang viết');
  const text = 'Một câu tiếng Việt vẫn giữ nguyên';
  await documentInput(page).fill(text);
  await page.keyboard.press('End');
  const originalEditor = await documentInput(page).elementHandle();
  await expectCaretAligned(page);

  for (const zoom of [1.1, 1.25, 1.5]) {
    await page.keyboard.press('Control+=');
    await expect.poll(async () => (await preferences(page)).zoom).toBe(zoom);
    await expect(documentInput(page)).toBeFocused();
    await expect(documentInput(page)).toHaveText(text);
    expect(await originalEditor!.evaluate(element => element.isConnected)).toBe(true);
    await expectCaretAligned(page);
  }
  await page.keyboard.insertText(' và vẫn viết tiếp');
  await expect(documentInput(page)).toHaveText(`${text} và vẫn viết tiếp`);
  await expectCaretAligned(page);

  // Synthetic keys verify only the shortcut guard; they do not emulate Fcitx.
  for (const init of [{ isComposing: true }, { keyCode: 229 }, { altKey: true }]) {
    const prevented = await documentInput(page).evaluate((element, extra) => {
      const event = new KeyboardEvent('keydown', { key: '=', code: 'Equal', ctrlKey: true, bubbles: true, cancelable: true, ...extra });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    }, init);
    expect(prevented).toBe(false);
    expect((await preferences(page)).zoom).toBe(1.5);
  }

  await page.keyboard.press('Control+-');
  await expect.poll(async () => (await preferences(page)).zoom).toBe(1.25);
  await page.keyboard.press('Control+0');
  await expect.poll(async () => (await preferences(page)).zoom).toBe(1);
  await page.keyboard.press('Control+-');
  await expect.poll(async () => (await preferences(page)).zoom).toBe(0.9);
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.reload();
  await expect.poll(async () => (await preferences(page)).zoom).toBe(0.9);
  await expect(page.getByRole('button', { name: /^Thu phóng khi đang viết(?:\s|$)/ })).toBeVisible();
});

test('150% zoom keeps controls, editor menus and settings inside a 720 by 480 window', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 480 });
  await openApp(page, 1.5);
  await expect.poll(async () => (await preferences(page)).zoom).toBe(1.5);
  await expectFits(page, page.locator('.window-frame'));
  await expectFits(page, page.locator('.editor-panel'));
  await expect(page.getByRole('group', { name: 'Điều khiển cửa sổ' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Chọn thư mục', exact: true }).click();
  const folders = page.getByRole('menu', { name: 'Chọn thư mục', exact: true });
  await expectFits(page, folders);
  await folders.getByRole('menuitem', { name: 'Cá nhân', exact: true }).click();
  await expect(page.locator('.note-card')).toHaveCount(2);
  await expect(page.locator('.card-folder')).toHaveText(['', '']);
  await expect(page.locator('.note-card').first()).toHaveAccessibleDescription('Cá nhân');
  await page.locator('.note-card').first().click();
  for (const [button, label] of [['Kiểu văn bản', 'Kiểu văn bản'], ['Bảng', 'Thao tác bảng']]) {
    await page.getByRole('button', { name: button, exact: true }).click();
    const menu = page.getByRole('menu', { name: label, exact: true });
    await expectFits(page, menu);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
  await page.keyboard.press('Control+,');
  const dialog = page.getByRole('dialog', { name: 'Cài đặt', exact: true });
  await expectFits(page, dialog);
  await page.keyboard.press('Control+0');
  await expect.poll(async () => (await preferences(page)).zoom).toBe(1);
  await expectFits(page, dialog);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Chọn thư mục', exact: true })).toBeVisible();
  await page.setViewportSize({ width: 1260, height: 820 });
  await expect(page.getByRole('complementary', { name: 'Thư mục' })).toBeVisible();
});

test('theme selection is accessible and persists after reload', async ({ page }) => {
  await openApp(page);
  await page.keyboard.press('Control+,');

  const lightTheme = page.getByRole('button', { name: 'Giao diện sáng', exact: true });
  const darkTheme = page.getByRole('button', { name: 'Giao diện tối', exact: true });
  const appShell = page.locator('.app-shell');

  await expect(lightTheme).toHaveAttribute('aria-pressed', 'true');
  await expect(appShell).toHaveCSS('background-color', 'rgb(245, 245, 250)');

  await darkTheme.click();
  await expect(lightTheme).toHaveAttribute('aria-pressed', 'false');
  await expect(darkTheme).toHaveAttribute('aria-pressed', 'true');
  await expect(appShell).toHaveCSS('background-color', 'rgb(27, 28, 36)');

  await page.reload();
  await expect(titleInput(page)).toBeVisible();
  await expect(appShell).toHaveCSS('background-color', 'rgb(27, 28, 36)');
});

test('Pleiades keeps narrow gaps, status space and editor control geometry at 100%', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-pleiades-palette', 'pleiades');
  await expect(root).toHaveAttribute('data-pleiades-density', 'comfortable');
  await expect(root).toHaveAttribute('data-pleiades-motion', 'off');
  await expect(page.locator('.document-topbar')).toHaveCSS('height', '36px');
  await expect(documentInput(page)).toHaveCSS('font-size', '16px');
  await expect(page.locator('.app-shell > .settings-button')).toHaveCount(0);
  const pin = page.locator('.note-actions .p-icon-button').first();
  await expect(pin).toHaveCSS('height', '32px');
  await expect(pin).toHaveCSS('border-radius', '6px');
  const panels = page.locator('.folder-surface, .notes-surface, .editor-panel > .rich-editor, .tags-surface');
  await expect(panels).toHaveCount(4);
  const geometry = await panels.evaluateAll(elements => {
    const shell = elements[0].closest('.app-shell')!.getBoundingClientRect();
    const [folders, notes, editor, tags] = elements.map(element => element.getBoundingClientRect());
    return {
      gaps: [notes.left - folders.right, editor.left - notes.right, tags.left - editor.right],
      insets: [folders.left - shell.left, shell.right - tags.right, shell.bottom - editor.bottom],
      radii: elements.map(element => getComputedStyle(element).borderTopLeftRadius),
    };
  });
  expect(geometry).toEqual({ gaps: [0, 4, 4], insets: [8, 8, 32], radii: ['8px', '0px', '8px', '8px'] });
});

test('compact list heading and keyboard folder creation remain usable at minimum window size', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 480 });
  await openApp(page);
  const heading = page.locator('.list-heading h1');
  await expect(heading).toHaveText('Tất cả ghi chú');
  expect(await heading.evaluate(element => element.scrollWidth <= element.clientWidth)).toBe(true);
  await page.getByRole('button', { name: 'Chọn thư mục', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Thêm thư mục', exact: true }).click();
  const folder = page.getByRole('textbox', { name: 'Tên thư mục' });
  await folder.fill('Sổ tay tháng tư');
  await folder.press('Enter');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(heading).toHaveText('Sổ tay tháng tư');
  await page.setViewportSize({width: 1260, height: 820});
  await expect(page.locator('.folder-row [aria-current="page"]')).toContainText('Sổ tay tháng tư');
});

test('Pleiades follows the window grid and keeps one editor at the compact thresholds', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openApp(page);
  const editor = await documentInput(page).elementHandle();
  const columns = () => page.locator('.app-shell > [data-side]:not([inert])').evaluateAll(panes =>
    panes.map(pane => (pane as HTMLElement).offsetWidth));
  for (const [width, expected] of [[1360, [200, 320, 642, 196]], [1260, [184, 296, 594, 184]],
    [960, [184, 252, 346, 176]], [959, [60, 252, 645]], [720, [60, 252, 406]], [719, [717]]] as const) {
    await page.setViewportSize({ width, height: 680 });
    await expect.poll(columns).toEqual(expected);
    expect(await page.locator('.editor-toolbar').evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await editor!.evaluate(el => el.isConnected)).toBe(true);
  }
  await page.getByLabel('Hiện danh sách ghi chú').click();
  await expect(page.locator('.note-card').first()).toBeVisible();
  await page.locator('.note-card').first().click();
  await expect(documentInput(page)).toBeVisible();
  expect(await editor!.evaluate(el => el.isConnected)).toBe(true);
  await page.keyboard.press('Control+p');
  await expect(page.getByRole('combobox',{name:'Tìm theo tiêu đề'})).toBeFocused();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1360, height: 820 });
  await expect.poll(columns).toEqual([200, 320, 642, 196]);
  const divider = page.locator('.folder-panel [role=separator][aria-orientation=vertical]');
  await divider.press('Shift+ArrowRight');
  await expect.poll(columns).toEqual([216, 320, 626, 196]);
  await divider.dblclick();
  await expect.poll(columns).toEqual([200, 320, 642, 196]);
  await expect.poll(async () => (await preferences(page)).columnWidths).toEqual({});
});

test('preserves stored columns and color even when they equal the previous defaults', async ({ page }) => {
  await page.addInitScript(key => localStorage.setItem(key, JSON.stringify({
    accent: 'ocean', folders: true, theme: 'light', columnWidths: { folderWidth: 220, notesWidth: 300 },
  })), PREFERENCES_KEY);
  await page.goto('/');
  await expect(titleInput(page)).toBeVisible();
  await expect(page.locator('.folder-panel')).toHaveCSS('width', '220px');
  await expect(page.locator('.notes-panel')).toHaveCSS('width', '300px');
  await expect.poll(() => page.locator('html').evaluate(el =>
    getComputedStyle(el).getPropertyValue('--p-accent').trim())).toBe('#1d5e91');
  await page.keyboard.press('Control+,');
  await page.getByRole('button',{name:/^(Dark theme|Giao diện tối)$/}).click();
  await expect.poll(async () => (await preferences(page)).theme).toBe('dark');
  await expect.poll(() => page.locator('html').evaluate(el =>
    getComputedStyle(el).getPropertyValue('--p-accent').trim())).toBe('#79b9f1');
});
