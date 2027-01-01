import { test, expect, type Page } from './fixture';

const menu = (page: Page, name: string) => page.getByRole('menuitem', { name, exact: true });
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const orders = [
  ['folder', 'list', 'editor', 'tags'],
  ['tags', 'editor', 'list', 'folder'],
];
const columns = {folder: '.folder-panel', list: '.notes-panel', editor: '.editor-panel', tags: '.tags-panel'};

async function verifyOrder(page: Page, expected: string[]) {
  await expect.poll(async () => page.evaluate(selectors =>
    Object.entries(selectors).map(([key, selector]) => {
      const el = document.querySelector<HTMLElement>(selector)!;
      const rect = el.getBoundingClientRect();
      return { key, x: rect.left, right: rect.right, hidden:el.inert };
    }).filter(p => !p.hidden).sort((a,b) => a.x-b.x).map(p => p.key), columns)).toEqual(expected);
  await expect.poll(() => page.evaluate(() => {
    const box = document.querySelector('.app-shell')!.getBoundingClientRect();
    const panels = [...document.querySelectorAll('.app-shell > [data-side]:not([inert])')]
      .map(p => p.getBoundingClientRect()).sort((a,b) => a.left-b.left);
    return Math.max(Math.abs(panels[0].left-box.left),Math.abs(panels.at(-1)!.right-box.right),
      ...panels.slice(1).map((rect,i) => Math.abs(rect.left-panels[i].right)));
  })).toBeLessThan(2);
  const search = (await page.locator('.search-field').boundingBox())!;
  for (const b of await page.locator('.document-topbar button:visible').all()) {
    const box = (await b.boundingBox())!;
    expect(box.x >= search.x+search.width-1 || box.x+box.width <= search.x+1).toBeTruthy();
  }
}

for (const [i,order] of orders.entries()) {
  test('switch and persist '+order.join(' | '), async ({page}) => {
    await page.goto('/');
    const content = page.getByLabel('Note content');
    await content.fill('Keep writing');
    const original = await content.elementHandle();
    await page.keyboard.press('Control+,');
    await page.locator('.panel-choices button').nth(i).click();
    await page.keyboard.press('Escape');
    await verifyOrder(page,order);
    expect(await original!.evaluate(el => el.isConnected)).toBe(true);
    await expect(content).toHaveText('Keep writing');
    await expect(page.locator('.app-shell > .settings-button')).toHaveCount(0);
    for (const key of ['folder','list','tags'] as const) {
      const panel=page.locator(columns[key]);
      const handle=panel.locator('[role=separator][aria-orientation=vertical]');
      const right=order.indexOf(key)>order.indexOf('editor');
      const before=(await panel.boundingBox())!;
      const grip=(await handle.boundingBox())!;
      const x=grip.x+grip.width/2;
      expect(Math.abs(x-before.x-(right?0:before.width))).toBeLessThan(1);
      await page.mouse.move(x,grip.y+82);
      await page.mouse.down();
      await page.mouse.move(x+(right?-24:24),grip.y+82,{steps:5});
      await page.mouse.up();
      await expect.poll(async () => (await panel.boundingBox())!.width).toBeCloseTo(before.width+24,0);
      await handle.press('ArrowRight');
      await expect.poll(async () => (await panel.boundingBox())!.width).toBeCloseTo(before.width+24+(right?-4:4),0);
    }
    await button(page,'Collapse folders').click();
    await verifyOrder(page,order);
    await expect(page.locator('.folder-panel')).toHaveCSS('width', '60px');
    await button(page,'Focus mode').click();
    await verifyOrder(page,['editor']);
    await button(page,'Exit focus mode').click();
    await button(page,'Expand folders').click();
    await page.setViewportSize({width:720,height:480});
    await verifyOrder(page,order.filter(x=>x!=='tags'));
    await page.reload();
    await expect(page.getByLabel('Note title')).toBeVisible();
    await verifyOrder(page,order.filter(x=>x!=='tags'));
    await page.setViewportSize({width:480,height:390});
    await verifyOrder(page,['editor']);
    await button(page,'Show note list').click();
    await verifyOrder(page,order.filter(x=>x==='list'||x==='folder'));
    await button(page,'Back to note').click();
    await verifyOrder(page,['editor']);
    await button(page,'Browse folders').click();
    const menuBox=(await page.locator('.browse-dropdown').boundingBox())!;
    expect(menuBox.x).toBeGreaterThanOrEqual(0);
    expect(menuBox.x+menuBox.width).toBeLessThanOrEqual(480);
  });
}

