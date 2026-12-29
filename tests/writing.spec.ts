import { test, expect, type Page } from './fixture';

const title = (page: Page) => page.getByLabel('Note title');
const body = (page: Page) => page.getByLabel('Note content');
const action = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true }).click();
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const save = async (page: Page) => {
  await page.keyboard.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('Saved');
};
test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(title(page)).toBeVisible();
});

test('New note and Ctrl+N reuse the active blank note only', async ({ page }) => {
  const create = button(page, 'New note (Ctrl+N)');
  const cards = page.locator('.note-card');
  await page.locator('.folder-items .nav-item').first().click();
  await create.dblclick();
  await expect(cards).toHaveCount(2);
  const original = await body(page).elementHandle();
  await body(page).click();
  await page.keyboard.press('Control+n');
  await expect(title(page)).toBeFocused();
  expect(await original!.evaluate(el => el.isConnected)).toBe(true);
  await expect(cards).toHaveCount(2);
  await title(page).fill('Title only');
  await create.click();
  await expect(cards).toHaveCount(3);
  await body(page).fill('Body only');
  await page.keyboard.press('Control+n');
  await expect(cards).toHaveCount(4);
  await create.click();
  await expect(cards).toHaveCount(4);
  await expect(title(page)).toBeFocused();
});

test('click a tag below the title to replace just that tag and keep the note open', async ({ page }) => {
  const chips = page.locator('.note-tags button:not([aria-label])');
  const original = await title(page).innerText();
  for (const name of ['Todo', 'Project', 'Done']) {
    await page.locator('.note-tags').getByLabel('Assign tags').click();
    await action(page, 'New tag…');
    await page.getByLabel('Tag name').fill(name);
    await button(page, 'Save').click();
  }
  await chips.last().click({ button: 'right' });
  await action(page, 'Remove from note');
  await chips.first().click();
  await expect(page.getByRole('menuitem')).toHaveText(['Done', 'New tag…']);
  await page.keyboard.press('Escape');
  await expect(chips).toHaveText(['Todo', 'Project']);
  await chips.first().click();
  await action(page, 'Done');
  await expect(chips).toHaveText(['Done', 'Project']);
  await expect(title(page)).toHaveText(original);
  await expect(page.locator('.note-card')).toHaveCount(4);
  await save(page);
  await page.reload();
  await expect(chips).toHaveText(['Done', 'Project']);
  await chips.first().click({ button: 'right' });
  await action(page, 'Show tagged notes');
  await expect(page.locator('.note-card')).toHaveCount(1);
});

test('title preedit and Enter, search preview, IME cancellation and explicit selection', async ({ page }) => {
  await page.locator('.folder-items .nav-item').first().click();
  await page.keyboard.press('Control+n');
  await expect(title(page)).toBeFocused();
  const cdp = await page.context().newCDPSession(page);
  for (const text of ['T', 'Ti', 'Tiê', 'Tiế', 'Tiếng']) {
    await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
    await expect(title(page)).toHaveText(text);
    await expect(page.locator('.title-caret')).toBeVisible();
  }
  await cdp.send('Input.insertText', { text: 'Tiếng Việt' });
  await title(page).press('Enter');
  await expect(body(page)).toBeFocused();
  await page.keyboard.insertText('Đang viết');
  await page.locator('.folder-panel').getByText('All notes', {exact:true}).click();
  const input = page.getByLabel('Search notes');
  const available = await page.locator('.document-topbar').evaluate(bar => {
    const style = getComputedStyle(bar);
    return bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
  });
  expect((await page.locator('.search-field').boundingBox())!.width).toBeCloseTo(available * 0.31, 0);
  const old = await body(page).elementHandle();
  await input.fill('desk');
  await expect(page.locator('.matches mark').first()).toHaveText(/desk/i);
  await input.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(page.locator('.note-card')).toHaveCount(5);
  await input.press('Escape');
  await expect(page.locator('.matches')).toBeHidden();
  expect(await old!.evaluate((n) => n.isConnected)).toBe(true);
  await input.fill('desk');
  await input.press('Enter');
  await expect(title(page)).toHaveText('New desk setup');
  await page.locator('.note-card').filter({ hasText: 'Tiếng Việt' }).click();
  await expect(body(page)).toHaveText('Đang viết');
});

