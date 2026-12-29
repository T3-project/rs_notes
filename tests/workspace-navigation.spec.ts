import { expect, test, type Page } from '@playwright/test';

async function seed(page: Page, count=4) {
  await page.addInitScript(size => {
    const key = 'notes.workspace.v2';
    if (localStorage.getItem(key)) return;
    const notes = Array.from({length:size}, (_,i) => ({
      id:i ? 'id'+i : 'welcome', title:i ? 'Target '+i : 'Source',
      folderId: i===2 ? 'other' : 'test', tagIds:i===0?['red','blue']:i===1?['red']:i===2?['blue']:[],
      createdAt:new Date(2026,0,3,0,5).toISOString(), updatedAt:new Date(2026,5,3).toISOString(),
      plainText:'', pinned:false, deletedAt:null,
      content:{type:'doc',content:[{type:'paragraph',content:i ? [{type:'text',text:'Secret body '+i}] :
        [{type:'noteLink',attrs:{id:'id'+(size-1),label:'Last'}},{type:'noteLink',attrs:{id:'id2',label:'Across'}}]}]},
    }));
    localStorage.setItem(key,JSON.stringify({
      version:1,folders:[{id:'test',name:'Test'},{id:'other',name:'Khác'}],
      tags:[{id:'red',name:'Alpha',color:0},{id:'blue',name:'Bravo',color:5}],notes,
    }));
  },count);
  await page.goto('/');
  await expect(page.getByLabel('Note title')).toHaveText('Source');
}

const cards = (page:Page) => page.locator('.note-card');
const heading = (page:Page) => page.locator('.list-heading h1');
const tag = (page:Page,name:string) => page.locator('.tag-list .nav-item').filter({hasText:name});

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
  await expect(blue.locator('svg')).toHaveCount(0);
  await expect(cards(page)).toHaveCount(1);
  await red.click();
  await expect(cards(page)).toHaveCount(2);
  await blue.click();
  await expect(cards(page)).toHaveCount(4);
  await expect(cards(page).first().locator('time')).toHaveText('00:05 03/01/26');
  await expect(page.locator('.note-card-folder,.note-card-preview')).toHaveCount(0);
  await red.click();
  await blue.click();
  await page.keyboard.press('Control+n');
  await expect(page.getByText('Open a folder to create a note.')).toBeVisible();
  await expect(cards(page)).toHaveCount(1);
  await expect(page.locator('.note-tags')).toContainText('Alpha');
  await expect(page.locator('.note-tags')).toContainText('Bravo');
  await expect(page.getByLabel('Note title')).toHaveText('Source');
  await page.keyboard.press('Control+p');
  await page.locator('.search-field input').fill('Target');
  await expect(page.locator('.matches')).toContainText('No notes found');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+Shift+p');
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Reset').click();
  await dialog.getByLabel('Keywords').fill('Secret');
  await dialog.getByRole('combobox',{name:'Match',exact:true}).selectOption('body');
  await dialog.getByLabel('Created from').fill('2026-01-03');
  await dialog.getByLabel('Created to').fill('2026-01-03');
  await dialog.getByRole('button',{name:'Search',exact:true}).click();
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).first()).not.toContainText('Secret');
});

test('a failed permanent deletion cannot leak into autosave, old Trash remains restorable', async ({page})=>{
  await seed(page);
  await cards(page).nth(1).click({button:'right'});
  await page.getByRole('menuitem',{name:'Move to Trash'}).click();
  await expect(cards(page)).toHaveCount(3);
  await page.locator('.folder-row').filter({hasText:'Test'}).click({button:'right'});
  await page.getByRole('menuitem',{name:'Delete folder'}).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio',{name:'Delete permanently'}).check();
  await expect(dialog).toContainText('One note already in Trash');
  await expect(dialog).toContainText('Permanently delete 2 notes');
  await failNextWrite(page);
  const confirm = dialog.getByRole('button',{name:'Delete permanently'});
  await confirm.click();
  await expect(page.locator('.toast')).toContainText('disk full');
  await expect(dialog).toBeVisible();
  await expect(cards(page)).toHaveCount(3);
  await confirm.click();
  await expect(cards(page)).toHaveCount(1);
  await page.reload();
  await page.locator('.trash-nav').click();
  await expect(cards(page)).toHaveCount(1);
  await page.getByRole('button',{name:'Restore',exact:true}).click();
  await expect(heading(page)).toHaveText('Khác');
  await expect(cards(page)).toHaveCount(2);
});

