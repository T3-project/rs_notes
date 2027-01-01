import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page, count=4) {
  await page.addInitScript(size => {
    const key = 'notes.demo.v3';
    if (localStorage.getItem(key)) return;
    const notes = Array.from({length:size}, (_,i) => ({
      id:i ? 'id'+i : 'welcome', title:i ? 'Target '+i : 'Source',
      folderId: i===2 ? 'other' : 'test', tagIds:i===0?['red','blue']:i===1?['red']:i===2?['blue']:[],
      createdAt:new Date(2026,0,3,0,5).toISOString(), updatedAt:new Date(2026,5,3).toISOString(),
      plainText:'', pinned:false, archivedAt:null, revision:1,
      content:{type:'doc',content:[{type:'paragraph',content:i ? [{type:'text',text:'Secret body '+i}] :
        [{type:'noteLink',attrs:{id:'id'+(size-1),label:'Last'}},{type:'noteLink',attrs:{id:'id2',label:'Across'}}]}]},
    }));
    localStorage.setItem(key,JSON.stringify({
      version:1,folders:[{id:'quicknotes',name:'QuickNotes',description:'Ideas to file later'},{id:'test',name:'Test',description:'Notes about tests'},{id:'other',name:'Khác',description:'Other projects'}],
      tags:[{id:'red',name:'Alpha',description:'First round',color:0},{id:'blue',name:'Bravo',description:'Second round',color:5}],notes,
    }));
  },count);
  await page.goto('/');
  await expect(page.getByLabel('Note title')).toHaveText('Source');
}

const cards = (page:Page) => page.locator('.note-card');
const heading = (page:Page) => page.locator('.list-heading h1');
const tag = (page:Page,name:string) => page.locator('.tag-list .nav-item').filter({hasText:name});

test('library tooltip follows sidebar icons and keyboard focus, then dismisses without filtering', async ({ page }) => {
  await seed(page);
  const tip = page.getByRole('tooltip');
  const folder = page.locator('[data-folder-target=other]');
  const red = tag(page, 'Alpha');
  await folder.locator('svg').hover();
  await expect(tip).toHaveText('Other projects');
  await expect(folder).toHaveAttribute('aria-describedby', 'library-tooltip');
  await red.locator('svg').hover();
  await expect(tip).toHaveText('First round');
  await expect(folder).not.toHaveAttribute('aria-describedby');
  await page.keyboard.press('Escape');
  await expect(tip).toHaveCount(0);
  await expect(red).not.toHaveAttribute('aria-describedby');
  await page.mouse.move(1, 1);
  await red.focus();
  await expect(tip).toHaveText('First round');
  await expect(red).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(tip).toHaveCount(0);
  await expect(cards(page)).toHaveCount(4);
  await folder.click();
  await heading(page).hover();
  await expect(tip).toHaveText('Other projects');
  await page.locator('.search-field input').fill('Target');
  await page.locator('.matches small bdi').first().hover();
  await expect(tip).toHaveText('Other projects');
});

test('card tooltip keeps selection and drag working and keeps custom descriptions in Archive', async ({ page }) => {
  await seed(page);
  const tip = page.getByRole('tooltip');
  const folder = page.locator('.note-group').nth(2).locator('.card-folder');
  await folder.hover();
  await expect(tip).toHaveText('Other projects');
  await folder.click();
  await expect(tip).toHaveCount(0);
  await expect(page.getByLabel('Note title')).toHaveText('Target 2');
  await expect(cards(page).nth(2)).toBeFocused();
  const archive = page.locator('.trash-nav');
  await folder.dragTo(archive);
  await expect(archive).toContainText('1');
  await archive.click();
  await expect(cards(page)).toHaveCount(1);
  await page.locator('.card-tag[data-hint-tag="blue"]').hover();
  await expect(tip).toHaveText('Second round');
  await page.locator('.editor-location').hover();
  await expect(tip).toHaveText('Other projects');
  await page.getByLabel('Note title').hover();
  await expect(tip).toHaveCount(0);
});

