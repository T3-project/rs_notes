import { test, expect, type Page } from './fixture';

const menuItem = (page: Page, name: string) => page.getByRole('menuitem', {name, exact: true});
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
  await expect(list.locator('.tag-group-heading')).toHaveText(['Tiến độ', 'Ungrouped']);
  await expect(list.locator('.folder-row .nav-item span')).toHaveText(['Todo', 'Doing', 'Done', 'Read']);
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
  await expect(list.locator('.tag-group-heading')).toHaveText(['Tiến độ']);
  await list.getByText('Read', {exact:true}).click({button:'right'});
  await menuItem(page, 'Edit tag').click();
  await groupPicker(page).selectOption({label:'Ungrouped'});
  await saveTag(page);
  await page.reload();
  await expect(list.locator('.tag-group-heading')).toHaveText(['Tiến độ', 'Ungrouped']);
  await page.keyboard.press('Control+Shift+p');
  await expect(page.getByRole('dialog').locator('.tag-group-heading')).toHaveText(['Tiến độ', 'Ungrouped']);
  await page.keyboard.press('Escape');
  await page.setViewportSize({width:720,height:480});
  await page.getByRole('button', {name:'Browse folders'}).click();
  await expect(page.locator('.browse-dropdown .tag-group-heading')).toHaveText(['Tiến độ', 'Ungrouped']);
});

test('left click offers same-group replacements, skips assigned tags and preserves order', async ({page}) => {
  await addTag(page, 'High', 'Priority', true);
  await addTag(page, 'Todo', 'Status', true);
  await addTag(page, 'Unsorted');
  await addTag(page, 'Doing', 'Status');
  await addTag(page, 'Low', 'Priority');
  const editor = page.locator('.note-tags');
  const chips = editor.locator('[data-hint-tag]');
  for (const name of ['Todo','High']) {
    await editor.getByLabel('Assign tags').click();
    await expect(page.locator('.action-menu .tag-group-heading')).toHaveText(['Priority', 'Status', 'Ungrouped']);
    await menuItem(page, name).click();
    await expect(chips.last()).toHaveText(name);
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
  await expect(page.locator('.tag-list .folder-row')).toHaveCount(0);
  await expect(page.locator('.tag-list .tag-group-heading')).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('Note title')).toBeVisible();
  await expect(page.locator('.tag-list .folder-row')).toHaveCount(0);
  await page.getByRole('button',{name:'Add tag',exact:true}).click();
  await expect(groupPicker(page).locator('option')).toHaveText(['Ungrouped','+ New group…']);
});