async function failNextWrite(page:Page) {
  await page.evaluate(()=>{
    const save = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key,value) {
      if (key === 'notes.workspace.v2') {
        Storage.prototype.setItem = save;
        throw new Error('disk full');
      }
      save.call(this,key,value);
    };
  });
}

test('retrying a failed import adds exactly one set of copies',async ({page})=>{
  await seed(page);
  const source = await page.evaluate(()=>localStorage.getItem('notes.workspace.v2')!);
  const input = page.locator('input[accept=".json,application/json"]');
  const file = {name:'copy.json',mimeType:'application/json',buffer:Buffer.from(source)};
  await page.locator('.settings-button').click();
  await failNextWrite(page);
  await input.setInputFiles(file);
  await expect(page.locator('.toast')).toContainText('disk full');
  await expect(cards(page)).toHaveCount(4);
  await input.setInputFiles(file);
  await expect(cards(page)).toHaveCount(8);
  await page.reload();
  await expect(cards(page)).toHaveCount(8);
});

test('extended shades survive reload with a legacy fallback',async ({page})=>{
  await seed(page);
  await page.getByRole('button',{name:'Add tag',exact:true}).click();
  await page.getByLabel('Tag name').fill('Slate sample');
  await expect(page.locator('.tag-colors button')).toHaveCount(24);
  await page.getByRole('button',{name:'Slate',exact:true}).click();
  await page.getByRole('button',{name:'Save',exact:true}).click();
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  const data = await page.evaluate(()=>JSON.parse(localStorage.getItem('notes.workspace.v2')!));
  expect(data.tags[2]).toMatchObject({name:'Slate sample',shade:23,color:5});
  await expect(tag(page,'Slate sample')).toBeVisible();
});

test('20,000 compact records stay windowed and quick search scrolls to the last result',async({page})=>{
  await page.addInitScript(()=>{
    const notes = Array.from({length:20_000},(_,i)=>({
      id:String(i),title:'Entry '+i,folderId:'f',plainText:'',pinned:false,deletedAt:null,
      createdAt:'2026-01-02T00:00:00Z',updatedAt:'2026-01-02T00:00:00Z',content:{type:'doc',content:[{type:'paragraph'}]},
    }));
    localStorage.setItem('notes.workspace.v2',JSON.stringify({version:1,folders:[{id:'f',name:'F'}],notes}));
  });
  await page.goto('/');
  await expect(page.locator('.notes-scroll')).toHaveAttribute('data-count','20000',{timeout:15000});
  await page.keyboard.press('Control+p');
  await page.locator('.search-field input').fill('19999');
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

test('linked Trash is read-only and unavailable targets leave the source open',async ({page})=>{
  await seed(page);
  await cards(page).last().click({button:'right'});
  await page.getByRole('menuitem',{name:'Move to Trash'}).click();
  await page.locator('[data-note-id]').first().click();
  await expect(page.locator('.trash-banner')).toBeVisible();
  await page.locator('.trash-banner .danger').click();
  await page.getByRole('dialog').getByText('Delete permanently',{exact:true}).click();
  await page.locator('.folder-navigation').getByText('All notes').click();
  await page.locator('[data-note-id]').first().click();
  await expect(page.locator('.toast')).toContainText('unavailable');
  await expect(page.getByLabel('Note title')).toHaveText('Source');
});