test('tag assignment, batch selection, edit, filters and deletion retain notes', async ({ page }) => {
  await expect(page.locator('.folder-panel')).toBeVisible();
  await button(page, 'Add tag').click();
  await page.getByLabel('Tag name').fill('Tới hạn');
  await button(page, 'Red').click();
  await button(page, 'Save').click();
  const cards = page.locator('.note-card');
  await cards.nth(1).click({ modifiers: ['Control'] });
  await cards.nth(1).click({ button: 'right' });
  await action(page, 'Assign tags');
  await action(page, 'Tới hạn');
  await page.locator('.tag-list').getByText('Tới hạn').click();
  await expect(cards).toHaveCount(2);
  await page.locator('.note-tags').getByLabel('Assign tags').click();
  await action(page, 'New tag…');
  await page.getByLabel('Tag name').fill('Dự án');
  await button(page, 'Save').click();
  await expect(page.locator('.note-tags')).toContainText('Dự án');
  await save(page);
  await page.reload();
  await page.locator('.tag-list').getByText('Tới hạn').click({ button: 'right' });
  await action(page, 'Rename or recolor');
  await page.getByLabel('Tag name').fill('Xong');
  await button(page, 'Green').click();
  await button(page, 'Save').click();
  await page.locator('.tag-list').getByText('Uncategorized').click();
  await expect(cards).toHaveCount(2);
  await page.locator('.tag-list').getByText('Xong').click({ button: 'right' });
  await action(page, 'Delete tag');
  await button(page, 'Delete tag').click();
  await expect(cards).toHaveCount(3);
  await page.getByText('All notes', { exact: true }).first().click();
  await expect(cards).toHaveCount(4);
});

test('colors persist and [[ creates a linked note with backlink across rename', async ({ page }) => {
  await page.locator('.folder-items .nav-item').first().click();
  await page.keyboard.press('Control+n');
  await title(page).fill('Source');
  await body(page).fill('Màu');
  await body(page).press('Control+a');
  await button(page, 'Text color').click();
  await action(page, 'Blue');
  await expect(body(page).locator('[data-ink="5"]')).toHaveText('Màu');
  await body(page).press('Control+a');
  await button(page, 'Highlight').click();
  await action(page, 'Yellow');
  await expect(body(page).locator('[data-highlight="2"]')).toHaveText('Màu');
  await body(page).press('End');
  await page.keyboard.insertText(' [[Bản nháp');
  await expect(page.locator('.suggestions')).toContainText('Bản nháp');
  await page.keyboard.press('Enter');
  const link = body(page).locator('[data-note-id]');
  await expect(link).toHaveText('Bản nháp');
  await link.click();
  await expect(title(page)).toHaveText('Bản nháp');
  await title(page).fill('Sau đổi tên');
  await page.locator('.backlinks summary').click();
  await page.locator('.backlinks button').click();
  await expect(title(page)).toHaveText('Source');
  await save(page);
  await page.reload();
  await page.locator('.note-card').filter({ hasText: 'Source' }).click();
  await expect(body(page).locator('[data-highlight]')).toHaveText('Màu');
  await link.click();
  await expect(title(page)).toHaveText('Sau đổi tên');
});

test('file, clipboard, drop, resize, caption, preview, export, restore and remove images', async ({ page }) => {
  await page.locator('.folder-items .nav-item').first().click();
  await page.keyboard.press('Control+n');
  await title(page).fill('Ảnh');
  await body(page).click();
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Editing menu').click();
  await action(page, 'Insert');
  await action(page, 'Image…');
  await (await chooser).setFiles({ name: 'a.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  const img = body(page).locator('.note-image img').first();
  await expect(img).toBeVisible();
  await img.click({ button: 'right' });
  await action(page, 'Resize');
  await action(page, '50%');
  await expect(body(page).locator('.note-image')).toHaveAttribute('style', /50%/);
  await img.click({ button: 'right' });
  await action(page, 'Caption…');
  await page.getByLabel('Caption').fill('Ảnh thử');
  await button(page, 'Save').click();
  await expect(body(page)).toContainText('Ảnh thử');
  await img.click();
  await button(page, 'Close preview').click();
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await img.click({ button: 'right' });
  await action(page, 'Copy image');
  await expect
    .poll(() => page.evaluate(async () => (await navigator.clipboard.read())[0]?.types))
    .toContain('image/png');
  const savedImage = page.waitForEvent('download');
  await img.click({ button: 'right' });
  await action(page, 'Save image…');
  expect((await savedImage).suggestedFilename()).toBe('image.png');
  for (const kind of ['paste', 'drop']) {
    await body(page).press('Control+End');
    await body(page).evaluate(
      (el, { kind, png }) => {
        const data = new DataTransfer();
        data.items.add(
          new File([Uint8Array.from(atob(png), (c) => c.charCodeAt(0))], 'a.png', { type: 'image/png' })
        );
        el.dispatchEvent(
          kind === 'paste'
            ? new ClipboardEvent('paste', { clipboardData: data, cancelable: true, bubbles: true })
            : new DragEvent('drop', { dataTransfer: data, cancelable: true, bubbles: true })
        );
      },
      { kind, png }
    );
    await expect(body(page).locator('.note-image')).toHaveCount(kind === 'paste' ? 2 : 3);
  }
  await save(page);
  await page.reload();
  await page.locator('.note-card').filter({ hasText: 'Ảnh' }).first().click();
  await expect(body(page).locator('.note-image')).toHaveCount(3);
  await expect(img).toBeVisible();
  const download = page.waitForEvent('download');
  await page.keyboard.press('Control+Shift+e');
  await page.getByRole('button', { name: /json/i }).click();
  const stream = await (await download).createReadStream();
  const chunks: Buffer[] = [];
  for await (const part of stream) chunks.push(Buffer.from(part));
  const buffer = Buffer.concat(chunks);
  expect(Object.keys(JSON.parse(buffer.toString()).images)).toHaveLength(1);
  await img.click({ button: 'right' });
  await action(page, 'Remove');
  await expect(body(page).locator('.note-image')).toHaveCount(2);
  await page
    .locator('input[accept^=".json"]')
    .setInputFiles({ name: 'notes.json', mimeType: 'application/json', buffer });
  await expect(page.locator('.note-card').filter({ hasText: 'Ảnh' })).toHaveCount(2);
});

test('explicit menu actions navigate submenus and preserve copied note IDs after moving', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-write', 'clipboard-read']);
  const desk = page.getByRole('button', { name: /^New desk setup / });
  await desk.click({ button: 'right' });
  await action(page, 'Copy note link');
  await body(page).click();
  await body(page).press('Control+End');
  await page.keyboard.press('Control+v');
  const link = body(page).locator('[data-note-id]');
  await expect(link).toHaveText('New desk setup');
  await desk.click({ button: 'right' });
  await action(page, 'Move to folder…');
  await action(page, 'Notes');
  await expect(title(page)).toHaveText('New desk setup');
  await desk.press('F2');
  await expect(title(page)).toBeFocused();
  await page.keyboard.insertText('Renamed');
  await expect(title(page)).toHaveText('Renamed');
  await page.locator('.backlinks summary').click();
  await page.locator('.backlinks button').click();
  await link.click({ button: 'right' });
  await action(page, 'Open note');
  await expect(title(page)).toHaveText('Renamed');
  await page.locator('.note-card[aria-current=true]').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Export note…' }).press('ArrowRight');
  await expect(page.getByRole('menuitem', { name: 'Markdown (.md)' })).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('menuitem', { name: 'Export note…' })).toBeVisible();
});

