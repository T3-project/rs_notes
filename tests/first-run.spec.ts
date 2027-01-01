import { test, expect, type Page } from '@playwright/test';
import { initialWorkspace } from './seed';

for (const width of [400, 720, 1300])
  test('Ctrl+N uses QuickNotes on first launch at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.addInitScript(() => localStorage.setItem('notes.workspace.v2', 'unrelated old data'));
    await page.goto('/');
    await expect(page.getByRole('main',{name:'Planner'})).toBeVisible();
    await page.keyboard.press('Control+n');
    await expect(page.getByLabel('Note title')).toBeFocused();
    await page.getByLabel('Note title').fill('First');
    await page.keyboard.press('Control+s');
    await expect(page.locator('.save-state.saved')).toBeVisible();
    await page.reload();
    await page.locator('.planner .plan-link').filter({hasText:'First'}).click();
    await expect(page.getByLabel('Note title')).toHaveText('First');
    expect(await page.evaluate(() => localStorage.getItem('notes.workspace.v2'))).toBe('unrelated old data');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('notes.demo.v3')!).notes.at(-1).folderId)).toBe(
      'quicknotes'
    );
  });

test('Ctrl+N is active on the first commit of the empty workspace', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 780 });
  await page.addInitScript(() => {
    localStorage.setItem('notes.demo.v3', JSON.stringify({
      folders: [{id:'quicknotes', name:'QuickNotes'}], tags: [], notes: [],
    }));
    const observer = new MutationObserver(() => {
      if (!document.querySelector('.empty-editor')) return;
      observer.disconnect();
      document.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'n', ctrlKey: true, bubbles: true, cancelable: true,
      }));
    });
    observer.observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  });
  await page.goto('/');
  await expect(page.getByLabel('Note title')).toBeFocused();
});

test('QuickNotes cannot be renamed or deleted', async ({ page }) => {
  await page.goto('/');
  const quick = page.locator('[data-folder-target="quicknotes"]');
  await quick.click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'New note here' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Rename folder|Delete folder/ })).toHaveCount(0);
});
async function seed(page: Page) {
  await page.addInitScript(
    (data) => localStorage.setItem('notes.demo.v3', data),
    JSON.stringify(initialWorkspace())
  );
  await page.goto('/');
  await expect(page.locator('.note-card')).toHaveCount(4);
}
async function drag(page: Page, idx: number, to: string, cancel?: 'Escape' | 'blur') {
  const from = await page.locator('.note-card').nth(idx).boundingBox();
  const target = await page.locator('[data-folder-target="' + to + '"]').boundingBox();
  await page.mouse.move(from!.x + 35, from!.y + 22);
  await page.mouse.down();
  await page.mouse.move(from!.x + 39, from!.y + 22);
  await expect(page.locator('.drag-note')).toHaveCount(0);
  await page.mouse.move(target!.x + 30, target!.y + 15, { steps: 8 });
  await expect(page.locator('.drag-note')).toBeVisible();
  if (cancel === 'Escape') await page.keyboard.press('Escape');
  if (cancel === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.mouse.up();
  await expect(page.locator('.drag-note')).toHaveCount(0);
}
const locations = (page: Page) =>
  page.evaluate(() =>
    JSON.parse(localStorage.getItem('notes.demo.v3')!).notes.map((n: { folderId: string }) => n.folderId)
  );
test('group drag keeps the list and undo returns each note to its own folder', async ({ page }) => {
  await seed(page);
  const before = await locations(page);
  await page
    .locator('.note-card')
    .nth(1)
    .click({ modifiers: ['Control'] });
  await drag(page, 1, 'quicknotes');
  await expect(page.locator('.toast')).toContainText('Moved 2');
  await expect(page.locator('.list-heading h1')).toHaveText('All notes');
  expect((await locations(page)).slice(0, 2)).toEqual(['quicknotes', 'quicknotes']);
  await page.locator('.toast').getByText('Undo').click();
  await expect.poll(() => locations(page)).toEqual(before);
});
test('drag cancellation, same folder and outside selection', async ({ page }) => {
  await seed(page);
  const before = await locations(page);
  await drag(page, 0, 'ideas', 'Escape');
  await drag(page, 0, 'ideas', 'blur');
  await drag(page, 0, 'notes');
  expect(await locations(page)).toEqual(before);
  await page
    .locator('.note-card')
    .nth(1)
    .click({ modifiers: ['Control'] });
  await drag(page, 2, 'quicknotes');
  await expect(page.locator('.toast')).toContainText('Moved 1');
  await page.locator('.toast').getByText('Open folder').click();
  await expect(page.locator('.note-card')).toHaveCount(1);
});
for (const target of ['folder', 'archive']) test('drag to the icon-only ' + target + ' target', async ({ page }) => {
  await seed(page);
  await page.getByLabel('Collapse folders').click();
  const a = await page.locator('.note-card').first().boundingBox();
  await expect(page.locator('#folder-panel')).toHaveAttribute('data-rail', 'true');
  await page.mouse.move(a!.x + 36, a!.y + 20);
  await page.mouse.down();
  const destination = page.locator('#folder-panel').locator(
    target === 'folder' ? '[data-folder-target=ideas]' : '[data-archive-target]'
  );
  await expect(destination).toBeVisible();
  const rect = await destination.boundingBox();
  await page.mouse.move(rect!.x + 10, rect!.y + 10, { steps: 8 });
  await expect(destination).toHaveClass(/drop-active/);
  await page.mouse.up();
  await expect(page.locator('.browse-dropdown')).toHaveCount(0);
  if (target === 'folder') await expect(page.locator('.toast')).toContainText('Moved 1');
  else {
    await expect(page.locator('.note-card')).toHaveCount(3);
    await expect(page.locator('.trash-nav')).toContainText('1');
  }
});