test('library tooltip wraps a Vietnamese description at zoom and clears on scroll', async ({ page }) => {
  await seed(page, 35);
  const name = 'Tài liệu hướng dẫn cho dự án ' + 'rấtdài'.repeat(12);
  await page.evaluate((name) => {
    const db = JSON.parse(localStorage.getItem('notes.demo.v3')!);
    db.folders[1].description = name;
    localStorage.setItem('notes.demo.v3', JSON.stringify(db));
    localStorage.setItem('notes.language.v2', 'vi');
    localStorage.setItem('notes.preferences.v2', JSON.stringify({zoom: 1.25, language: 'vi', folderIcons: {test: 'travel'}}));
  }, name);
  await page.reload();
  const tip = page.getByRole('tooltip');
  const row = page.locator('.note-group').first();
  await expect.poll(() => page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--p-css-zoom').trim()
  )).toBe('1.25');
  // Reproduce the last queued scroll event arriving after the pointer settles.
  await row.locator('.card-folder').evaluate(el => {
    el.addEventListener('pointerover', () => el.closest('.notes-scroll')!.dispatchEvent(new Event('scroll')), { once: true });
  });
  await row.locator('.card-folder').hover();
  await expect(tip).toHaveText(name);
  await expect(tip).toBeInViewport({ratio: 1});
  expect(await tip.evaluate(el => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true);
  await page.locator('.notes-scroll').evaluate(el => { el.scrollTop = 600; });
  await expect(tip).toHaveCount(0);
  await page.locator('.note-tags button').filter({hasText: 'Alpha'}).hover();
  await expect(tip).toHaveText('First round');
});

test('tag and folder tooltips work in assignment, search and compact browse menus', async ({ page }) => {
  await seed(page);
  const tip = page.getByRole('tooltip');
  await page.locator('.editor-meta').getByLabel('Assign tags').click();
  await page.getByRole('menuitem', {name: 'Bravo'}).hover();
  await expect(tip).toHaveText('Second round');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+p');
  await page.getByRole('option',{name:'Advanced search'}).click();
  await page.getByRole('dialog').getByRole('button', {name: 'Alpha'}).hover();
  await expect(tip).toHaveText('First round');
  await page.keyboard.press('Escape');
  await page.setViewportSize({width: 720, height: 480});
  await page.getByRole('button', {name: 'Browse folders'}).click();
  await page.getByRole('menuitem', {name: 'QuickNotes'}).hover();
  await expect(tip).toHaveText('Ideas to file later');
  const blue = page.getByRole('menuitemcheckbox', {name: 'Bravo'});
  await blue.hover();
  await expect(tip).toHaveText('Second round');
  await expect(tip).toBeInViewport({ratio: 1});
  await blue.click();
  await expect(tip).toHaveCount(0);
  await expect(cards(page)).toHaveCount(2);
});

