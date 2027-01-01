import {test,expect,type Page} from './fixture';

const body=(page:Page)=>page.locator('.moc-document');
const tags=(page:Page)=>page.locator('.editor-tag-row');
const clock=(page:Page)=>page.locator('.editor-tag-row [data-hint-tag="builtin:time"]');
const panel=(page:Page)=>page.locator('.time-panel');
async function slash(page:Page,text:string) {
  await body(page).fill(text);
  await expect(page.locator('.slash .current')).toBeVisible();
  await body(page).press('Enter');
}

test.beforeEach(async({page})=>{
  await page.goto('/');
  await expect(body(page)).toBeVisible();
  await page.keyboard.press('Control+n');
  await page.locator('.editor-title').fill('Notes lifecycle');
});

test('new note defaults, clock, milestone editing and persistence',async({page})=>{
  await expect(tags(page)).toHaveCount(0);
  await page.locator('.note-options button').last().click();
  await page.getByRole('menuitem',{name:'Deadline or timer'}).click();
  await panel(page).getByText('Count up').click();
  await panel(page).getByRole('button',{name:'Start',exact:true}).click();
  await expect(clock(page)).toHaveText(/\d\d:\d\d:\d\d/);
  await slash(page,'/milestone UI ready');
  await expect(body(page)).toHaveText('');
  await clock(page).click();
  await expect(panel(page)).toContainText('UI ready');
  await panel(page).getByText('Rename').click();
  await panel(page).locator('.milestone input').fill('Reviewed');
  await panel(page).getByText('Save').click();
  await expect(panel(page)).toHaveCount(0);
  await slash(page,'/stop');
  await expect(clock(page)).toContainText('Stopped');
  await page.keyboard.press('Control+s');
  await page.reload();
  await page.locator('.note-card').filter({hasText:'Notes lifecycle'}).click();
  await clock(page).click();
  await expect(panel(page)).toContainText('Reviewed');
  await panel(page).getByText('Delete').click();
  await clock(page).click();
  await expect(panel(page)).not.toContainText('Reviewed');
});

test('slash timer, state and deadline commands consume only successful input',async({page})=>{
  await slash(page,'Keep /start');
  await expect(body(page)).toHaveText('Keep');
  await expect(clock(page)).toHaveText(/\d\d:\d\d:\d\d/);
  await slash(page,'/stop');
  await expect(clock(page)).toContainText('Stopped');
  await slash(page,'/due 3d');
  await expect(clock(page)).toContainText('3d left');
  await slash(page,'/next');
  await expect(tags(page)).toHaveText(['3d left','Done']);
  for(const literal of ['https://example.org/math','/home/me','a/b','word /h2','/due 0d']) {
    await body(page).fill(literal);
    await expect(page.locator('.slash')).toHaveCount(0);
    await expect(body(page)).toHaveText(literal);
  }
});

test('inline formula cancel, snippet operands and sized table',async({page})=>{
  await slash(page,'Keep /math x^2+y^2');
  const input=page.locator('.math-widget textarea');
  await expect(input).toHaveValue('x^2+y^2');
  await input.press('Escape');
  await expect(body(page)).toHaveText('Keep /math x^2+y^2');
  await slash(page,'Keep /frac');
  await expect(input).toHaveValue('\\frac{a}{b}');
  const selected=()=>input.evaluate((el:HTMLTextAreaElement)=>el.value.slice(el.selectionStart,el.selectionEnd));
  await expect.poll(selected).toBe('a');
  await input.press('Tab');
  expect(await selected()).toBe('b');
  await input.press('Shift+Tab');
  expect(await selected()).toBe('a');
  await input.press('Control+Enter');
  await expect(body(page).locator('[data-formula]')).toHaveCount(1);
  await expect(body(page)).not.toContainText('/frac');
  await body(page).press('Enter');
  await page.keyboard.type('/bang 4x3');
  await expect(page.locator('.slash .current')).toContainText('4 × 3');
  await page.keyboard.press('Enter');
  await expect(body(page).locator('tr')).toHaveCount(4);
  await expect(body(page).locator('th')).toHaveCount(3);
});

