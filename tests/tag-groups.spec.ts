import { test, expect, type Page } from './fixture';

const menuItem = (page: Page, name: string) => page.getByRole('menuitem', {name, exact: true}).and(page.locator(':not([data-hint-tag^="builtin:"])'));
const groupPicker = (page: Page) => page.getByRole('combobox', {name: 'Tag group'});
const saveTag = async (page: Page) => {
  await page.getByRole('dialog').getByRole('button', {name: 'Save', exact: true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
};

async function addTag(page: Page, name: string, group?: string, create = false) {
  await page.getByRole('button', {name: 'Add tag', exact: true}).click();
  await page.getByLabel('Tag name').fill(name);
  if (create && group) {
    await groupPicker(page).selectOption({label: '+ New group…'});
    await page.getByLabel('Group name').fill(group);
  } else if (group) {
    await groupPicker(page).selectOption({ label: group });
  }
  await saveTag(page);
}

test.beforeEach(async ({page}) => {
  await page.goto('/');
  await expect(page.getByLabel('Note title')).toBeVisible();
});

test('create, reuse and change a group without losing existing tags or filters', async ({page}) => {
  await addTag(page, 'Read');
  await addTag(page, 'Todo', 'Tiến độ', true);
  await addTag(page, 'Doing', 'Tiến độ');
  await addTag(page, 'Done', '  TIẾN ĐỘ  ', true);
  await page.reload();
  const list = page.locator('.tag-list');
  await expect(list.locator('.tag-group-heading').filter({hasNotText:'Notes ·'})).toHaveText(['Tiến độ', 'Ungrouped']);
  await expect(list.locator('.folder-row .nav-item:not([data-hint-tag^="builtin:"]) span')).toHaveText(['Todo', 'Doing', 'Done', 'Read']);
  const section = list.getByRole('button', {name:'Tiến độ', exact:true});
  await list.getByText('Doing', {exact:true}).click();
  await section.click();
  await expect(section).toHaveAttribute('aria-expanded', 'false');
  await expect(list.getByText('Doing', {exact:true})).toHaveCount(0);
  await expect(list.getByText('Read', {exact:true})).toBeVisible();
  await section.click();
  await expect(list.locator('[aria-pressed=true]')).toContainText('Doing');
  await list.getByText('Doing', {exact:true}).click();
  await list.getByText('Read', {exact:true}).click({button:'right'});
  await menuItem(page, 'Edit tag').click();
  await groupPicker(page).selectOption({label:'Tiến độ'});
  await saveTag(page);
  await expect(list.locator('.tag-group-heading').filter({hasNotText:'Notes ·'})).toHaveText(['Tiến độ']);
  await list.getByText('Read', {exact:true}).click({button:'right'});
  await menuItem(page, 'Edit tag').click();
  await groupPicker(page).selectOption({label:'Ungrouped'});
  await saveTag(page);
  await page.reload();
  await expect(list.locator('.tag-group-heading').filter({hasNotText:'Notes ·'})).toHaveText(['Tiến độ', 'Ungrouped']);
  await page.keyboard.press('Control+Shift+p');
  await page.getByRole('option',{name:'Advanced search'}).click();
  await expect(page.getByRole('dialog').locator('.tag-group-heading').filter({hasNotText:'Notes ·'})).toHaveText(['Tiến độ', 'Ungrouped']);
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:720,height:480});
  await page.getByRole('button', {name:'Browse folders'}).click();
  await expect(page.locator('.browse-dropdown .tag-group-heading').filter({hasNotText:'Notes ·'})).toHaveText(['Tiến độ', 'Ungrouped']);
});

test('left click offers same-group replacements, skips assigned tags and preserves order', async ({page}) => {
  await addTag(page, 'High', 'Priority', true);
  await addTag(page, 'Todo', 'Status', true);
  await addTag(page, 'Unsorted');
  await addTag(page, 'Doing', 'Status');
  await addTag(page, 'Low', 'Priority');
  const editor = page.locator('.note-tags');
  const chips = editor.locator('[data-hint-tag]:not([data-hint-tag^="builtin:"])');
  for (const name of ['Todo','High']) {
    await page.locator('.editor-meta').getByLabel('Assign tags').click();
    await expect(page.locator('.action-menu .tag-group-heading').filter({hasNotText:'Notes ·'})).toHaveText(['Assigned','Priority','Status','Ungrouped']);
    await menuItem(page, name).click();
    await expect(chips.last()).toHaveText(name);
    await page.keyboard.press('Escape');
  }
  await chips.first().click();
  await expect(page.locator('.action-menu').getByRole('menuitem')).toHaveText(['Doing','Other groups','New tag…']);
  await menuItem(page, 'Doing').click();
  await expect(chips).toHaveText(['Doing','High']);
  await page.locator('.card-tag').filter({hasText:'Doing'}).click();
  await menuItem(page, 'Other groups').click();
  await expect(menuItem(page, 'High')).toHaveCount(0);
  await expect(menuItem(page, 'Unsorted')).toBeVisible();
  await menuItem(page, 'Low').click();
  await expect(chips).toHaveText(['Low','High']);
  await chips.first().click();
  await expect(menuItem(page, 'High')).toHaveCount(0);
  await menuItem(page, 'New tag…').click();
  await expect(groupPicker(page).locator('option:checked')).toHaveText('Priority');
  await page.getByLabel('Tag name').fill('Medium');
  await saveTag(page);
  await expect(chips).toHaveText(['Medium','High']);
  await page.reload();
  await expect(chips).toHaveText(['Medium','High']);
  await chips.first().click();
  await expect(menuItem(page, 'Low')).toBeVisible();
  await page.keyboard.press('Escape');
  await chips.first().click({button:'right'});
  await menuItem(page, 'Replace tag').click();
  await expect(menuItem(page, 'Doing')).toBeVisible();
  await menuItem(page, 'High').click();
  await expect(chips).toHaveText(['High']);
});