test('manage individual tags from a card while keeping the active note open',async({page})=>{
  await page.goto('/');
  const title = page.getByLabel('Note title');
  const original = await title.innerText();
  const row = page.locator('.note-row').nth(1);
  const add = row.locator('.card-add-tag');
  const chip = row.locator('.card-tag:not([data-hint-tag^="builtin:"])');
  for (const name of ['Urgent','Doing']) {
    await row.hover();
    await add.click();
    await menu(page,'New tag…').click();
    await page.getByLabel('Tag name').fill(name);
    await button(page,'Save').click();
    await expect(title).toHaveText(original);
  }
  await expect(chip).toHaveText(['Urgent','Doing']);
  await chip.first().click();
  await expect(menu(page,'Doing')).toHaveCount(0);
  await menu(page,'New tag…').click();
  await page.getByLabel('Tag name').fill('Done');
  await button(page,'Green').click();
  await button(page,'Save').click();
  await expect(chip).toHaveText(['Done','Doing']);
  await chip.first().click();
  await menu(page,'Urgent').click();
  await expect(chip).toHaveText(['Urgent','Doing']);
  await expect(title).toHaveText(original);
  await chip.first().click({button:'right'});
  await menu(page,'Replace tag').click();
  await menu(page,'Doing').click();
  await expect(chip).toHaveText(['Doing']);
  await chip.first().click({button:'right'});
  await menu(page,'Remove from note').click();
  await expect(chip).toHaveCount(0);
  await row.hover();
  await add.click();
  await menu(page,'Urgent').click();
  await chip.first().click({button:'right'});
  await menu(page,'Edit tag').click();
  await page.getByLabel('Tag name').fill('Priority');
  await button(page,'Save').click();
  await expect(chip).toHaveText('Priority');
  await expect(title).toHaveText(original);
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.reload();
  await chip.first().click({button:'right'});
  await menu(page,'Delete tag').click();
  await button(page,'Delete tag').click();
  await expect(chip).toHaveCount(0);
  await expect(page.locator('.note-card')).toHaveCount(4);
});

test('quick layout action and overflow tag actions on a narrow card', async ({ page }) => {
  await page.goto('/');
  await page.locator('.notes-scroll').click({button:'right', position:{x:6,y:570}});
  await menu(page,'Panel layout').click();
  await menu(page,'Tags · Editor · List & Folders').click();
  await verifyOrder(page, orders[1]);
  await page.setViewportSize({width:720,height:480});
  const card=page.locator('.note-row').first();
  for(const label of ['Alpha','Beta','Gamma']) {
    await card.hover();
    await card.locator('.card-add-tag').click();
    await menu(page,'New tag…').click();
    await page.getByLabel('Tag name').fill(label);
    await button(page,'Save').click();
  }
  await expect(card.locator('.tag-overflow')).toHaveText('+2');
  await card.locator('.tag-overflow').click();
  await menu(page,'Gamma').click();
  await menu(page,'Remove from note').click();
  await expect(card.locator('.tag-overflow')).toHaveText('+1');
  await page.setViewportSize({width:1260,height:820});
  await expect(page.locator('.tag-list').getByText('Gamma')).toBeVisible();
});


for (const [side, order] of [['left','tags-editor-list-folder'], ['right','folder-list-editor-tags']] as const) {
  test('tags toggle stays below the '+side+' panel and remembers its width', async ({page}) => {
    await page.addInitScript((panelOrder) => {
      const key='notes.preferences.v2';
      if (!localStorage.getItem(key))
        localStorage.setItem(key,JSON.stringify({panelOrder,columnWidths:{tagsWidth:225}}));
    },order);
    await page.goto('/');
    const panel=page.locator('#tags-panel');
    const toggle=page.locator('.workspace-status [aria-controls="tags-panel"]');
    const editor=page.locator('.editor-panel');
    const content=page.getByLabel('Note content');
    await content.fill('Keep the draft');
    await expect(panel).toHaveCSS('width','225px');
    const old=(await editor.boundingBox())!;
    const rect=(await panel.locator('.tags-surface').boundingBox())!;
    const pos=(await toggle.boundingBox())!;
    expect(pos.y).toBeGreaterThanOrEqual(rect.y+rect.height);
    expect(side==='left' ? pos.x-rect.x : rect.x+rect.width-pos.x-pos.width).toBeLessThan(20);
    await toggle.click();
    await expect(toggle).toHaveAccessibleName('Show tags panel');
    await expect(panel).toBeHidden();
    await expect.poll(async ()=>(await editor.boundingBox())!.width).toBeCloseTo(old.width+225,0);
    await expect(page.locator('.folder-panel')).not.toHaveCSS('width','60px');
    await expect(content).toHaveText('Keep the draft');
    await page.reload();
    await expect(toggle).toHaveAttribute('aria-expanded','false');
    await toggle.click();
    await expect(panel).toBeVisible();
    await expect(panel).toHaveCSS('width','225px');
    await page.setViewportSize({width:720,height:510});
    await expect(toggle).toHaveAttribute('aria-expanded','false');
    await toggle.click();
    await expect(panel).toBeVisible();
    await expect.poll(async ()=>(await editor.boundingBox())!.width).toBeGreaterThanOrEqual(280);
  });
}

