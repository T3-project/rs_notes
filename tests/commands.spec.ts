import { test, expect, type Page } from './fixture';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.editor-title')).toBeVisible();
});
async function palette(page: Page, value: string) {
  await page.keyboard.press('Control+Shift+p');
  const input = page.getByRole('combobox', { name: 'Command palette' });
  await input.fill(value);
  return input;
}
test('find crosses marks and accent boundaries without changing the document', async ({ page }) => {
  const body = page.locator('.moc-document');
  await body.fill('Đề ');
  await body.press('Control+End');
  await body.press('Control+b');
  await page.keyboard.insertText('mục đề mục');
  await body.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  const before = await page.evaluate(() => localStorage.getItem('notes.demo.v3'));
  await body.press('Control+a');
  await body.press('Control+f');
  const input = page.getByLabel('Find in note', { exact: true });
  await expect(input).toHaveValue(/Đề mục/);
  await input.fill('de muc');
  await expect(page.locator('.find-bar small')).toHaveText('1/2');
  await input.press('Enter');
  await expect(page.locator('.find-bar small')).toHaveText('2/2');
  await input.press('Shift+Enter');
  await expect(page.locator('.find-current')).toHaveCount(2);
  await input.press('Escape');
  await expect(body).toBeFocused();
  await expect(page.locator('.find-hit')).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem('notes.demo.v3'))).toBe(before);
});
test('body search opens a deep match, preserves results and returns to the original folder', async ({ page }) => {
  await page.locator('.moc-document').fill('Đoạn dài '.repeat(1300) + 'Họp cà phê');
  await page.locator('[data-folder-target=ideas]').click();
  await expect(page.locator('.editor-title')).toHaveText('New desk setup');
  await page.keyboard.press('Control+Shift+f');
  const input = page.getByLabel('Find in all notes', { exact: true });
  await input.fill('hop ca phe');
  await expect(page.locator('.result-text mark')).toHaveText('Họp cà phê');
  await page.locator('.note-card').click();
  await expect(page.locator('.find-current')).toBeInViewport();
  await expect(input).toHaveValue('hop ca phe');
  await page.getByLabel('Close search', { exact: true }).click();
  await expect(page.locator('.editor-title')).toHaveText('New desk setup');
  await expect(page.locator('.list-heading h1')).toHaveText('Ideas');
});
test('global title picker uses recent notes, subsequences and excludes body matches', async ({ page }) => {
  await page.locator('[data-folder-target=ideas]').click();
  await expect(page.locator('.editor-title')).toHaveText('New desk setup');
  await page.keyboard.press('Control+p');
  const input = page.getByRole('combobox', { name: 'Find by title' });
  await expect(page.getByRole('option').first()).toContainText('New desk setup');
  await input.fill('coffee');
  await expect(page.getByRole('status')).toContainText('No results');
  await input.fill('wknd');
  await input.press('Enter');
  await expect(page.locator('.editor-title')).toHaveText('Weekend getaway');
});
test('command previews, completion, creation and filters use the same catalog', async ({ page }) => {
  let input = await palette(page, 'create folder "Học, đọc" desc:"Sách"');
  await expect(page.locator('[data-folder-target]')).toHaveCount(4);
  await input.press('Enter');
  await expect(page.locator('.list-heading h1')).toHaveText('Học, đọc');
  input = await palette(page, 'create note folder:hoc');
  await input.press('Tab');
  await expect(input).toHaveValue('create note folder:"Học, đọc" ');
  await input.press('Enter');
  await expect(page.locator('.editor-title')).toBeFocused();
  await page.locator('.editor-title').fill('Sổ tay');
  await (await palette(page, 'create tag "Doing" group:Status type:dynamic')).press('Enter');
  await expect(page.locator('.tag-list [data-hint-tag]:not([data-hint-tag^="builtin:"]) .lucide-circle-dot')).toBeVisible();
  await page.locator('.editor-add-tag').click();
  await page.getByRole('menuitem', { name: 'Doing' }).click();
  await expect(page.locator('.note-tags')).toContainText('Doing');
  input = await palette(page, 'note folder:"Học, đọc",Notes type:dynamic tag:Doing');
  await expect(page.getByRole('option').filter({ hasText: 'Sổ tay' })).toBeVisible();
  await input.press('Enter');
  await expect(page.locator('.note-card')).toHaveCount(1);
  await expect(page.locator('.note-card')).toContainText('Sổ tay');
});
test('slash insertion, dismissal and table grid', async ({ page }) => {
  const body = page.locator('.moc-document');
  await body.fill('/h2');
  await expect(page.locator('.slash .current')).toHaveText(/Heading 2/);
  await body.press('Enter');
  await page.keyboard.insertText('Heading');
  await expect(body.locator('h2')).toHaveText('Heading');
  await body.press('Enter');
  await page.keyboard.type('/bang');
  await expect(page.locator('.slash .current')).toContainText('Table');
  await body.press('Escape');
  await expect(body).toContainText('/bang');
  await page.getByRole('button', { name: 'Table', exact: true }).click();
  await page.getByRole('menuitem', { name: '2 × 4', exact: true }).click();
  await expect(body.locator('tr')).toHaveCount(2);
  await expect(body.locator('th')).toHaveCount(4);
});
test('multi-note drag converts in place and templates can return to their source', async ({ page }) => {
  const cards = page.locator('.note-card');
  await cards.nth(1).click({ modifiers: ['Control'] });
  const tab = page.locator('.folder-panel [data-template-target]');
  await cards.first().dragTo(tab);
  await expect(tab.locator('small')).toHaveText('2');
  await expect(cards).toHaveCount(2);
  await tab.click();
  await page.locator('.template-item').first().click();
  await page.locator('.template-badge').click();
  await page.getByRole('menuitem', { name: 'Convert back to note' }).click();
  await expect(tab.locator('small')).toHaveText('1');
  await expect(page.locator('.editor-title')).toHaveText('A quiet space for ideas');
});