test('empty and cancelled group names create no tags or orphan groups', async ({page}) => {
  await page.getByRole('button',{name:'Add tag',exact:true}).click();
  await page.getByLabel('Tag name').fill('Hidden');
  await groupPicker(page).selectOption({label:'+ New group…'});
  await page.getByLabel('Group name').fill('   ');
  await page.getByRole('dialog').getByRole('button',{name:'Save'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByLabel('Group name').fill('Cancelled');
  await page.keyboard.press('Escape');
  await addTag(page, 'Only', 'Temporary', true);
  await page.locator('.tag-list').getByText('Only',{exact:true}).click({button:'right'});
  await menuItem(page, 'Delete tag').click();
  await page.getByRole('button',{name:'Delete tag',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.tag-list .folder-row')).toHaveCount(4);
  await expect(page.locator('.tag-list .tag-group-heading')).toHaveCount(3);
  await page.reload();
  await expect(page.getByLabel('Note title')).toBeVisible();
  await expect(page.locator('.tag-list .folder-row')).toHaveCount(4);
  await page.getByRole('button',{name:'Add tag',exact:true}).click();
  await expect(groupPicker(page).locator('option')).toHaveText(['Ungrouped','+ New group…']);
});

async function typedGroup(page: Page, name: string, group: string, kind: 'dynamic' | 'temporal') {
  await page.getByRole('button', { name: 'Add tag', exact: true }).click();
  await page.getByLabel('Tag name').fill(name);
  await groupPicker(page).selectOption({ label: '+ New group…' });
  await page.getByLabel('Group name').fill(group);
  await page.getByLabel('Group type').selectOption(kind);
  await saveTag(page);
}

async function assign(page: Page, name: string) {
  await page.locator('.editor-meta').getByLabel('Assign tags').click();
  await menuItem(page, name).click();
}

test('dynamic state order, exclusive assignment and cycling work in both views', async ({ page }) => {
  await typedGroup(page, 'Draft', 'Progress', 'dynamic');
  await addTag(page, 'Done', 'Progress');
  await addTag(page, 'Doing', 'Progress');
  const list = page.locator('.tag-list');
  await list.getByText('Doing', { exact: true }).click({ button: 'right' });
  await menuItem(page, 'Edit tag').click();
  await page.getByLabel('State position').selectOption({ label: '2' });
  await page.getByLabel('Repeat after the last state').check();
  await saveTag(page);
  await expect(list.locator('.folder-row .nav-item:not([data-hint-tag^="builtin:"]) span')).toHaveText(['Draft', 'Doing', 'Done']);
  await assign(page, 'Draft');
  const editor = page.locator('.note-tags');
  await editor.getByRole('button', { name: 'Next state · Doing' }).click();
  await expect(editor.locator('[data-hint-tag]:not([data-hint-tag^="builtin:"])')).toHaveText(['Doing']);
  await page.locator('.card-tags').filter({hasText:'Doing'}).getByRole('button', { name: 'Next state · Done' }).click();
  await editor.getByRole('button', { name: 'Next state · Draft' }).click();
  await expect(editor.locator('[data-hint-tag]:not([data-hint-tag^="builtin:"])')).toHaveText(['Draft']);
  await assign(page, 'Done');
  await expect(editor.locator('[data-hint-tag]:not([data-hint-tag^="builtin:"])')).toHaveText(['Done']);
  await page.reload();
  await editor.getByText('Done', { exact: true }).click();
  await menuItem(page, 'Doing').click();
  await expect(editor.locator('[data-hint-tag]:not([data-hint-tag^="builtin:"])')).toHaveText(['Doing']);
});

test('countdown follows a linked state, persists and can switch to an absolute date', async ({ page }) => {
  await typedGroup(page, 'Doing', 'Progress', 'dynamic');
  await addTag(page, 'Done', 'Progress');
  await page.locator('.tag-list').getByText('Doing',{exact:true}).click({button:'right'});
  await menuItem(page,'Edit tag').click();
  await page.getByLabel('Repeat after the last state').check();
  await page.getByLabel('Sprint Count · Count repeats').check();
  await expect(page.getByLabel('Restart at')).toHaveValue(await page.locator('.tag-list [data-hint-tag]').filter({hasText:'Doing'}).getAttribute('data-hint-tag') ?? '');
  await saveTag(page);
  await typedGroup(page, 'Due', 'Time', 'temporal');
  await assign(page, 'Doing');
  await assign(page, 'Due');
  await page.getByRole('button', { name: 'Duration', exact: true }).click();
  await page.getByLabel('Duration from now').fill('2h');
  await page.getByLabel('Complete when').selectOption({ label: 'Progress · Done' });
  await saveTag(page);
  const editor = page.locator('.note-tags');
  await expect(editor).toContainText('Due · 2h left');
  await page.reload();
  await editor.getByRole('button', { name: 'Next state · Done' }).click();
  await expect(editor).toContainText('Due · On time');
  await editor.getByRole('button', { name: 'Next state · Doing' }).click();
  await expect(editor).toContainText('Due · 2h left');
  await expect(editor).toContainText('Doing ↻ 1');
  await editor.getByText('Due · 2h left').click();
  await page.getByLabel('Due date and time').fill('2021-01-01T10:00');
  await page.getByRole('dialog').getByLabel('Display').selectOption('deadline');
  await saveTag(page);
  await expect(editor).toContainText('Due · Overdue');
  await page.keyboard.press('Control+Shift+p');
  await page.getByRole('option',{name:'Advanced search'}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Deadline', exact: true }).selectOption('overdue');
  await dialog.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(page.locator('.note-card')).toHaveCount(1);
  await expect(editor).toContainText('Due · Overdue');
});

test('switching a legacy group with conflicting tags preserves the note', async ({ page }) => {
  await addTag(page, 'Alpha', 'Status', true);
  await addTag(page, 'Beta', 'Status');
  await assign(page, 'Alpha');
  await assign(page, 'Beta');
  await page.locator('.tag-list').getByText('Alpha').click({ button: 'right' });
  await menuItem(page, 'Edit tag').click();
  await page.getByLabel('Group type').selectOption('dynamic');
  await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.locator('.toast')).toContainText('Keep just one tag');
  await page.reload();
  await expect(page.locator('.note-tags [data-hint-tag]:not([data-hint-tag^="builtin:"])')).toHaveText(['Alpha', 'Beta']);
});

test('inline temporal creation is atomic and dates can be marked complete manually', async ({ page }) => {
  const editor = page.locator('.note-tags');
  const dialog = page.getByRole('dialog');
  for (const cancel of [true, false]) {
    await page.locator('.editor-meta').getByLabel('Assign tags').click();
    await menuItem(page, 'New tag…').click();
    await page.getByLabel('Tag name').fill('Publish');
    await groupPicker(page).selectOption({ label: '+ New group…' });
    await page.getByLabel('Group name').fill('Dates');
    await page.getByLabel('Group type').selectOption('temporal');
    await dialog.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(dialog.getByLabel('Due date and time')).toBeVisible();
    if (cancel) {
      await page.keyboard.press('Escape');
      await expect(page.locator('.tag-list')).not.toContainText('Publish');
    }
  }
  await dialog.getByLabel('Due date and time').fill('2099-03-14T10:00');
  await saveTag(page);
  await editor.getByText('Publish · 2099-03-14 10:00').click();
  await dialog.getByRole('checkbox', { name: 'Completed' }).check();
  await saveTag(page);
  await expect(editor).toContainText('Publish · On time');
  await page.reload();
  await expect(editor).toContainText('Publish · On time');
});

test('an open note counts down and turns overdue without a save or reload', async ({ page }) => {
  await page.clock.install();
  await page.evaluate(() => {
    const key = 'notes.demo.v3';
    const data = JSON.parse(localStorage.getItem(key)!);
    data.tags = [{ id: 'due', name: 'Review', color: 1, group: 'Time' }];
    data.tagGroups = [{ key: 'time', kind: 'temporal', order: ['due'], cycle: false }];
    for (const note of data.notes) {
      note.tagIds = ['due'];
      note.deadlines = { due: { mode: 'countdown', dueAt: Date.now() + 45_000 } };
    }
    localStorage.setItem(key, JSON.stringify(data));
  });
  await page.reload();
  const chip = page.locator('.note-tags [data-hint-tag="due"]');
  await expect(chip).toContainText('s left');
  await page.clock.fastForward(50_000);
  await expect(chip).toContainText('Overdue');
});
