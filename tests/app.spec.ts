import { test, expect, type Download, type Page } from './vietnamese';

const WORKSPACE_KEY = 'notes.workspace.v2';
const titleInput = (page: Page) => page.getByRole('textbox', { name: 'Tiêu đề ghi chú', exact: true });
const documentInput = (page: Page) => page.getByRole('textbox', { name: 'Nội dung ghi chú', exact: true });
const noteCard = (page: Page, title: string) => page.getByRole('button', {
  name: new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`),
});

async function createNote(page: Page, title: string, body: string) {
  await page.locator('.folder-items .nav-item').first().click();
  await page.getByRole('button', { name: 'Ghi chú mới (Ctrl+N)', exact: true }).click();
  await expect(titleInput(page)).toHaveText('');
  await titleInput(page).fill(title);
  await documentInput(page).fill(body);
}

async function saved(page: Page) {
  await expect(page.locator('.save-state')).toHaveText('Đã lưu');
}

async function readDownload(download: Download): Promise<string> {
  const stream = await download.createReadStream();
  if (!stream) throw new Error('Download stream was not available');
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(titleInput(page)).toBeVisible();
});

test('Vietnamese title and content survive autosave and reload', async ({ page }) => {
  const title = 'Một buổi sáng ở Đà Lạt';
  const body = 'Cà phê còn ấm. Ý tưởng đầu tiên: làm một ứng dụng ghi chú cho mình.';
  await createNote(page, title, body);
  await saved(page);
  await page.reload();
  await noteCard(page, title).click();
  await expect(titleInput(page)).toHaveText(title);
  await expect(documentInput(page)).toHaveText(body);
  await expect(noteCard(page, title)).toHaveAttribute('aria-pressed', 'true');
});

test('rapid edits and note switches keep each document separate', async ({ page }) => {
  await createNote(page, 'Tài liệu A', 'Nội dung A ban đầu');
  await createNote(page, 'Tài liệu B', 'Nội dung B ban đầu');
  // Switch before the debounce has finished to exercise pending writes.
  await noteCard(page, 'Tài liệu A').click();
  await documentInput(page).fill('Chỉ thuộc A — bản cuối');
  await noteCard(page, 'Tài liệu B').click();
  await documentInput(page).fill('Chỉ thuộc B — bản cuối');
  await noteCard(page, 'Tài liệu A').click();
  await expect(documentInput(page)).toHaveText('Chỉ thuộc A — bản cuối');
  await saved(page);
  await page.reload();
  await noteCard(page, 'Tài liệu A').click();
  await expect(documentInput(page)).toHaveText('Chỉ thuộc A — bản cuối');
  await noteCard(page, 'Tài liệu B').click();
  await expect(documentInput(page)).toHaveText('Chỉ thuộc B — bản cuối');
});

test('accent-free search keeps the active editor mounted when its match is edited away', async ({ page }) => {
  await createNote(page, 'Trang đang viết', 'Cà phê ở Đà Lạt, một khoảng yên.');
  await page.getByRole('textbox', { name: 'Tìm ghi chú', exact: true }).fill('ca phe da lat');
  await expect(page.locator('.matches small mark').first()).toHaveText('Cà');
  await page.getByRole('option', { name: /Xem tất cả/ }).click();
  await expect(page.locator('.note-card')).toHaveCount(1);
  await expect(titleInput(page)).toHaveText('Trang đang viết');
  const originalEditor = await documentInput(page).elementHandle();
  await documentInput(page).fill('Một nội dung hoàn toàn mới');
  await expect(page.locator('.note-card')).toHaveCount(0);
  await expect(titleInput(page)).toHaveText('Trang đang viết');
  await expect(documentInput(page)).toBeFocused();
  expect(await originalEditor?.evaluate(element => element.isConnected)).toBe(true);
  await page.keyboard.insertText(' và vẫn viết tiếp được.');
  await expect(documentInput(page)).toHaveText('Một nội dung hoàn toàn mới và vẫn viết tiếp được.');
  await saved(page);
  await page.getByRole('button', { name: 'Xoá tìm kiếm', exact: true }).click();
  await noteCard(page, 'Trang đang viết').click();
  await expect(documentInput(page)).toHaveText('Một nội dung hoàn toàn mới và vẫn viết tiếp được.');
});

test('folder move, pin, trash and restore retain the document and its folder', async ({ page }) => {
  await createNote(page, 'Sắp xếp công việc', 'Nội dung cần giữ nguyên sau khi khôi phục.');
  await expect(page.locator('.folder-panel')).toBeVisible();
  await page.getByRole('button', { name: 'Thêm thư mục', exact: true }).click();
  await page.getByRole('textbox', { name: 'Tên thư mục', exact: true }).fill('Công việc riêng');
  await page.getByRole('button', { name: 'Tạo thư mục', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Công việc riêng', exact: true })).toBeVisible();
  await page.getByRole('complementary', { name: 'Thư mục' }).getByRole('button', { name: /^Tất cả ghi chú/ }).click();
  await noteCard(page, 'Sắp xếp công việc').click();
  await page.getByRole('button', { name: 'Thao tác ghi chú', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Chuyển thư mục…', exact: true }).click();
  await page.getByRole('dialog', { name: 'Chuyển đến thư mục' }).getByRole('button', { name: 'Công việc riêng', exact: true }).click();
  await expect(page.locator('.editor-location')).toContainText('Công việc riêng');
  await page.getByRole('button', { name: 'Ghim ghi chú', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Bỏ ghim ghi chú', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Thao tác ghi chú', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Chuyển vào thùng rác', exact: true }).click();
  await expect(noteCard(page, 'Sắp xếp công việc')).toHaveCount(0);
  await page.getByRole('complementary', { name: 'Thư mục' }).getByRole('button', { name: /^Thùng rác/ }).click();
  await noteCard(page, 'Sắp xếp công việc').click();
  await expect(documentInput(page)).toHaveAttribute('contenteditable', 'false');
  await page.getByRole('button', { name: 'Khôi phục', exact: true }).click();
  await expect(documentInput(page)).toHaveText('Nội dung cần giữ nguyên sau khi khôi phục.');
  await saved(page);
  await page.reload();
  await noteCard(page, 'Sắp xếp công việc').click();
  await expect(page.locator('.editor-location')).toContainText('Công việc riêng');
  await expect(page.getByRole('button', { name: 'Bỏ ghim ghi chú', exact: true })).toBeVisible();
});

test('checklist state and table content persist together', async ({ page }) => {
  await createNote(page, 'Checklist và bảng', 'Việc thứ nhất');
  await page.getByRole('button', { name: 'Danh sách đánh dấu', exact: true }).click();
  await documentInput(page).getByRole('checkbox').check();
  await documentInput(page).locator('p').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Bảng', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Chèn bảng 3 × 3', exact: true }).click();
  await documentInput(page).locator('th').first().locator('p').fill('Cột A');
  await documentInput(page).locator('td').first().locator('p').fill('Dữ liệu tiếng Việt');
  await saved(page);
  await page.reload();
  await noteCard(page, 'Checklist và bảng').click();
  await expect(documentInput(page).getByRole('checkbox')).toBeChecked();
  await expect(documentInput(page).getByRole('table').getByRole('row')).toHaveCount(3);
  await expect(documentInput(page).getByRole('columnheader').first()).toHaveText('Cột A');
  await expect(documentInput(page).getByRole('cell').first()).toHaveText('Dữ liệu tiếng Việt');
});

test('Markdown exports and JSON backups round-trip; corrupt import cannot replace good notes', async ({ page }) => {
  await createNote(page, 'Bản ghi tiếng Việt', 'Nội dung xuất ra ngoài.');
  await saved(page);
  const markdownDownload = page.waitForEvent('download');
  await page.keyboard.press('Control+Shift+e');
  await page.getByRole('button', { name: 'Markdown (.md)' }).click();
  const markdown = await markdownDownload;
  expect(markdown.suggestedFilename()).toBe('Bản ghi tiếng Việt.md');
  expect(await readDownload(markdown)).toBe('# Bản ghi tiếng Việt\n\nNội dung xuất ra ngoài.\n');

  await page.getByRole('button', { name: 'Cài đặt và sao lưu', exact: true }).click();
  const backupDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Xuất bản sao lưu', exact: true }).click();
  const backup = await readDownload(await backupDownload);
  const exported = JSON.parse(backup);
  expect(exported.notes).toHaveLength(5);
  await page.locator('input[type="file"][accept^=".json"]').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) });
  await expect(page.getByRole('status')).toContainText('Đã nhập 5 ghi chú thành các bản sao mới.');
  await saved(page);
  const merged = await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY);
  expect(merged.notes).toHaveLength(10);
  expect(new Set(merged.notes.map((note: { id: string }) => note.id)).size).toBe(10);
  for (const original of exported.notes) expect(merged.notes.find((note: { id: string }) => note.id === original.id)).toEqual(original);

  const corrupt = structuredClone(exported);
  corrupt.notes[0].content = { type: 'doc', content: [{ type: 'text', text: 'Structurally invalid document' }] };
  await page.getByRole('button', { name: 'Cài đặt và sao lưu', exact: true }).click();
  await page.locator('input[type="file"][accept^=".json"]').setInputFiles({ name: 'corrupt.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(corrupt)) });
  await expect(page.getByRole('alert')).toContainText('Không nhập được: Cấu trúc nội dung ghi chú không hợp lệ.');
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!), WORKSPACE_KEY)).toEqual(merged);
});

test('corrupt stored data is reported and kept intact instead of silently reset', async ({ page }) => {
  await saved(page);
  const corrupt = '{"version":1,"notes":';
  await page.evaluate(({ key, value }) => localStorage.setItem(key, value), { key: WORKSPACE_KEY, value: corrupt });
  await page.reload();
  await expect(page.getByText('Không mở được dữ liệu ghi chú.', { exact: true })).toBeVisible();
  await expect(titleInput(page)).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), WORKSPACE_KEY)).toBe(corrupt);
  await page.getByRole('button', { name: 'Thử lại', exact: true }).click();
  await expect(page.getByText('Không mở được dữ liệu ghi chú.', { exact: true })).toBeVisible();
  expect(await page.evaluate(key => localStorage.getItem(key), WORKSPACE_KEY)).toBe(corrupt);
});

test('titlebar search and in-panel toolbar work with the persisted accent', async ({ page }) => {
  const search = page.locator('.document-topbar .search-field');
  expect((await search.boundingBox())!.width).toBeGreaterThan(400);
  await expect(page.locator('.rich-editor > .editor-toolbar')).toBeVisible();
  await page.keyboard.press('Control+p');
  await expect(search.locator('input')).toBeFocused();
  await page.getByRole('button', { name: 'Cài đặt và sao lưu' }).click();
  await expect(page.getByRole('radio')).toHaveCount(9);
  await page.getByText('Tím', { exact: true }).click();
  const accent = () => page.locator('html').evaluate(el => getComputedStyle(el).getPropertyValue('--p-accent').trim());
  await expect.poll(accent).toBe('#c2a1ff');
  await page.getByRole('button', { name: 'Giao diện sáng', exact: true }).click();
  await expect.poll(accent).toBe('#6845a5');
  await page.reload();
  await expect.poll(accent).toBe('#6845a5');
});

test('note menus target the clicked card, and folder actions accept keyboard and right-click', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 480 });
  const original = await titleInput(page).innerText();
  const card = page.locator('.note-row').nth(1);
  const name = await card.locator('.note-card-title span').innerText();
  await card.locator('.note-card').click({ button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu).toHaveAccessibleName(name);
  await menu.getByRole('menuitem', { name: 'Ghim ghi chú' }).click();
  await expect(titleInput(page)).toHaveText(original);
  const pinned = page.locator('.note-row').filter({ hasText: name });
  await expect(pinned.locator('.card-pin')).toBeAttached();
  await pinned.hover();
  await pinned.locator('.note-more').click();
  await menu.getByText('Nhân bản').click();
  await expect(titleInput(page)).toHaveText(name + ' (bản sao)');
  await expect(page.getByRole('button', {name: 'Chọn thư mục', exact: true})).toBeVisible();
  await page.setViewportSize({ width: 1260, height: 820 });
  await expect(page.locator('.folder-panel')).toBeVisible();
  const row = page.locator('.folder-row').filter({ hasText: 'Cá nhân' });
  await row.click({ button: 'right' });
  await expect(menu).toHaveAccessibleName('Cá nhân');
  await page.keyboard.press('End');
  await expect(menu.getByRole('menuitem', { name: 'Xoá thư mục' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(menu.getByRole('menuitem', { name: 'Thêm thư mục' })).toBeFocused();
  await page.keyboard.press('Escape');
  await row.hover();
  await row.locator('.folder-rename').click();
  await menu.getByText('Ghi chú mới ở đây').click();
  await expect(titleInput(page)).toHaveText('');
  await expect(page.locator('.list-heading h1')).toHaveText('Cá nhân');
});

test('export offers plain text and a reimportable single-note backup', async ({ page }) => {
  await createNote(page, 'Tiêu đề', 'Tài liệu');
  for (const [label, ext] of [['Văn bản thuần (.txt)', 'txt'], ['Ghi chú đầy đủ (.json)', 'json']]) {
    await page.keyboard.press('Control+Shift+e');
    const pending = page.waitForEvent('download');
    await page.getByText(label, { exact: true }).click();
    const file = await pending;
    expect(file.suggestedFilename()).toBe('Tiêu đề.' + ext);
    const data = await readDownload(file);
    if (ext === 'txt') expect(data).toBe('Tiêu đề\n\nTài liệu');
    else expect(JSON.parse(data).notes).toHaveLength(1);
  }
});

test('editor menus preserve the selection and apply formatting from either mouse button', async ({ page }) => {
  await createNote(page, 'Chỉnh sửa', 'Nội dung thử');
  const body = documentInput(page);
  await body.press('Control+a');
  await page.getByRole('button', { name: 'Menu chỉnh sửa' }).click();
  await page.getByRole('menuitem', { name: 'Định dạng', exact: true }).click();
  await page.getByRole('menuitem', { name: 'In đậm', exact: true }).click();
  await expect(body.locator('strong')).toHaveText('Nội dung thử');
  await body.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Hoàn tác', exact: true }).click();
  await expect(body.locator('strong')).toHaveCount(0);
  await expect(body).toHaveText('Nội dung thử');
});