async function withTags(page: Page) {
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('notes.demo.v3')!);
    data.tags = [
      { id: 'a', name: 'Dự án', color: 1, group: 'Công việc' },
      { id: 'b', name: 'Sách', color: 2 },
      { id: 'c', name: 'Doing', color: 3, group: 'Workflow' },
      { id: 'd', name: 'Done', color: 4, group: 'Workflow' },
      { id: 'e', name: 'Due', color: 5, group: 'Schedule' },
    ];
    data.tagGroups = [
      { kind: 'dynamic', key: 'workflow', cycle: false, order: ['c', 'd'] },
      { kind: 'temporal', key: 'schedule', cycle: false, order: ['e'] },
    ];
    data.notes[0].tagIds = ['a', 'c', 'e'];
    data.notes[0].deadlines = { e: { dueAt: 1700000000000, completedAt: 1700000000001, mode: 'countdown' } };
    localStorage.setItem('notes.demo.v3', JSON.stringify(data));
  });
  await page.reload();
  await expect(page.locator('.editor-title')).toBeVisible();
}

test('multi-select picker shows partial assignment, stays open for static tags and swaps state', async ({
  page,
}) => {
  await withTags(page);
  await page
    .locator('.note-card')
    .nth(1)
    .click({ modifiers: ['Control'] });
  await page.locator('.editor-add-tag').click();
  const picker = page.locator('.tag-picker');
  const item = (name: string) => picker.getByRole('menuitem', { name, exact: true });
  await expect(item('Dự án')).toHaveAttribute('aria-description', '1 / 2');
  await expect(item('Due').locator('.lucide-calendar-clock')).toBeVisible();
  await expect(item('Doing').locator('.lucide-circle-dot')).toBeVisible();
  await picker.locator('input').fill('cong viec');
  await item('Dự án').click();
  await expect(item('Dự án')).toHaveAttribute('aria-current', 'true');
  await picker.locator('input').fill('sach');
  await picker.locator('input').press('Enter');
  await expect(item('Sách')).toHaveAttribute('aria-description', '2 / 2');
  await picker.locator('input').clear();
  await picker.getByText('State', { exact: true }).click();
  await expect(item('Due')).toHaveCount(0);
  await item('Done').click();
  await expect(page.locator('.note-tags')).toContainText('Done');
  await expect(page.locator('.note-tags')).not.toContainText('Doing');
  await page.locator('.editor-add-tag').click();
  await item('Due').click();
  await page.getByRole('button', { name: 'Tomorrow' }).click();
  await expect(page.locator('input[type=datetime-local]')).toHaveValue(/T23:59$/);
});

test('template reuses editable tags, drops deadlines and pin, and requires valid date offsets', async ({
  page,
}) => {
  await withTags(page);
  const tab = page.locator('.folder-panel [data-template-target]');
  await page.locator('.note-card').first().dragTo(tab);
  await expect(tab.locator('small')).toHaveText('1');
  await tab.click();
  await page.locator('.template-item').click();
  await page.locator('.editor-title').fill('Review {{date}}+1h');
  await expect(page.locator('.template-preview')).toContainText('Invalid');
  await page.locator('.editor-title').fill('Review {{date}}+1m');
  await page.locator('.editor-add-tag').click();
  await page.getByRole('menuitem', { name: 'Sách', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  await page.locator('.folder-panel [data-template-target]').click();
  await page.locator('.template-item').click();
  await page.locator('.use-template').click();
  await expect(page.locator('.action-menu [role=menuitem]').first()).toContainText('Notes');
  await page.getByRole('menuitem', { name: 'Personal' }).click();
  await expect(page.locator('.editor-title')).toHaveText(/^Review \d\d\/\d\d\/\d{4}$/);
  const copy = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('notes.demo.v3')!).notes.find((n: { title: string }) =>
      n.title.startsWith('Review ')
    )
  );
  expect(copy.pinned).toBe(false);
  expect(copy.id).not.toBe('welcome');
  expect(copy.deadlines ?? {}).toEqual({});
  expect(copy.tagIds).toEqual(['a', 'c', 'e', 'b']);
});

