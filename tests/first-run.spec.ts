import { test, expect, type Page } from '@playwright/test';

const button = (page:Page, name:string) => page.getByRole('button',{name,exact:true});
const read = (page:Page) => page.evaluate(()=>JSON.parse(localStorage.getItem('notes.workspace.v2') ?? 'null'));

async function start(page:Page) {
  await page.goto('/');
  await button(page,'Continue').click();
  await button(page,'Continue').click();
  await button(page,'Start writing').click();
  await expect(button(page,'Create your first folder')).toBeVisible();
}

test('system defaults, cancelled setup, back, live colors, and reopening a blank vault',async ({page})=>{
  await page.emulateMedia({colorScheme:'dark'});
  await page.addInitScript(()=>localStorage.setItem('moc-notes.workspace.v1','old'));
  await page.goto('/');
  await expect(page.locator('.window-startup-title')).toHaveText('Notes');
  await button(page,'Continue').click();
  await expect(button(page,'Dark theme')).toHaveAttribute('aria-pressed','true');
  await expect(page.getByRole('radio',{name:'Pleiades'})).toBeChecked();
  await page.reload();
  await expect(page.getByText('Welcome to Notes')).toBeVisible();
  expect(await read(page)).toBeNull();
  await button(page,'Tiếng Việt').click();
  await button(page,'Tiếp tục').click();
  await button(page,'Giao diện sáng').click();
  await page.getByText('Đại dương').click();
  await expect(page.locator('html')).toHaveAttribute('data-pleiades-theme','light');
  await button(page,'Tiếp tục').click();
  await button(page,'Quay lại').click();
  await expect(page.getByRole('radio',{name:'Đại dương'})).toBeChecked();
  await button(page,'Tiếp tục').click();
  await button(page,'Bắt đầu viết').click();
  for (let i=0;i<3;i++) {
    await expect(button(page,'Tạo thư mục đầu tiên')).toBeVisible();
    expect(await read(page)).toEqual({version:1,folders:[],notes:[],tags:[]});
    expect(await page.evaluate(()=>localStorage.getItem('moc-notes.workspace.v1'))).toBe('old');
    await page.reload();
  }
});

for (const width of [400,720,1300]) test('first note, cancel and explicit context at '+width, async ({page})=>{
  await page.setViewportSize({width,height:540});
  await start(page);
  await page.keyboard.press('Control+n');
  await page.getByLabel('Folder name').fill('Ignored');
  await button(page,'Cancel').click();
  expect((await read(page)).folders).toEqual([]);
  await page.keyboard.press('Control+n');
  await page.getByLabel('Folder name').fill('Cá nhân');
  await button(page,'Create folder').click();
  await expect(page.getByLabel('Note title')).toBeFocused();
  await page.getByLabel('Note title').fill('Nhật ký');
  await page.keyboard.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  const saved = await read(page);
  expect(saved.notes).toHaveLength(1);
  expect(saved.notes[0].folderId).toBe(saved.folders[0].id);
  for(const scope of ['All notes','Pinned','Uncategorized','Trash']) {
    if(width<960) {
      if(!await page.locator('.browse-dropdown').isVisible()) await button(page,'Browse folders').click();
      await page.locator('.browse-dropdown').getByText(scope,{exact:true}).click();
    } else await page.locator('.folder-panel').getByText(scope,{exact:true}).click();
    await page.keyboard.press('Control+n');
    if(scope==='Trash') await expect(button(page,'New note (Ctrl+N)').first()).toBeDisabled();
    else {
      await expect(page.getByText('Open a folder to create a note.')).toBeVisible();
      if(width<960) await expect(page.locator('.browse-dropdown')).toBeVisible();
    }
    expect(await read(page)).toEqual(saved);
  }
});

test('replacement folder and Trash are a single commit, even on retry',async ({page})=>{
  await start(page);
  await page.keyboard.press('Control+n');
  await page.getByLabel('Folder name').fill('Travel');
  await button(page,'Create folder').click();
  const row=page.locator('.folder-row').filter({hasText:'Travel'});
  await row.click({button:'right'});
  await page.getByRole('menuitem',{name:'Delete folder'}).click();
  await page.getByRole('radio',{name:'Move to Trash'}).check();
  const confirm=button(page,'Delete folder');
  await expect(confirm).toBeDisabled();
  await page.getByLabel('New folder for these notes').fill('Archive');
  const before=await read(page);
  await page.evaluate(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v) {
      if(k==='notes.workspace.v2') {
        Storage.prototype.setItem=write;
        throw Error('disk full');
      }
      write.call(this,k,v);
    };
  });
  await confirm.click();
  await expect(page.getByRole('alert')).toContainText('disk full');
  expect(await read(page)).toEqual(before);
  await expect(row).toBeVisible();
  await confirm.click();
  await expect(row).toHaveCount(0);
  await page.reload();
  await page.locator('.folder-panel').getByText('Trash',{exact:true}).click();
  await button(page,'Restore').click();
  await expect(page.locator('.editor-location')).toHaveText('Archive');
});
