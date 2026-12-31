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

test('settings sidebar, zoom-independent typography and tag width persist', async ({ page }) => {
  await page.keyboard.press('Control+,');
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Phông chữ', exact: true }).click();
  await dialog.getByLabel('Phông ghi chú').selectOption('serif');
  await dialog.getByRole('slider').nth(1).press('ArrowRight');
  await page.keyboard.press('Escape');
  await expect(page.locator('.moc-document')).toHaveCSS('font-size', '17px');
  const separator = page.getByRole('separator', { name: 'Độ rộng cột thẻ' });
  const width = Number(await separator.getAttribute('aria-valuenow'));
  await separator.press('ArrowLeft');
  await expect(separator).toHaveAttribute('aria-valuenow', String(width + 4));
  await page.reload();
  await expect(separator).toHaveAttribute('aria-valuenow', String(width + 4));
  await expect(page.locator('.moc-document')).toHaveCSS('font-family', 'serif');
  await separator.dblclick();
  await expect(separator).toHaveAttribute('aria-valuenow', String(width));
});

test('global templates store rich content and expand date and cursor only on creation',async({page})=>{
  await page.getByLabel('Mẫu ghi chú',{exact:true}).click();
  await page.getByLabel('Tạo mẫu',{exact:true}).click();
  const title=page.locator('.editor-title');
  await expect(title).toBeFocused();
  await title.fill('Họp {{date}}+1d');
  await expect(page.locator('.template-preview')).toHaveText(/^Họp \d\d\/\d\d\/\d{4}$/);
  await page.locator('.moc-document').fill('Đầu {{cursor}} cuối');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await page.reload();
  await expect(page.locator('.note-card')).toHaveCount(4);
  await page.locator('[data-folder-target=personal]').click();
  await page.locator('.new-split button:last-child').first().click();
  await page.getByRole('menuitem',{name:'Họp',exact:true}).click();
  await expect(title).toHaveText(/^Họp \d\d\/\d\d\/\d{4}$/);
  await expect(page.locator('.editor-location')).toHaveText('Cá nhân');
  await expect(page.locator('.moc-document')).toBeFocused();
  await page.keyboard.type('ABC');
  await expect(page.locator('.moc-document')).toHaveText('Đầu ABC cuối');
});

test('blank templates stay transient and switching flushes edits',async({page})=>{
  const tab=page.getByLabel('Mẫu ghi chú',{exact:true});
  await tab.click();
  const create=page.getByLabel('Tạo mẫu',{exact:true});
  await create.click();
  await page.getByLabel('Đóng mẫu').click();
  await expect(page.locator('.template-item')).toHaveCount(0);
  await create.click();
  await page.locator('.editor-title').fill('Mẫu họp');
  await page.locator('.moc-document').fill('Phiên bản đầu');
  await page.locator('[data-folder-target=personal]').click();
  await expect(page.locator('.template-badge')).toHaveCount(0);
  await tab.click();
  await page.locator('.template-item').click();
  await expect(page.locator('.moc-document')).toHaveText('Phiên bản đầu');
  await page.locator('.editor-title').fill('Đã sửa');
  await page.locator('.moc-document').fill('Phiên bản mới');
  await page.getByText('Dùng mẫu',{exact:true}).click();
  await page.getByRole('menuitem',{name:'QuickNotes'}).click();
  await expect(page.locator('.template-badge')).toHaveCount(0);
  await expect(page.locator('.editor-title')).toHaveText('Đã sửa');
  await expect(page.locator('.moc-document')).toHaveText('Phiên bản mới');
});

test('moving a note to templates removes the original from search and can be undone',async({page})=>{
  await page.keyboard.press('Control+n');
  await page.locator('.editor-title').fill('Bản gốc ghi chú');
  await page.locator('.moc-document').fill('Nội dung gốc');
  await page.getByRole('button',{name:'Thao tác ghi chú',exact:true}).click();
  await page.getByRole('menuitem',{name:'Chuyển thành mẫu'}).click();
  await expect(page.locator('.note-card').filter({hasText:'Bản gốc ghi chú'})).toHaveCount(0);
  await page.locator('.search-field input').fill('Bản gốc ghi chú');
  await expect(page.locator('#matches')).toHaveAttribute('data-ready','true');
  await expect(page.locator('#matches')).toHaveAttribute('data-count','0');
  await page.keyboard.press('Escape');
  await page.locator('.toast-action').click();
  await expect(page.locator('.editor-title')).toHaveText('Bản gốc ghi chú');
  await expect(page.locator('.moc-document')).toHaveText('Nội dung gốc');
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
  await page.getByLabel('Mẫu ghi chú',{exact:true}).click();
  await page.locator('.template-item').filter({hasText:'Biên bản cũ'}).click();
  await expect(page.locator('.editor-title')).toHaveText('Họp {{date}}');
  await page.locator('.moc-document').fill('Cập nhật');
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
  await expect(page.locator('.template-item')).toContainText('Biên bản cũ');
  await page.locator('.template-badge').click();
  await menu('Xóa mẫu').click();
  const confirm = page.getByRole('dialog');
  await expect(confirm).toContainText('Biên bản cũ');
  await confirm.getByRole('button', { name: 'Xóa mẫu', exact: true }).click();
  await expect(page.locator('.template-badge')).toHaveCount(0);
  await expect(page.locator('.template-item')).toHaveCount(0);
  await page.locator('.folder-panel .nav-item').first().click();
  await expect(page.locator('.note-card')).toHaveCount(count);
  await expect(menu('Biên bản cũ')).toHaveCount(0);
});

test('diagrams keep their toolbar immediately above the canvas, support selecting, labeling, moving and persist', async ({
  page,
}) => {
  await page.keyboard.press('Control+n');
  await page.locator('.editor-title').fill('Sơ đồ thử');
  await page.locator('.moc-document').click();
  await page.getByRole('button', { name: 'Chèn nhanh' }).click();
  await page.getByRole('menuitem', { name: 'Sơ đồ' }).click();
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