test('composition bypasses shortcuts and the second window owns its own search', async ({ page }) => {
  const body = page.locator('.moc-document');
  for (const key of ['p', 'f'])
    for (const shiftKey of [false, true])
      await body.dispatchEvent('keydown', { key, ctrlKey: true, shiftKey, isComposing: true });
  await expect(page.locator('.palette,.find-bar,.notes-surface .search-row')).toHaveCount(0);
  const next = await page.context().newPage();
  await next.goto('/');
  await expect(next.locator('.editor-title')).toBeVisible();
  await next.keyboard.press('Control+p');
  await expect(next.locator('.palette')).toBeVisible();
  await expect(page.locator('.palette')).toHaveCount(0);
  await next.close();
});

test('narrow dark editor at 150% keeps the picker, find and command palette on screen', async ({ page }) => {
  await withTags(page);
  await page.setViewportSize({ width: 1060, height: 710 });
  for (let i = 0; i < 3; i++) await page.keyboard.press('Control+=');
  await page.locator('.editor-add-tag').click();
  for (const selector of ['.tag-picker input', '.tag-picker .tag-create'])
    await expect(page.locator(selector)).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+f');
  await expect(page.locator('.find-bar input')).toBeInViewport({ ratio: 0.99 });
  await page.keyboard.press('Escape');
  const input = await palette(page, 'find tag type:temporal');
  await expect(input).toBeInViewport({ ratio: 0.99 });
  await expect(page.locator('.palette .lucide-calendar-clock').first()).toBeVisible();
});

test('deadline and tag creation keep one chooser and Back restores the draft', async ({page}) => {
  await withTags(page);
  await page.keyboard.press('Control+n');
  await expect(page.getByLabel('Note title')).toBeFocused();
  await page.locator('.editor-add-tag').click();
  const picker = page.locator('.action-menu');
  const field = picker.getByRole('searchbox');
  await field.fill('Due');
  await picker.getByRole('menuitem',{name:'Due',exact:true}).click();
  await expect(picker.getByLabel('Due date and time')).toBeVisible();
  await expect(page.locator('.dialog-backdrop')).toHaveCount(0);
  await picker.getByRole('button',{name:'Back'}).click();
  await expect(field).toHaveValue('Due');
  await field.fill('Next date');
  await field.press('Enter');
  await picker.getByLabel('Tag group').selectOption({label:'+ New group…'});
  await picker.getByLabel('Group name').fill('Milestones');
  await picker.getByLabel('Group type').selectOption('temporal');
  await picker.getByLabel('Description').fill('Retained');
  await picker.getByRole('button',{name:'Save'}).click();
  await picker.getByRole('button',{name:'Back'}).click();
  await expect(picker.getByLabel('Description')).toHaveValue('Retained');
  await expect(picker.getByLabel('Group type')).toHaveValue('temporal');
  await page.keyboard.press('Escape');
  await expect(page.locator('.tag-list')).not.toContainText('Next date');
  await expect(page.locator('.editor-add-tag')).toBeFocused();
});

test('tag search stays in its column and separate tag rows are optional', async ({ page }) => {
  await withTags(page);
  const card = page.locator('.card-details').first();
  await expect(card.locator('.card-tags')).toHaveCount(1);
  await expect(card.locator('.tag-overflow')).toBeVisible();
  const search = page.getByRole('button', { name: 'Search tags' });
  await search.click();
  const field = page.locator('.tags-surface input');
  await field.fill('cong viec');
  await expect(page.locator('.tag-list')).toContainText('Dự án');
  await expect(page.locator('.tag-list')).not.toContainText('Doing');
  await field.press('Escape');
  await expect(search).toBeFocused();
  await page.keyboard.press('Control+,');
  await page.getByRole('dialog').getByRole('button', { name: 'Notes', exact: true }).click();
  await page.getByLabel('Separate tag rows').check();
  await page.keyboard.press('Escape');
  await expect(card.locator('.card-tags')).toHaveCount(3);
  await page.reload();
  await expect(card.locator('.card-tags')).toHaveCount(3);
});
