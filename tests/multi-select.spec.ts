import { test, expect, type Page } from './fixture';

const cards = (page: Page) => page.locator('.note-card');
const selected = (page: Page) => page.locator('.note-card[aria-pressed=true]');
const menu = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const toggle = (page: Page, index: number) =>
  cards(page)
    .nth(index)
    .click({ modifiers: ['Control'] });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(cards(page)).toHaveCount(4);
});

test('Ctrl toggles cards, Shift extends, and selecting all is scoped to the list', async ({ page }) => {
  const original = await page.getByLabel('Note content').elementHandle();
  await toggle(page, 2);
  await toggle(page, 3);
  await expect(selected(page)).toHaveCount(3);
  expect(await original!.evaluate((el) => el.isConnected)).toBe(true);
  await toggle(page, 2);
  await expect(selected(page)).toHaveCount(2);
  await toggle(page, 0);
  await expect(selected(page)).toHaveCount(1);
  await expect(page.getByLabel('Note title')).toHaveText('New desk setup');
  await cards(page)
    .nth(1)
    .click({ modifiers: ['Shift'] });
  await expect(selected(page)).toHaveCount(3);
  await page.keyboard.press('Control+a');
  await expect(selected(page)).toHaveCount(4);
  await page.keyboard.press('Escape');
  await expect(selected(page)).toHaveCount(1);
  await page.getByLabel('Note content').click();
  await page.keyboard.press('Control+a');
  await expect(selected(page)).toHaveCount(1);
  await toggle(page, 1);
  const prior = await selected(page).count();
  await page.getByLabel('Search notes').fill('desk');
  await expect(cards(page)).toHaveCount(4);
  await expect(selected(page)).toHaveCount(prior);
  await page.getByRole('option', { name: /Show all results/ }).click();
  await expect(cards(page)).toHaveCount(1);
  await page.getByLabel('Clear search').click();
  await expect(selected(page)).toHaveCount(1);
});

test('pin, unpin, export and move use the same selected IDs across reordering', async ({ page }) => {
  await toggle(page, 1);
  await cards(page).nth(1).click({ button: 'right' });
  await menu(page, 'Pin notes').click();
  await expect(selected(page).locator('.card-pin')).toHaveCount(2);
  await page.locator('.selection-actions').click();
  await menu(page, 'Unpin').click();
  await expect(cards(page).locator('.card-pin')).toHaveCount(0);
  await page.keyboard.press('Control+Shift+e');

  await expect(page.getByRole('dialog')).toContainText('2 notes');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByLabel('Note actions').click();
  await menu(page, 'Move to folder…').click();
  await page.getByRole('dialog').getByText('Ideas').click();
  await expect(page.locator('.toast')).toContainText('Moved 2');
  await expect(cards(page)).toHaveCount(4);
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  await page.locator('.folder-row .nav-item').filter({ hasText: 'Ideas' }).click();
  await expect(cards(page)).toHaveCount(3);
});

test('batch archive, read-only access, unarchive and permanent deletion', async ({ page }) => {
  await toggle(page, 1);
  await page.locator('.selection-actions').click();
  await menu(page, 'Archive').click();
  await expect(cards(page)).toHaveCount(2);
  await page.locator('.trash-nav').click();
  await expect(page.getByLabel('Note content')).toHaveAttribute('contenteditable', 'false');
  await toggle(page, 1);
  await buttonAction('Unarchive');
  await expect(cards(page)).toHaveCount(4);
  await expect(page.getByLabel('Note content')).toHaveAttribute('contenteditable', 'true');
  // The archive sorts by archive time. The restored focus need not be the first row.
  await page
    .locator('.note-card[aria-pressed=false]')
    .first()
    .click({ modifiers: ['Control'] });
  await expect(selected(page)).toHaveCount(2);
  await page.locator('.selection-actions').click();
  await menu(page, 'Delete permanently').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('Notes to delete · 2');
  await dialog.getByRole('button', { name: 'Delete permanently' }).click();
  await expect(cards(page)).toHaveCount(2);
  await expect(page.locator('.toast-action')).toHaveCount(0);
  await page.reload();
  await expect(cards(page)).toHaveCount(2);
  async function buttonAction(name: string) {
    await page.getByRole('button', { name, exact: true }).click();
  }
});
test('duplicate follows the group, contextual actions outside it affect only the clicked card', async ({
  page,
}) => {
  await toggle(page, 2);
  await cards(page).nth(1).click({ button: 'right' });
  await menu(page, 'Duplicate').click();
  // Single-note duplicate opens its folder. Check the entire library.
  await expect(page.locator('.folder-panel')).toBeVisible();
  await page.locator('.folder-navigation').getByText('All notes').click();
  await expect(cards(page)).toHaveCount(5);
  await expect(selected(page)).toHaveCount(1);
  await toggle(page, 3);
  await selected(page).first().hover();
  await page.locator('.note-row:has(.selected) .note-more').first().click();
  await menu(page, 'Duplicate').click();
  await expect(cards(page)).toHaveCount(7);
});
