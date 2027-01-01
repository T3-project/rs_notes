import { test, expect, type Page } from '@playwright/test';
import { initialWorkspace } from './seed';

async function installPack(page: Page) {
  await page.goto('/');
  await page.getByLabel('Open Today on startup').uncheck();
  await page.getByRole('menuitem', {name:'Help'}).click();
  await page.getByRole('menuitem', {name:'Add starter folders, tags and guide'}).click();
}

test('optional starter library summarizes tags on cards and filters the selected folder', async ({ page }) => {
  await installPack(page);
  const card = page.locator('.note-row').first();
  await expect(page.getByLabel('Note title')).toHaveText('Welcome to Notes');
  await expect(page.locator('.document-topbar')).toHaveCSS('height', '36px');
  await expect(page.locator('.document-topbar [data-browse]')).toHaveCount(0);
  await expect(page.locator('.folder-panel [data-folder-target]')).toHaveCount(7);
  await expect(card.locator('.note-card-title .lucide-inbox')).toBeVisible();
  await expect(card.locator('.note-card-time')).toHaveCSS('font-size', '12px');
  await expect(card.locator('.card-tags')).toHaveCount(1);
  await expect(card.locator('.card-tag')).toHaveText(['Review', 'Ready']);
  await expect(card.locator('.tag-overflow')).toHaveText('+1');
  { const row = page.locator('.editor-tag-row');
    await expect(row).toHaveText(['Review', 'Ready', 'Guide']);
    const positions = await row.evaluateAll(items => items.map(item => item.getBoundingClientRect().top));
    expect(positions[0]).toBeLessThan(positions[1]);
    expect(positions[1]).toBeLessThan(positions[2]);
  }
  const meta = page.locator('.editor-location');
  expect((await page.locator('.editor-tag-row').first().boundingBox())!.y).toBeGreaterThan((await meta.boundingBox())!.y);
  await card.getByLabel('Next state · In Progress').click();
  await expect(page.locator('.editor-tag-row').nth(1)).toHaveText('In Progress');
  const panel = page.locator('.tags-panel');
  await expect(panel.locator('input')).toHaveCount(0);
  await expect(card.locator('..')).toHaveCSS('height', '78px');
  await expect(panel.locator('.folder-row')).toHaveCount(9);
  await expect(panel.getByText('In Progress',{exact:true})).toHaveCount(0);
  await panel.getByText('Guide',{exact:true}).click();
  await expect(page.locator('.filter-strip')).toContainText('Guide');
  await page.locator('.folder-panel').getByText('Projects', {exact:true}).click();
  await expect(page.locator('.list-heading h1')).toHaveText('Projects');
  await expect(page.locator('.note-row')).toHaveCount(0);
  await page.keyboard.press('Control+n');
  await expect(page.locator('.editor-title')).toBeFocused();
  await expect(page.locator('.editor-location')).toHaveText('Projects');
  await expect(card.locator('.lucide-rocket')).toBeVisible();
  await page.reload();
  await expect(page.locator('.note-row')).toHaveCount(2);
});

test('existing libraries opt in once, without changing their notes and custom icons', async ({ page }) => {
  await page.addInitScript(data => {
    if (localStorage.getItem('notes.demo.v3')) return;
    localStorage.setItem('notes.demo.v3', JSON.stringify(data));
    localStorage.setItem('notes.preferences.v2', JSON.stringify({folderIcons: {quicknotes: 'star'}}));
  }, initialWorkspace());
  await page.goto('/');
  await expect(page.locator('.note-card')).toHaveCount(4);
  await page.getByRole('menuitem', {name:'Help'}).click();
  const add = page.getByRole('menuitem', {name:'Add starter folders, tags and guide'});
  await add.click();
  await expect(page.getByLabel('Note title')).toHaveText('Welcome to Notes');
  await expect(page.locator('[data-folder-target=quicknotes] .lucide-star')).toBeVisible();
  await page.reload();
  await expect(page.locator('.note-card')).toHaveCount(5);
  await page.getByRole('menuitem', {name:'Help'}).click();
  await expect(add).toHaveCount(0);
});

test('searchable tag menus and folder actions work on the icon rail', async ({ page }) => {
  await installPack(page);
  await page.locator('.editor-meta').getByLabel('Assign tags').click();
  const search = page.getByLabel('Find a tag', { exact: true });
  await expect(search).toBeFocused();
  await search.fill('missing tag');
  await expect(page.locator('.action-menu [role=status]')).toHaveText('No matching tags');
  await search.fill('technology');
  await search.press('Enter');
  await expect(page.locator('.editor-tag-row').last()).toContainText('Technology');
  await page.getByRole('button', { name: 'Collapse folders' }).click();
  const projects = page.locator('[data-folder-target]').filter({ hasText: 'Projects' });
  await projects.hover();
  await expect(page.locator('#library-tooltip')).toContainText('Projects');
  await projects.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move selection here' }).click();
  await expect(page.locator('.editor-location')).toHaveText('Projects');
  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click();
  await expect(page.locator('.editor-location')).toHaveText('QuickNotes');
  await page.reload();
  await expect(page.locator('.folder-panel')).toHaveAttribute('data-rail', 'true');
  await projects.click();
  await expect(page.locator('.list-heading h1')).toHaveText('Projects');
  await expect(page.locator('.note-row')).toHaveCount(0);
});

test('changing a state past the first page preserves the visible card', async ({ page }) => {
  await installPack(page);
  await expect(page.getByLabel('Note title')).toHaveText('Welcome to Notes');
  await page.evaluate(() => {
    const data = JSON.parse(localStorage.getItem('notes.demo.v3')!);
    data.notes = Array.from({ length: 450 }, (_, i) => ({
      ...data.notes[0], id: 'entry-' + i, title: 'Entry ' + i,
      content: { type: 'doc', content: [{ type: 'paragraph' }] },
    }));
    localStorage.setItem('notes.demo.v3', JSON.stringify(data));
  });
  await page.reload();
  const list = page.locator('.notes-scroll');
  await expect(list).toHaveAttribute('data-count', '450');
  // The first 100 cards are measured and the following page is still estimated.
  await list.evaluate(el => { el.scrollTop = 100 * 78 + 20 * 52; });
  const row = list.locator('.note-row').filter({ hasText: 'Entry 121' });
  await expect(row).toBeInViewport();
  await row.locator('.note-card-title').click();
  await expect(page.getByLabel('Note title')).toHaveText('Entry 121');
  const y = (await row.boundingBox())!.y;
  await row.getByLabel('Next state · In Progress').click();
  await expect(page.locator('.editor-tag-row').nth(1)).toHaveText('In Progress');
  await expect(row).toBeInViewport();
  await expect.poll(async () => (await row.boundingBox())?.y).toBeCloseTo(y, 0);
});