test('insert, edit and remove internal and web links, table context menu', async ({ page }) => {
  await page.locator('.folder-items .nav-item').first().click();
  await page.keyboard.press('Control+n');
  await body(page).click();
  await button(page, 'Editing menu').click();
  await action(page, 'Insert');
  await action(page, 'Note link');
  await page.locator('.suggestions input').fill('desk');
  await page.keyboard.press('Enter');
  const link = body(page).locator('[data-note-id]');
  await expect(link).toHaveText('New desk setup');
  await link.click({ button: 'right' });
  await action(page, 'Change link');
  await page.locator('.suggestions input').fill('quiet');
  await page.keyboard.press('Enter');
  await expect(link).toHaveText('A quiet space for ideas');
  await link.click({ button: 'right' });
  await action(page, 'Unlink');
  await expect(link).toHaveCount(0);
  await body(page).press('Control+End');
  await button(page, 'Editing menu').click();
  await action(page, 'Insert');
  await action(page, 'Web link…');
  await page.getByLabel('URL').fill('https://example.org');
  await button(page, 'Save').click();
  const web = body(page).locator('a');
  await web.click({ button: 'right' });
  await action(page, 'Edit link');
  await page.getByLabel('URL').fill('https://example.com');
  await button(page, 'Save').click();
  await expect(web).toHaveAttribute('href', 'https://example.com');
  await web.click({ button: 'right' });
  await action(page, 'Unlink');
  await expect(web).toHaveCount(0);
  await body(page).press('Control+End');
  await button(page, 'Editing menu').click();
  await action(page, 'Insert');
  await action(page, 'Table');
  const cell = body(page).locator('td').first();
  await cell.click({ button: 'right' });
  await action(page, 'Table');
  await action(page, 'Add row');
  await expect(body(page).locator('tr')).toHaveCount(4);
  await cell.click({ button: 'right' });
  await action(page, 'Table');
  await action(page, 'Delete table');
  await expect(body(page).locator('table')).toHaveCount(0);
});

test('arrows preview search, outside dismisses and list scroll stays fixed until activation', async ({ page }) => {
  await page.setViewportSize({ width: 880, height: 480 });
  const scroller = page.locator('.notes-scroll');
  await scroller.evaluate((el) => (el.scrollTop = 50));
  const offset = await scroller.evaluate((el) => el.scrollTop);
  const active = await title(page).textContent();
  const input = page.getByLabel('Search notes');
  await input.fill('a');
  await input.press('ArrowDown');
  await expect(page.locator('#match-1')).toHaveAttribute('aria-selected', 'true');
  await expect(title(page)).toHaveText(active!);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(offset);
  await input.press('ArrowUp');
  await expect(page.locator('#match-0')).toHaveAttribute('aria-selected', 'true');
  await page.locator('.list-heading').click();
  await expect(page.locator('.matches')).toBeHidden();
  await expect(title(page)).toHaveText(active!);
});
