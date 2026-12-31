import { test, expect } from './vietnamese';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.editor-title')).toBeVisible();
});

test('File opens an unselected workspace, while Ctrl+N still writes here', async ({ page }) => {
  const title = await page.locator('.editor-title').innerText();
  await page.getByRole('menuitem', { name: 'Tệp', exact: true }).click();
  const other = page.waitForEvent('popup');
  await page.getByRole('menuitem', { name: 'Cửa sổ mới', exact: true }).click();
  const win = await other;
  await expect(win.locator('.note-card').first()).toBeVisible();
  await expect(win.locator('.editor-title')).toHaveCount(0);
  await expect(page.locator('.editor-title')).toHaveText(title);
  await win.close();
  await page.keyboard.press('Control+n');
  await expect(page.locator('.editor-title')).toHaveText('');
});

test('settings sidebar, zoom-independent typography and split ratio persist', async ({ page }) => {
  await page.keyboard.press('Control+,');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Phông chữ', exact: true }).click();
  await dialog.getByLabel('Phông ghi chú').selectOption('serif');
  await dialog.getByRole('slider').nth(1).press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.locator('.moc-document')).toHaveCSS('font-size', '17px');
  const separator = page.getByRole('separator', { name: 'Thư mục và thẻ' });
  await separator.press('ArrowDown');
  await expect(separator).toHaveAttribute('aria-valuenow', '55');
  await page.reload();
  await expect(separator).toHaveAttribute('aria-valuenow', '55');
  await expect(page.locator('.moc-document')).toHaveCSS('font-family', 'serif');
  await separator.dblclick();
  await expect(separator).toHaveAttribute('aria-valuenow', '50');
});

test('folder templates store rich content and expand date and cursor only on creation', async ({ page }) => {
  const folder = page.locator('[data-folder-target="quicknotes"]');
  const item = (name: string) => page.getByRole('menuitem', { name, exact: true });
  await folder.click({ button: 'right' });
  await item('Mẫu').click();
  await item('Thêm mẫu…').click();
  const cards = page.locator('.note-card');
  const count = await cards.count();
  const total = await page.locator('.list-heading p').first().innerText();
  await expect(page.locator('.template-badge')).toBeVisible();
  await expect(page.getByLabel('Tên mẫu')).toHaveCount(0);
  await expect(page.locator('.editor-title')).toBeFocused();
  await expect(page.locator('.folder-panel')).toBeVisible();
  await expect(page.locator('.note-card.selected')).toHaveCount(0);
  await page.locator('.editor-title').fill('Họp {{date}}');
  await page.locator('.moc-document').fill('Đầu {{cursor}} cuối');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await expect(cards).toHaveCount(count);
  await expect(cards.filter({ hasText: 'Họp {{date}}' })).toHaveCount(0);
  await expect(page.locator('.list-heading p').first()).toHaveText(total);
  await cards.first().click();
  await expect(page.locator('.template-badge')).toHaveCount(0);
  await page.reload();
  await folder.click({ button: 'right' });
  await item('Tạo ghi chú từ mẫu').click();
  await item('Họp').click();
  await expect(page.locator('.editor-title')).toHaveText(/^Họp \d{4}-\d+-\d+$/);
  await expect(page.locator('.moc-document')).toBeFocused();
  await page.keyboard.type('ABC');
  await expect(page.locator('.moc-document')).toHaveText('Đầu ABC cuối');
});

test('a blank template is transient and immediately switching notes saves a typed template', async ({ page }) => {
  const menu = (name: string) => page.getByRole('menuitem', { name, exact: true });
  const arrow = page.locator('.new-split button:last-child').first();
  const title = page.locator('.editor-title');
  const cards = page.locator('.note-card');
  const count = await cards.count();
  await arrow.click();
  await menu('Thêm mẫu…').click();
  await expect(title).toBeFocused();
  await page.getByRole('button', { name: 'Đóng mẫu' }).click();
  await expect(page.locator('.template-badge')).toHaveCount(0);
  await arrow.click();
  await expect(menu('Mẫu chưa đặt tên')).toHaveCount(0);
  await menu('Thêm mẫu…').click();
  await expect(title).toBeFocused();
  await page.keyboard.insertText('Nội dung riêng của mẫu');
  await page.locator('.moc-document').fill('Phiên bản đầu');
  await cards.first().click();
  await expect(page.locator('.template-badge')).toHaveCount(0);
  await expect(cards).toHaveCount(count);
  await arrow.click();
  await menu('Mẫu').click();
  await page.locator('.action-menu').getByRole('menuitem', { name: 'Sửa', exact: true }).click();
  await menu('Nội dung riêng của mẫu').click();
  await expect(page.locator('.moc-document')).toHaveText('Phiên bản đầu');
  await title.fill('Đã sửa');
  await page.locator('.moc-document').fill('Phiên bản mới');
  await page.locator('.template-badge').click();
  await menu('Tạo ghi chú từ mẫu này').click();
  await expect(page.locator('.template-badge')).toHaveCount(0);
  await expect(title).toHaveText('Đã sửa');
  await expect(page.locator('.moc-document')).toHaveText('Phiên bản mới');
  await expect(cards.filter({ hasText: 'Đã sửa' })).toHaveCount(1);
});