test('folder descriptions are editable, optional and separate from the folder name and icon', async ({ page }) => {
  await seed(page);
  const tip = page.getByRole('tooltip');
  const dialog = page.getByRole('dialog');
  await page.getByRole('button', {name: 'Add folder', exact:true}).click();
  await dialog.getByLabel('Folder name').fill('Planning');
  const description = 'Ghi lại ý tưởng\nTrước buổi họp <tháng 3>';
  await dialog.getByLabel('Description').fill(description);
  await dialog.locator('summary').click();
  await dialog.getByRole('radio', {name:'Travel'}).check();
  await dialog.getByRole('button', {name:'Create folder'}).click();
  const folder = page.locator('.folder-row .nav-item').filter({hasText:'Planning'});
  await folder.hover();
  await expect(tip).toHaveText(description);
  await expect(tip.locator('svg')).toHaveCount(0);
  await expect(tip).toHaveCSS('white-space','pre-line');
  await page.reload();
  await folder.click({button:'right'});
  await page.getByRole('menuitem', {name:'Edit folder'}).click();
  await expect(dialog.getByLabel('Description')).toHaveValue(description);
  await dialog.getByLabel('Description').fill('  ');
  await dialog.getByRole('button', {name:'Save', exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await folder.locator('.lucide-plane').hover();
  await page.waitForTimeout(550);
  await expect(tip).toHaveCount(0);
  const quick = page.locator('[data-folder-target=quicknotes]');
  await quick.click({button:'right'});
  await page.getByRole('menuitem', {name:'Edit folder'}).click();
  await expect(dialog.getByLabel('Folder name')).toBeDisabled();
  await dialog.getByLabel('Description').fill('Save temporary ideas here');
  await dialog.getByRole('button', {name:'Save', exact:true}).click();
  await expect(dialog).toHaveCount(0);
  await quick.hover();
  await expect(tip).toHaveText('Save temporary ideas here');
});

test('custom tag descriptions can be edited and removed without changing the group or assigned notes', async ({page}) => {
  await seed(page);
  const dialog = page.getByRole('dialog');
  const editor = page.locator('.note-tags');
  await page.locator('.editor-meta').getByLabel('Assign tags').click();
  await page.getByRole('menuitem', {name:'New tag…'}).click();
  await dialog.getByLabel('Tag name').fill('Draft');
  await dialog.getByLabel('Tag group').selectOption({label:'+ New group…'});
  await dialog.getByLabel('Group name').fill('Status');
  await dialog.getByLabel('Description').fill('Needs the first review');
  const save = dialog.getByRole('button', {name:'Save', exact:true});
  await save.click();
  const chip = editor.getByText('Draft', {exact:true});
  const tip = page.getByRole('tooltip');
  await chip.hover();
  await expect(tip).toHaveText('Needs the first review');
  await page.reload();
  await chip.click({button:'right'});
  await page.getByRole('menuitem', {name:'Edit tag'}).click();
  await expect(dialog.getByLabel('Description')).toHaveValue('Needs the first review');
  await dialog.getByLabel('Description').fill('Xin ý kiến từ nhóm');
  await save.click();
  await expect(dialog).toHaveCount(0);
  await tag(page,'Draft').and(page.locator(':not([data-hint-tag^="builtin:"])')).hover();
  await expect(tip).toHaveText('Xin ý kiến từ nhóm');
  await chip.click({button:'right'});
  await page.getByRole('menuitem', {name:'Edit tag'}).click();
  await dialog.getByLabel('Description').clear();
  await save.click();
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.tag-list .tag-group-heading').first()).toHaveText('Status');
  await chip.hover();
  await page.waitForTimeout(550);
  await expect(tip).toHaveCount(0);
  await expect(editor.locator('[data-hint-tag]:not([data-hint-tag^="builtin:"])')).toHaveText(['Alpha','Bravo','Draft']);
});

for (const count of [149,150,151,1000]) test('link reveals its current folder and target among '+count, async ({page})=>{
  await seed(page,count);
  await page.locator('[data-note-id]').first().click();
  await expect(heading(page)).toHaveText('Test');
  await expect(page.locator('.folder-row [aria-current]')).toContainText('Test');
  await expect(page.locator('.note-card[aria-current]')).toBeInViewport();
  await expect(page.getByLabel('Note title')).toHaveText('Target '+(count-1));
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(page.getByLabel('Note title')).toHaveText('Source');
  await page.keyboard.press('Alt+ArrowRight');
  await expect(heading(page)).toHaveText('Test');
  await page.keyboard.press('Alt+ArrowLeft');
  await page.locator('[data-note-id]').last().click();
  await expect(heading(page)).toHaveText('Khác');
  await expect(cards(page)).toHaveCount(1);
});

test('narrow link opens the editor, path search reaches other folders',async ({page})=>{
  await seed(page,30);
  await page.setViewportSize({width:650,height:600});
  await page.locator('[data-note-id]').first().click();
  await expect(page.getByLabel('Note title')).toHaveText('Target 29');
  await expect(page.getByLabel('Note title')).toBeVisible();
  const editor = page.getByLabel('Note content');
  await editor.click();
  await editor.press('Control+End');
  await page.keyboard.insertText(' [[');
  await page.locator('.suggestions').getByText('Show more').click();
  await expect(page.locator('.suggestions')).toContainText('Khác / Target 2');
  await page.keyboard.insertText('khac / target');
  await page.locator('.suggestions').getByText('Khác / Target 2').click();
  await expect(page.locator('[data-note-id=id2]')).toHaveCount(1);
});

test('tag intersection highlights without checkmarks, creation and both search modes share scope',async ({page})=>{
  await seed(page);
  const red = tag(page,'Alpha'), blue = tag(page,'Bravo');
  await red.click();
  await expect(cards(page)).toHaveCount(2);
  await blue.click();
  await expect(red).toHaveAttribute('aria-pressed','true');
  await expect(blue).toHaveAttribute('aria-pressed','true');
  await expect(blue.locator('.lucide-tag')).toBeVisible();
  await expect(blue.locator('.lucide-check')).toHaveCount(0);
  await expect(heading(page)).toHaveText('All notes');
  await expect(page.locator('.filter-strip button')).toHaveText(['Alpha', 'Bravo', 'Clear filters']);
  const color = await blue.locator('svg').evaluate((el) => getComputedStyle(el).color);
  for (const selector of ['.note-tags button', '.card-tag']) {
    await expect(page.locator(selector).filter({hasText:'Bravo'}).locator('.lucide-tag')).toHaveCSS('color', color);
  }
  await page.locator('.editor-meta').getByLabel('Assign tags').click();
  await expect(page.getByRole('menuitem',{name:'Bravo'}).locator('.lucide-tag')).toHaveCSS('color', color);
  await page.keyboard.press('Escape');
  await expect(cards(page)).toHaveCount(1);
  await red.click();
  await expect(cards(page)).toHaveCount(2);
  await blue.click();
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).first().locator('time')).toHaveText('00:05 03/01/26');
  await expect(page.locator('.card-preview')).toHaveCount(0);
  await expect(page.locator('.card-folder').first()).toHaveText('');
  await expect(cards(page).first()).toHaveAccessibleDescription('Test');
  await red.click();
  await blue.click();
  await page.keyboard.press('Control+n');
  await expect(page.locator('.editor-location').getByText('QuickNotes')).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.locator('.note-tags')).toContainText('Alpha');
  await expect(page.locator('.note-tags')).toContainText('Bravo');
  await page.keyboard.press('Control+n');
  await expect(page.getByLabel('Note title')).toBeFocused();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.getByLabel('Note title')).toHaveText('');
  await page.locator('.search-field input').fill('Target');
  await expect(page.locator('.matches')).toContainText('No notes found');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+p');
  await page.getByRole('option',{name:'Advanced search'}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Reset').click();
  await dialog.getByLabel('Keywords').fill('Secret');
  await dialog.getByRole('combobox',{name:'Match',exact:true}).selectOption('body');
  await dialog.getByLabel('Created from').fill('2026-01-03');
  await dialog.getByLabel('Created to').fill('2026-01-03');
  await dialog.getByRole('button',{name:'Search',exact:true}).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.locator('.filter-strip')).toContainText('Clear filters');
  await expect(cards(page).locator('.note-card-title')).toHaveText(['Target 1', 'Target 2', 'Target 3']);
  await expect(cards(page).first()).not.toContainText('Secret');
  await cards(page).first().click();
  await expect(page.getByLabel('Note content', {exact:true})).toHaveText('Secret body 1');
});


