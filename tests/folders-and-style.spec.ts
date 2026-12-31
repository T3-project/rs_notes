import { test, expect, type Page } from './fixture';

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const folder = (page: Page, name: string) => page.locator('.folder-row').filter({ has:page.getByText(name,{exact:true}) });
const confirm = (page: Page) => page.getByRole('dialog').getByRole('button', { name: 'Delete folder', exact: true });

async function openDeletion(page: Page, name: string) {
  await folder(page, name).hover();
  await button(page, 'Folder actions for ' + name).click();
  await page.getByRole('menuitem', { name: 'Delete folder' }).click();
  await expect(page.getByRole('dialog')).toHaveAccessibleName('Delete folder “' + name + '”?');
}

test('legacy Modern settings migrate to flat Pleiades panels while preserving accent and layout', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'notes.preferences.v2';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({
      uiStyle:'modern', theme: 'light', accent: 'ocean', folders: true, columnWidths: { folderWidth: 215, notesWidth: 300 },
    }));
  });
  await page.goto('/');
  const root = page.locator('html');
  const editor = page.getByLabel('Note content');
  await expect(editor).toBeVisible();
  const original = await editor.elementHandle();
  await expect(root).toHaveAttribute('data-pleiades-palette', 'pleiades');
  await page.keyboard.press('Control+,');
  await expect(button(page, 'Modern')).toHaveCount(0);
  await expect(page.locator('.app-brand')).toHaveText('Notes');
  await expect(page.locator('.theme-action,.app-brand img')).toHaveCount(0);
  await expect(root).toHaveAttribute('data-pleiades-palette', 'pleiades');
  await expect(root).toHaveAttribute('data-pleiades-density', 'comfortable');
  await expect(editor).toHaveCSS('font-size', '16px');
  await expect(page.locator('.notes-surface')).toHaveCSS('border-top-right-radius', '8px');
  await expect(page.getByRole('radio', { name: 'Ocean' })).toBeChecked();
  await button(page, 'Dark theme').click();
  await expect(root).toHaveAttribute('data-pleiades-theme', 'dark');
  await page.keyboard.press('Escape');
  expect(await original!.evaluate(el => el.isConnected)).toBe(true);
  await page.reload();
  await expect(root).toHaveAttribute('data-pleiades-palette', 'pleiades');
  await expect(root).toHaveAttribute('data-pleiades-theme', 'dark');
  await expect(page.locator('.folder-panel')).toHaveCSS('width', '215px');
  await expect(page.locator('.notes-panel')).toHaveCSS('width', '300px');
  await page.keyboard.press('Control+,');
  await expect(page.locator('.notes-surface')).toHaveCSS('box-shadow','none');
  await expect(editor).toHaveCSS('font-size', '16px');
  await expect(page.locator('.notes-surface')).toHaveCSS('border-top-right-radius', '8px');
  await expect(page.getByRole('radio', { name: 'Ocean' })).toBeChecked();
});

test('WebKitGTK reverse Tab stays in the confirmation dialog', async ({ page }) => {
  await page.goto('/');
  await openDeletion(page, 'Personal');
  const close = button(page, 'Close dialog');
  await close.focus();
  await close.dispatchEvent('keydown', { key: 'Unidentified', code: 'Tab', shiftKey: true, bubbles: true, cancelable: true });
  await expect(confirm(page)).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(close).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(folder(page, 'Personal')).toBeVisible();
});

test('cancel leaves the folder intact and move preserves all its notes after reload', async ({ page }) => {
  await page.goto('/');
  await folder(page, 'Personal').locator('.nav-item').click();
  await expect(page.locator('.note-card')).toHaveCount(2);
  const titles = await page.locator('.note-card-title').allTextContents();
  expect(titles).toHaveLength(2);
  await openDeletion(page, 'Personal');
  await expect(page.getByRole('combobox')).toHaveValue('quicknotes');
  await expect(page.locator('select option[value=personal]')).toHaveCount(0);
  await button(page, 'Cancel').click();
  await expect(folder(page, 'Personal')).toBeVisible();
  await folder(page, 'Personal').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete folder' }).click();
  await page.getByRole('combobox').selectOption('ideas');
  await confirm(page).click();
  await expect(page.locator('.list-heading h1')).toHaveText('All notes');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  await folder(page, 'Ideas').locator('.nav-item').click();
  await expect(folder(page, 'Personal')).toHaveCount(0);
  await expect(page.locator('.note-card')).toHaveCount(3);
  for (const title of titles) await expect(page.locator('.note-card-title').filter({ hasText: title })).toBeVisible();
});


