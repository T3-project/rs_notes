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
  await page.getByLabel('Tên mẫu').fill('Mẫu họp');
  await page.locator('.editor-title').fill('Họp {{date}}');
  await page.locator('.moc-document').fill('Đầu {{cursor}} cuối');
  await page.locator('.template-meta').getByRole('button', { name: 'Lưu' }).click();
  await expect(page.locator('.template-meta')).toHaveCount(0);
  await page.reload();
  await folder.click({ button: 'right' });
  await item('Tạo ghi chú từ mẫu').click();
  await item('Mẫu họp').click();
  await expect(page.locator('.editor-title')).toHaveText(/^Họp \d{4}-\d+-\d+$/);
  await expect(page.locator('.moc-document')).toBeFocused();
  await page.keyboard.type('ABC');
  await expect(page.locator('.moc-document')).toHaveText('Đầu ABC cuối');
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