test('failed deletion keeps the note available for retry',async({page})=>{
 await seed(page);await cards(page).last().click({button:'right'});
 await page.getByRole('menuitem',{name:'Delete permanently'}).click();
 const dialog=page.getByRole('dialog');await expect(dialog).toContainText('Broken links · 1');
 await failNextWrite(page);const confirm=dialog.getByRole('button',{name:'Delete permanently'});
 await confirm.click();await expect(page.locator('.toast')).toContainText('disk full');
 await expect(cards(page)).toHaveCount(4);await confirm.click();await expect(cards(page)).toHaveCount(3);
 await page.reload();await expect(cards(page)).toHaveCount(3);
});
async function failNextWrite(page:Page) {
  await page.evaluate(()=>{
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key,value) {
      if (key === 'notes.demo.v3') {
        Storage.prototype.setItem = save;
        throw new Error('disk full');
      }
      save.call(this,key,value);
    };
  });
}


test('failed drop shows no success or undo action',async({page})=>{
 await seed(page);await failNextWrite(page);
 const dest=page.locator('[data-folder-target=other]');
 await cards(page).first().dragTo(dest);
 await expect(page.locator('.toast')).toContainText('disk full');
 await expect(page.locator('.toast-action')).toHaveCount(0);
 await expect(page.locator('.editor-location')).toContainText('Test');
});
test('folder icon precedes title and tags follow time on a narrow card even with old preview preferences', async ({page}) => {
  await seed(page);
  await page.evaluate(() => {
    const db = JSON.parse(localStorage.getItem('notes.demo.v3')!);
    db.folders[1].name = 'Dự án có tên thư mục rất dài';
    db.tags[0].name = 'Một thẻ quan trọng có tên rất dài';
    db.notes[0].preview = 'Hidden note excerpt';
    localStorage.setItem('notes.demo.v3', JSON.stringify(db));
    localStorage.setItem('notes.preferences.v2', JSON.stringify({
      display: {preview: true, folder: true, tags: true, date: true},
      columnWidths: {notesWidth: 200},
    }));
  });
  await page.reload();
  const row = page.locator('.note-group').first();
  await expect(row.locator('.card-folder svg')).toBeVisible();
  await expect(row.locator('.card-tag')).toHaveCount(1);
  await expect(row.locator('.tag-overflow')).toHaveText('+1');
  await expect(row.locator('.note-card')).toHaveAccessibleDescription('Dự án có tên thư mục rất dài');
  const shortTag = page.locator('.note-group').nth(2).locator('.card-tag');
  await expect(shortTag).toHaveText('Bravo');
  expect(await shortTag.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(row).not.toContainText('Hidden note excerpt');
  const bounds = await row.evaluate(el => {
    const rect = (selector: string) => el.querySelector(selector)!.getBoundingClientRect();
    const card = rect('.note-card'), folder = rect('.card-folder'), tag = rect('.card-tag'), title = rect('.note-card-title span');
    return {
      height: el.getBoundingClientRect().height,
      aligned: Math.abs(folder.y + folder.height / 2 - title.y - title.height / 2) <= 1,
      separate: folder.right < title.left && tag.top >= rect('time').bottom,
      fits: folder.left >= card.left && rect('.tag-overflow').right <= card.right && tag.bottom <= card.bottom,
    };
  });
  expect(bounds).toEqual({height: 78, aligned: true, separate: true, fits: true});
  await page.getByLabel('Sort and choose list').click();
  await page.getByText('Compact list', {exact: true}).click();
  await expect(row).toHaveCSS('height', '52px');
  await page.reload();
  await expect(row).toHaveCSS('height', '52px');
  await expect(row.locator('.card-details')).toHaveCount(0);
});

test('seven tag colors in three shades retain the selection and fallback after reload', async ({ page }) => {
  await seed(page);
  await page.getByRole('button', { name: 'Add tag', exact: true }).click();
  await page.getByLabel('Tag name').fill('Gray sample');
  const colors = page.locator('.tag-colors button');
  const names = ['Red', 'Orange', 'Yellow', 'Green', 'Blue', 'Purple', 'Gray'];
  await expect(colors).toHaveCount(21);
  const swatches = await colors.evaluateAll((items) => items.map((el) => ({
    name: el.getAttribute('aria-label'), color: getComputedStyle(el).backgroundColor, y: el.getBoundingClientRect().y,
  })));
  expect(swatches.map((item) => item.name)).toEqual(
    ['Light ', '', 'Dark '].flatMap((prefix) => names.map((name) => prefix + name))
  );
  expect(new Set(swatches.map((item) => item.color)).size).toBe(21);
  expect(new Set(swatches.map((item) => item.y)).size).toBe(3);
  await page.getByRole('button', { name: 'Dark Gray', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(tag(page,'Gray sample')).toBeVisible();
  await page.reload();
  const data = await page.evaluate(() => JSON.parse(localStorage.getItem('notes.demo.v3')!));
  expect(data.tags.find((tag:{name:string})=>tag.name==='Gray sample')).toMatchObject({name:'Gray sample', shade:23, color:5});
  await tag(page,'Gray sample').click({button:'right'});
  await page.getByRole('menuitem', { name: 'Edit tag' }).click();
  await expect(page.locator('.tag-colors [aria-pressed=true]')).toHaveAccessibleName('Dark Gray');
  await page.getByRole('button', { name: 'Purple', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(tag(page,'Gray sample').locator('.lucide-tag')).toHaveCSS('color', swatches[12].color);
});

test('undoing a group archive restores the notes in their original folders', async ({page}) => {
  await seed(page);
  const archive = page.locator('.trash-nav');
  await cards(page).nth(2).click({ modifiers: ['Control'] });
  await cards(page).first().dragTo(archive);
  await expect(cards(page)).toHaveCount(2);
  await page.locator('.workspace-status').getByRole('button', {name:'Undo'}).click();
  await expect(archive).toContainText('0');
  await expect(cards(page)).toHaveCount(4);
  await cards(page).filter({hasText:'Target 2'}).click();
  await expect(page.locator('.editor-location')).toContainText('Khác');
});

test('dropping a selection in Archive saves pending text and preserves the original folders', async ({ page }) => {
  await seed(page);
  await cards(page).nth(2).click({ modifiers: ['Control'] });
  await expect(page.locator('.selection-actions')).toContainText('2 selected');
  const archive = page.locator('.trash-nav');
  await cards(page).first().dragTo(archive);
  await expect(archive).toContainText('2');
  await expect(cards(page)).toHaveCount(2);
  await expect(heading(page)).toHaveText('All notes');
  await page.getByLabel('Note content').fill('Just edited');
  await cards(page).first().dragTo(archive);
  await expect(archive).toContainText('3');
  await archive.click();
  await expect(cards(page)).toHaveCount(3);
  await expect(page.getByLabel('Note content')).toHaveText('Just edited');
  await expect(page.getByLabel('Note content')).toHaveAttribute('contenteditable', 'false');
  await cards(page).filter({hasText:'Target 2'}).click();
  await page.getByRole('button', { name: 'Unarchive', exact: true }).click();
  await expect(page.locator('.editor-location')).toContainText('Khác');
  await expect(archive).toContainText('2');
});

test('20,000 compact records stay windowed and quick search scrolls to the last result',async({page})=>{
  await page.addInitScript(()=>{
    const notes = Array.from({length:20_000},(_,i)=>({
      id:String(i),title:'Entry '+i,folderId:'f',plainText:'',pinned:false,archivedAt:null, revision:1,
      createdAt:'2026-01-02T00:00:00Z',updatedAt:'2026-01-02T00:00:00Z',content:{type:'doc',content:[{type:'paragraph'}]},
    }));
    localStorage.setItem('notes.demo.v3',JSON.stringify({version:1,folders:[{id:'f',name:'F'}],notes}));
  });
  await page.goto('/');
  await expect(page.locator('.notes-scroll')).toHaveAttribute('data-count','20000',{timeout:15000});
  await page.keyboard.press('Control+p');
  await page.getByRole('combobox',{name:'Find by title'}).fill('19999');
  await page.keyboard.press('Enter');
  await expect(page.locator('.note-card[aria-current]')).toContainText('Entry 19999');
  await expect(page.locator('.note-card[aria-current]')).toBeInViewport();
  expect(await cards(page).count()).toBeLessThan(100);
});

test('duplicating linked notes rebinds only internal targets',async ({page})=>{
  await seed(page);
  await cards(page).last().click({modifiers:['Control']});
  await page.locator('.selection-actions').click();
  await page.getByRole('menuitem',{name:'Duplicate'}).click();
  await expect(page.getByLabel('Note title')).toHaveText('Source (copy)');
  await page.locator('[data-note-id]').first().click();
  await expect(page.getByLabel('Note title')).toHaveText('Target 3 (copy)');
  await page.keyboard.press('Alt+ArrowLeft');
  await page.locator('[data-note-id]').last().click();
  await expect(page.getByLabel('Note title')).toHaveText('Target 2');
});

test('linked archive is read-only and unavailable targets leave the source open',async ({page})=>{
  await seed(page);
  await cards(page).last().click({button:'right'});
  await page.getByRole('menuitem',{name:'Archive'}).click();
  await page.locator('[data-note-id]').first().click();
  await expect(page.locator('.trash-banner')).toBeVisible();
  await page.locator('.trash-banner .danger').click();
  await page.getByRole('dialog').getByRole('button',{name:'Delete permanently',exact:true}).click();
  await page.locator('.folder-navigation').getByText('All notes').click();
  await page.locator('[data-note-id]').first().click();
  await expect(page.locator('.toast')).toContainText('Note not found');
  await expect(page.getByLabel('Note title')).toHaveText('Source');
});

test('dragging across search result pages keeps the query, group and source folders on undo', async ({ page }) => {
  await seed(page, 325);
  await page.getByLabel('Search notes').fill('Target');
  await page.getByRole('option', { name: /Show all results/ }).click();
  const list = page.locator('.notes-scroll');
  await expect(list).toHaveAttribute('data-count', '324');
  await cards(page).nth(1).click({ modifiers: ['Control'] });
  await list.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  const last = cards(page).filter({ hasText: 'Target 324' });
  await expect(last).toBeInViewport();
  await last.click({ modifiers: ['Control'] });
  await last.dragTo(page.locator('[data-folder-target=quicknotes]'));
  await expect(page.locator('.toast')).toContainText('Moved 3');
  await expect(list).toHaveAttribute('data-count', '324');
  const folders = () => page.evaluate(() =>
    JSON.parse(localStorage.getItem('notes.demo.v3')!).notes
      .filter((n: { id: string }) => ['id1', 'id2', 'id324'].includes(n.id))
      .map((n: { folderId: string }) => n.folderId)
  );
  await expect.poll(folders).toEqual(['quicknotes', 'quicknotes', 'quicknotes']);
  await page.locator('.toast').getByText('Undo').click();
  await expect.poll(folders).toEqual(['test', 'other', 'test']);
});

test('moving the current note out of a folder selects the next visible one', async ({ page }) => {
  await seed(page);
  await page.locator('[data-folder-target=test]').click();
  await expect(heading(page)).toHaveText('Test');
  await cards(page).first().dragTo(page.locator('[data-folder-target=quicknotes]'));
  await expect(page.locator('.toast')).toContainText('Moved 1');
  await expect(heading(page)).toHaveText('Test');
  await expect(page.getByLabel('Note title')).toHaveText('Target 1');
  await expect(cards(page)).toHaveCount(2);
});