test('deleting the original folder leaves the archived note in QuickNotes',async({page})=>{
 await page.goto('/');
 await folder(page,'Ideas').locator('.nav-item').click();
 await expect(page.locator('.note-card')).toHaveCount(1);
 await page.locator('.note-card').click({button:'right'});
 await page.getByRole('menuitem',{name:'Archive'}).click();
 await expect(page.locator('.note-card')).toHaveCount(0);
 await openDeletion(page,'Ideas');await confirm(page).click();
 await page.locator('.trash-nav').click();
 await expect(page.getByLabel('Note title')).toHaveText('New desk setup');
 await page.getByRole('button',{name:'Unarchive',exact:true}).click();
 await expect(page.locator('.editor-location')).toContainText('QuickNotes');
});
test('QuickNotes remains after every user-created folder is removed',async({page})=>{
 await page.goto('/');
 for(const name of ['Ideas','Personal','Notes']){
   await openDeletion(page,name);await confirm(page).click();
   await expect(page.locator('[data-folder-target]').getByText(name,{exact:true})).toHaveCount(0);
 }
 await page.reload();
 await expect(page.locator('[data-folder-target]')).toHaveCount(1);
 await expect(page.locator('[data-folder-target]')).toContainText('QuickNotes4');
});
test('compact view exposes folder deletion through the list menu', async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 480 });
  await page.goto('/');
  await button(page, 'Browse folders').click();
  await page.getByRole('menuitem', { name: 'Ideas' }).click();
  await button(page, 'Sort and choose list').click();
  await page.getByRole('menuitem', { name: 'Delete folder' }).click();
  await confirm(page).click();
  await expect(page.locator('.list-heading h1')).toHaveText('All notes');
});

test('folder icons follow the folder through creation and rename and are cleared on deletion', async ({ page }) => {
  await page.goto('/');
  await button(page, 'Add folder').click();
  const dialog = page.getByRole('dialog');
  const choice = (name: string) => dialog.getByRole('radio', { name, exact: true });
  await dialog.locator('summary').click();
  await expect(choice('Default')).toBeChecked();
  await expect(dialog.getByRole('radio')).toHaveCount(32);
  await page.getByLabel('Folder name').fill('Road trip');
  await choice('Travel').check();
  await button(page, 'Create folder').click();
  await expect(folder(page, 'Road trip').locator('.lucide-plane')).toBeVisible();
  await page.keyboard.press('Control+n');
  await expect(page.locator('.editor-location .lucide-plane')).toBeVisible();
  await expect(page.locator('.card-folder .lucide-plane')).toBeVisible();
  await folder(page, 'Road trip').click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Edit folder' }).click();
  await dialog.locator('summary').click();
  await expect(choice('Travel')).toBeChecked();
  await page.getByLabel('Folder name').fill('Summer trip');
  await button(page, 'Save').click();
  await expect(folder(page, 'Summer trip').locator('.lucide-plane')).toBeVisible();
  await page.reload();
  await expect(folder(page, 'Summer trip').locator('.lucide-plane')).toBeVisible();
  await page.locator('.note-card').first().click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Move to folder…' }).click();
  await expect(button(page, 'Summer trip').locator('.lucide-plane')).toBeVisible();
  await page.keyboard.press('Escape');
  await openDeletion(page, 'Summer trip');
  await confirm(page).click();
  await expect(folder(page, 'Summer trip')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('notes.preferences.v2')!).folderIcons)).toEqual({});
});

test('change, cancel and reset QuickNotes icon without opening it or changing the editor', async ({ page }) => {
  await page.addInitScript(() => {
    const key = 'notes.preferences.v2';
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({folderIcons: {quicknotes: 'unknown'}}));
  });
  await page.goto('/');
  const quick = folder(page, 'QuickNotes');
  const editor = await page.getByLabel('Note content').elementHandle();
  const change = async () => {
    await quick.hover();
    await button(page, 'Folder actions for QuickNotes').click();
    await page.getByRole('menuitem', {name:'Change icon'}).click();
  };
  const choice = (name: string) => page.getByRole('radio', { name, exact: true });
  await expect(quick.locator('.lucide-folder')).toBeVisible();
  await change();
  await expect(choice('Default')).toBeFocused();
  await page.keyboard.press('ArrowRight');
  await expect(choice('Open folder')).toBeChecked();
  await expect(page.locator('.folder-icon-preview .lucide-folder-open')).toBeVisible();
  await button(page, 'Cancel').click();
  await expect(quick.locator('.lucide-folder')).toBeVisible();
  await change();
  await choice('Star').check();
  await button(page, 'Save').click();
  await expect(quick.locator('.lucide-star')).toBeVisible();
  await expect(page.locator('.list-heading h1')).toHaveText('All notes');
  expect(await editor!.evaluate((el) => el.isConnected)).toBe(true);
  await page.reload();
  await expect(quick.locator('.lucide-star')).toBeVisible();
  await change();
  await expect(choice('Star')).toBeFocused();
  await choice('Default').check();
  await button(page, 'Save').click();
  await expect(quick.locator('.lucide-folder')).toBeVisible();
  await page.reload();
  await expect(quick.locator('.lucide-folder')).toBeVisible();
});

test('compact list changes the icon in the folder browser, cards and editor', async ({ page }) => {
  await page.setViewportSize({width: 720, height: 480});
  await page.goto('/');
  await button(page, 'Browse folders').click();
  await page.getByRole('menuitem', {name: 'Ideas'}).click();
  await button(page, 'Sort and choose list').click();
  await page.getByRole('menuitem', {name: 'Change icon'}).click();
  await page.getByRole('radio', {name: 'Ideas', exact: true}).check();
  await button(page, 'Save').click();
  await expect(page.locator('.card-folder .lucide-lightbulb')).toBeVisible();
  await expect(page.locator('.editor-location .lucide-lightbulb')).toBeVisible();
  await button(page, 'Browse folders').click();
  await expect(page.locator('.browse-dropdown [data-folder-target=ideas] .lucide-lightbulb')).toBeVisible();
});