test('Sprint Count only increments on explicit wrap and survives reload',async({page})=>{
  await page.keyboard.press('Control+s');
  await expect(page.locator('.save-state')).toHaveText('Saved');
  await page.evaluate(()=>{
    const key='notes.demo.v3';
    const data=JSON.parse(localStorage.getItem(key)!);
    data.tags=['Backlog','Doing','Complete'].map((name,i)=>({id:'s'+i,name,group:'Flow',color:i}));
    data.tagGroups=[{key:'flow',kind:'dynamic',order:['s0','s1','s2'],cycle:true,countSprints:true,cycleStartTagId:'s1'}];
    for(const n of data.notes)n.tagIds=['s2'];
    localStorage.setItem(key,JSON.stringify(data));
  });
  await page.reload();
  const ui=page.locator('.note-tags');
  await ui.getByRole('button',{name:'Next state · Doing'}).click();
  await expect(ui).toContainText('Doing ↻ 1');
  await page.reload();
  await expect(ui).toContainText('Doing ↻ 1');
  await ui.getByText('Doing ↻ 1').click({button:'right'});
  await page.getByRole('menuitem',{name:'Reset Sprint Count'}).click();
  await page.getByRole('button',{name:'Reset',exact:true}).click();
  await expect(ui).toContainText('Doing ↻ 0');
});

test('eight toolbar insertions stay visible in narrow and focused views',async({page})=>{
  await page.setViewportSize({width:720,height:480});
  const buttons=page.locator('.insertion-tools button.editor-tool');
  await expect(buttons).toHaveCount(8);
  for(const name of ['Focus mode','Exit focus mode']) {
    for(const button of await buttons.all()) {
      await expect(button).toBeInViewport({ratio:0.99});
      await expect(button).toHaveAttribute('title',/.+/);
    }
    await page.getByRole('button',{name,exact:true}).click();
  }
  await slash(page,'/math x^2');
  await expect(page.locator('.math-preview')).toBeInViewport({ratio:0.99});
  await expect(page.locator('.math-apply')).toBeInViewport({ratio:0.99});
  await page.locator('.math-widget textarea').press('Escape');
  await page.setViewportSize({width:1050,height:710});
  for(let i=0;i<3;i++) await page.keyboard.press('Control+=');
  await slash(page,'/math z^3');
  await expect(page.locator('.math-preview')).toBeInViewport({ratio:0.99});
  await expect(page.locator('.math-apply')).toBeInViewport({ratio:0.99});
});

test('table command offers the size grid and keeps its text on cancel',async({page})=>{
  await body(page).fill('/bảng 4x3');
  await page.locator('.slash').getByText('Choose table size').click();
  await expect(page.locator('.table-grid')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(body(page)).toHaveText('/bảng 4x3');
  await body(page).fill('/table');
  await page.locator('.slash').getByText('Choose table size').click();
  await page.getByRole('menuitem',{name:'2 × 5'}).click();
  await expect(body(page).locator('tr')).toHaveCount(2);
  await expect(body(page).locator('th')).toHaveCount(5);
  await expect(body(page)).not.toContainText('/table');
});

test('Vietnamese tag and status commands replace only the matching defaults',async({page})=>{
  await page.getByRole('button',{name:'Add tag',exact:true}).click();
  await page.getByLabel('Tag name').fill('Linux');
  await page.getByRole('dialog').getByRole('button',{name:'Save',exact:true}).click();
  // The catalog reloads asynchronously after the tag form closes.
  await expect(page.locator('.tag-list').getByText('Linux',{exact:true})).toBeVisible();
  await body(page).click();
  await slash(page,'Text /thẻ Linux');
  await expect(body(page)).toHaveText('Text ');
  await expect(tags(page)).toHaveText(['Linux']);
  await slash(page,'/status');
  await page.locator('.slash').getByText(/Done/).click();
  await expect(tags(page)).toHaveText(['Done','Linux']);
});

test('slash keyboard navigation, completion and escape preserve text',async({page})=>{
  await body(page).fill('/');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('.slash .current')).toContainText('Heading 2');
  await page.keyboard.press('Tab');
  await expect(body(page)).toHaveText('/h2');
  await page.keyboard.press('Escape');
  await expect(page.locator('.slash')).toHaveCount(0);
  await expect(body(page)).toHaveText('/h2');
});