test('drag a tag to the editor or one card, without filtering or changing notes', async ({page})=>{
  await page.goto('/');
  await button(page,'Add tag').click();
  await page.getByLabel('Tag name').fill('Linux');
  await button(page,'Save').click();
  const source=page.locator('.tags-panel .nav-item').filter({hasText:'Linux'});
  const title=page.getByLabel('Note title');
  const body=page.getByLabel('Note content');
  const original=await title.innerText();
  await body.fill('Uncommitted text');
  await source.dragTo(body);
  await expect(page.locator('.note-tags [data-hint-tag]')).toHaveText(['Linux']);
  await expect(source).toHaveAttribute('aria-pressed','false');
  await expect(body).toHaveText('Uncommitted text');
  const other=page.locator('.note-group').filter({has:page.locator('.note-card:not([aria-current=true])')}).first();
  await source.dragTo(other.locator('.note-card'));
  await expect(other.locator('.card-tag')).toContainText('Linux');
  await expect(title).toHaveText(original);
  await expect(page.locator('.note-tags')).toContainText('Linux');
  await expect(page.locator('.note-card')).toHaveCount(4);
  await source.click();
  await expect(page.locator('.note-card')).toHaveCount(2);
  await expect(body).toHaveText('Uncommitted text');
});

test('Escape cancels a panel tag drag without assigning it', async ({page})=>{
  await page.goto('/');
  await button(page,'Add tag').click();
  await page.getByLabel('Tag name').fill('Done');
  await button(page,'Save').click();
  const done=page.locator('.tags-panel .nav-item').filter({hasText:'Done'});
  await done.hover();
  await page.mouse.down();
  await page.locator('.editor-panel').hover();
  await expect(page.locator('.editor-panel.drop-active')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(page.locator('.drag-note,.drop-active')).toHaveCount(0);
  await expect(done).toHaveAttribute('aria-pressed','false');
  await expect(page.locator('.note-tags')).not.toContainText('Done');
});

test('applying a label keeps its clock and archived notes reject tags', async ({page})=>{
  await page.goto('/');
  await page.evaluate(()=>{
    const key='notes.demo.v3';
    const db=JSON.parse(localStorage.getItem(key)!);
    db.tags.push({id:'label',name:'Docs',color:1},{id:'time1',name:'Timer',color:1,group:'Time'});
    db.tagGroups=[{key:'time',kind:'temporal',cycle:false,order:['time1']}];
    db.notes.at(-1).archivedAt=new Date().toISOString();
    localStorage.setItem(key,JSON.stringify(db));
  });
  await page.reload();
  const timer=page.locator('.tags-panel .nav-item[data-hint-tag="label"]');
  const editor=page.locator('.editor-panel');
  await page.locator('.note-options button').last().click();
  await page.getByRole('menuitem',{name:'Timer',exact:true}).click();
  const chip=editor.locator('.note-tags [data-hint-tag="time1"]');
  await page.locator('.time-panel').getByText('Count up').click();
  await page.locator('.time-panel').getByRole('button',{name:'Start',exact:true}).click();
  await expect(chip).toContainText(/Timer · \d\d:/);
  await timer.dragTo(editor);
  await expect(chip).toContainText(/Timer · \d\d:/);
  await page.locator('.trash-nav').click();
  await expect(page.locator('.note-card')).toHaveCount(1);
  await expect(page.locator('[data-tag-target]')).toHaveCount(0);
  await timer.dragTo(page.locator('.note-card'));
  await expect(editor.locator('.note-tags')).not.toContainText('Docs');
});