test('saving a note as a template preserves its original content and keeps the copy out of search', async ({ page }) => {
  const menu = (name: string) => page.getByRole('menuitem', { name, exact: true });
  await page.keyboard.press('Control+n');
  const title = page.locator('.editor-title');
  const body = page.locator('.moc-document');
  await title.fill('Bản gốc ghi chú');
  await body.fill('Nội dung gốc');
  await page.getByRole('button', { name: 'Thao tác ghi chú', exact: true }).click();
  await menu('Lưu bản sao làm mẫu').click();
  await expect(page.locator('.template-badge')).toBeVisible();
  await expect(title).toHaveText('Bản gốc ghi chú');
  await expect(body).toHaveText('Nội dung gốc');
  await title.fill('Chỉ có trong mẫu');
  await body.fill('Bản sao đã sửa');
  await page.keyboard.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.locator('.note-card').filter({ hasText: 'Bản gốc ghi chú' }).click();
  await expect(body).toHaveText('Nội dung gốc');
  await page.locator('.search-field input').fill('Chỉ có trong mẫu');
  await expect(page.locator('#matches')).toHaveAttribute('data-ready', 'true');
  await expect(page.locator('#matches')).toHaveAttribute('data-count', '0');
  await expect(page.locator('.note-card').filter({ hasText: 'Bản gốc ghi chú' })).toHaveCount(1);
});

test('legacy template names survive edits and deleting a template leaves all notes intact', async ({ page }) => {
  await page.evaluate(() => {
    const saved = JSON.parse(localStorage.getItem('notes.demo.v3')!);
    saved.templates = [{
      id: crypto.randomUUID(), revision: 1, name: 'Biên bản cũ', title: 'Họp {{date}}',
      folderId: 'quicknotes', content: { type: 'doc', content: [{ type: 'paragraph' }] },
    }];
    localStorage.setItem('notes.demo.v3', JSON.stringify(saved));
  });
  await page.reload();
  await expect(page.locator('.editor-title')).toBeVisible();
  const count = await page.locator('.note-card').count();
  const menu = (name: string) => page.locator('.action-menu').getByRole('menuitem', { name, exact: true });
  const arrow = page.locator('.new-split button:last-child').first();
  await arrow.click();
  await menu('Mẫu').click();
  await menu('Sửa').click();
  await menu('Biên bản cũ').click();
  await expect(page.locator('.editor-title')).toHaveText('Họp {{date}}');
  await page.locator('.moc-document').fill('Cập nhật');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await arrow.click();
  await expect(menu('Biên bản cũ')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('.template-badge').click();
  page.once('dialog', dialog => dialog.accept());
  await menu('Xóa mẫu').click();
  await expect(page.locator('.template-badge')).toHaveCount(0);
  await expect(page.locator('.note-card')).toHaveCount(count);
  await arrow.click();
  await expect(menu('Thêm mẫu…')).toBeVisible();
  await expect(menu('Biên bản cũ')).toHaveCount(0);
});

test('diagrams keep their toolbar immediately above the canvas, support selecting, labeling, moving and persist', async ({
  page,
}) => {
  await page.keyboard.press('Control+n');
  await page.locator('.editor-title').fill('Sơ đồ thử');
  await page.locator('.moc-document').click();
  await page.getByRole('button', { name: 'Chèn sơ đồ' }).click();
  const stage = page.locator('.diagram-stage');
  await expect(stage).toBeVisible();
  const toolbar = page.locator('.diagram-tools');
  await expect(toolbar).toBeVisible();
  await expect(page.getByRole('toolbar', { name: 'Định dạng ghi chú' })).toBeVisible();
  await expect(page.locator('.diagram-block .diagram-tools + .diagram-stage')).toBeVisible();
  await expect
    .poll(async () =>
      Math.abs(
        await stage.evaluate(
          (el) => el.getBoundingClientRect().top - el.previousElementSibling!.getBoundingClientRect().bottom
        )
      )
    )
    .toBeLessThan(2);
  await toolbar.getByRole('button', { name: 'Hình', exact: true }).click();
  await toolbar.getByRole('button', { name: 'Chữ nhật', exact: true }).click();
  await stage.click({ position: { x: 120, y: 110 } });
  const shape = stage.locator('.diagram-svg [data-index="0"]');
  await expect(shape).toBeVisible();
  await shape.dblclick();
  await page.locator('.diagram-label textarea').fill('Yêu cầu');
  await page.locator('.diagram-label button[type=submit]').click();
  await expect(shape).toContainText('Yêu cầu');
  await page.keyboard.press('Control+d');
  await expect(stage.locator('.diagram-svg [data-index]')).toHaveCount(2);
  await page.keyboard.press('Delete');
  await expect(stage.locator('.diagram-svg [data-index]')).toHaveCount(1);
  await toolbar.getByRole('button', { name: 'Xong' }).click();
  await expect(page.getByRole('toolbar', { name: 'Định dạng ghi chú' })).toBeVisible();
  await page.keyboard.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.reload();
  await page.locator('.note-card').filter({ hasText: 'Sơ đồ thử' }).first().click();
  await expect(shape).toContainText('Yêu cầu');
});

test('settings detach and return to the same section', async ({ page }) => {
  await page.keyboard.press('Control+,');
  const nav = page.getByRole('navigation', { name: 'Danh mục cài đặt' });
  await nav.getByRole('button', { name: 'Phông chữ' }).click();
  const popup = page.waitForEvent('popup');
  await page.getByRole('button', { name: 'Tách cửa sổ cài đặt' }).click();
  const settings = await popup;
  await expect(nav).toHaveCount(0);
  await expect(settings.locator('.preferences button[aria-current=page]')).toHaveText('Phông chữ');
  const closed = settings.waitForEvent('close');
  // Docking calls window.close() synchronously, sometimes before Chromium acknowledges the click.
  try {
    await settings.getByRole('button', { name: 'Gắn lại cài đặt' }).click();
  } catch (error) {
    if (
      !settings.isClosed() ||
      !(error instanceof Error) ||
      !error.message.includes('Target page, context or browser has been closed')
    )
      throw error;
  }
  await closed;
  await expect(nav.getByRole('button', { name: 'Phông chữ' })).toHaveAttribute('aria-current', 'page');
});
