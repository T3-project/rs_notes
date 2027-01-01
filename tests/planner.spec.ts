import { test, expect } from '@playwright/test';

test('plan across periods, finish from Today and write the same journal twice',async({page})=>{
  await page.goto('/');
  const home=page.getByRole('main',{name:'Planner'});
  const tab=(name:string)=>home.locator('.plan-tabs').getByRole('button',{name,exact:true});
  await expect(home).toBeVisible();
  await expect(page.locator('[data-folder-target]')).toHaveCount(1);
  const input=home.getByLabel('New task');
  for (const task of ['Review proposal','Ship release']) {
    await input.fill(task);
    await input.press('Enter');
    await expect(home.getByRole('checkbox',{name:task})).toBeVisible();
  }
  await home.locator('.plan-row').filter({hasText:'Ship release'}).getByLabel('Plan for').selectOption({label:'Tomorrow'});
  await expect(home.getByRole('checkbox',{name:'Ship release'})).toHaveCount(0);
  await home.getByRole('checkbox',{name:'Review proposal'}).click();
  await expect(home.getByRole('checkbox',{name:'Review proposal'})).toBeChecked();
  await home.getByText('Review day',{exact:true}).click();
  await home.getByRole('button',{name:'Plan the next day'}).click();
  await expect(home.getByRole('checkbox',{name:'Ship release'})).toBeVisible();
  await tab('This month').click();
  await input.fill('Roadmap');
  await input.press('Enter');
  await expect(home.getByRole('checkbox',{name:'Roadmap'})).toBeVisible();
  await tab('Today').click();
  await expect(home.getByRole('checkbox',{name:'Roadmap'})).toHaveCount(0);
  await home.getByText('Write journal').click();
  await page.locator('.moc-document').fill('Everything shipped');
  await page.getByRole('button',{name:'Today',exact:true}).click();
  await home.getByText('Write journal').click();
  await expect(page.locator('.moc-document')).toHaveText('Everything shipped');
  await page.reload();
  await expect(home.getByRole('checkbox',{name:'Review proposal'})).toBeChecked();
  await home.getByText('Review proposal',{exact:true}).click();
  await expect(page.locator('.moc-document input[type=checkbox]').first()).toBeChecked();
  await expect(page.locator('.moc-document input[type=checkbox]')).toHaveCount(2);
  await expect(page.locator('.editor-tag-row')).toHaveCount(0);
});

test('explicit scheduling leaves ordinary checklists alone', async({page})=>{
  await page.goto('/');
  await expect(page.locator('main.planner')).toBeVisible();
  await page.keyboard.press('Control+n');
  await page.locator('.editor-title').fill('Workshop');
  await page.locator('.editor-title').press('Enter');
  await expect(page.locator('.moc-document')).toBeFocused();
  await page.keyboard.type('/check');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Materials');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Book room');
  await page.locator('.editor-plan select').selectOption({label:'This week'});
  await page.getByRole('button',{name:'Today',exact:true}).click();
  const home=page.locator('.planner');
  await home.getByText('This week',{exact:true}).click();
  await expect(home.getByRole('checkbox',{name:'Book room'})).toBeVisible();
  await expect(home.getByRole('checkbox',{name:'Materials'})).toHaveCount(0);
  await home.locator('.tasks-panel').getByText('Book room',{exact:true}).click();
  await page.locator('.moc-document input[type=checkbox]').last().check();
  await page.getByRole('button',{name:'Today',exact:true}).click();
  await expect(home.getByRole('checkbox',{name:'Book room'})).toBeChecked();
});

test('work dates, overdue deadlines, archived notes, folder filtering and search stay independent',async({page})=>{
  await page.addInitScript(()=>{
    const now=new Date();
    const yesterday=new Date(now);
    yesterday.setDate(now.getDate()-1);
    const local=(date:Date)=>new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,10);
    const folders=[{id:'quicknotes',name:'QuickNotes'},{id:'alpha',name:'Alpha'},{id:'beta',name:'Beta'}];
    const notes=Array.from({length:2000},(_,i)=>{
      const name=i===1999?'Design meeting':'Report '+i;
      const content=i<1997?[{type:'paragraph'}]:[{type:'taskList',content:[
        {type:'taskItem',attrs:{checked:false,plan:'day:'+local(i===1999?yesterday:now)},
          content:[{type:'paragraph',content:[{type:'text',text:name}]}]},
      ]}];
      return {id:'note'+i,title:name,folderId:i===1998?'beta':'alpha',revision:1,tagIds:[],pinned:false,
        createdAt:now.toISOString(),updatedAt:now.toISOString(),archivedAt:i===1997?now.toISOString():null,
        content:{type:'doc',content},deadlines:i===1999?{'builtin:time':{mode:'deadline',dueAt:yesterday.getTime()}}:{}};
    });
    localStorage.setItem('notes.demo.v3',JSON.stringify({folders,notes,tags:[]}));
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Today',exact:true}).click();
  const home=page.locator('.planner');
  await expect(home.getByText('Unfinished from earlier')).toBeVisible();
  await expect(home.locator('.plan-late')).toContainText('Overdue');
  await expect(home.locator('.plan-check')).toHaveCount(2);
  await home.getByLabel('Filter by folder').selectOption('alpha');
  await expect(home.locator('.plan-check')).toHaveCount(1);
  await home.getByLabel('Priority · Design meeting').click();
  await expect(home.locator('.priority-filter')).toContainText('1/3');
  await home.getByLabel('Plan for').selectOption({label:'Tomorrow'});
  await expect(home.locator('.plan-check')).toHaveCount(0);
  await expect(home.locator('.plan-late')).toContainText('Overdue');
  await home.getByRole('button',{name:'Tomorrow',exact:true}).click();
  await expect(home.getByRole('checkbox',{name:'Design meeting'})).toBeVisible();
  await expect(home.locator('.plan-late')).toHaveCount(0);
  await page.locator('.folder-panel').getByText('Alpha',{exact:true}).click();
  await page.locator('.folder-overview').click();
  await expect(home.getByRole('button',{name:'This week',exact:true})).toHaveAttribute('aria-pressed','true');
  await home.locator('.folder-work').getByText('Documents',{exact:true}).click();
  await expect(home.locator('.folder-work')).toContainText('Notes tagged');
  await page.locator('.search-field input').fill('Design meeting');
  await expect(page.locator('.matches')).toBeVisible();
  await page.locator('.matches button').first().click();
  await expect(page.locator('.editor-title')).toHaveText('Design meeting');
});

test('capture, process inbox, star tasks and close day',async({page})=>{
  await page.goto('/');
  const home=page.locator('main.planner');
  await home.getByText('Quick note',{exact:true}).click();
  await page.locator('.capture textarea').fill('Proposal ideas\nDetails');
  await page.getByText('Save and return').click();
  await home.getByLabel('Filter by folder').selectOption({index:1});
  await expect(home.locator('.folder-work details')).toContainText('Proposal ideas');
  await home.getByText('Add task to note').click();
  const star=home.getByLabel('Priority · Proposal ideas');
  await expect(star).toBeVisible();
  const before=await star.boundingBox();
  await star.click();
  await expect(star).toHaveAttribute('aria-pressed','true');
  expect(await star.boundingBox()).toEqual(before);
  await expect(home.locator('.priority-filter')).toContainText('1/3');
  await home.getByText('Review day',{exact:true}).click();
  await home.getByLabel('Reflection').fill('Progress recorded');
  await home.getByLabel('Tomorrow task').fill('Ship draft');
  await home.getByLabel('Tomorrow task').press('Enter');
  await home.getByLabel('Priority · Ship draft').click();
  await home.getByText('Finish day',{exact:true}).click();
  await home.getByText('Write journal').click();
  await expect(page.locator('.moc-document')).toContainText('Progress recorded');
  await expect(page.locator('.moc-document')).toContainText('★ Ship draft');
  await page.locator('.note-options button').first().click();
  await page.getByRole('menuitem',{name:'Done',exact:true}).click();
  await expect(page.locator('.editor-tag-row')).toContainText('Done');
  await page.locator('.note-options button').last().click();
  await page.getByRole('menuitem',{name:'Deadline or timer'}).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('daily priorities persist and stop at three',async({page})=>{
  await page.goto('/');
  const home=page.locator('main.planner');
  for(const task of ['One','Two','Three','Four']){
    await home.getByLabel('New task').fill(task);
    await home.getByLabel('New task').press('Enter');
    const star=home.getByLabel('Priority · '+task);
    if(task==='Four')await expect(star).toBeDisabled();
    else await star.click();
  }
  await page.reload();
  await expect(home.locator('.plan-star[aria-pressed=true]')).toHaveCount(3);
});

test('scheduled inbox items stay processed across days, completion and restart',async({page})=>{
  await page.goto('/');
  const home=page.locator('main.planner');
  await home.getByText('Tomorrow',{exact:true}).click();
  await home.getByText('Quick note',{exact:true}).click();
  await page.locator('.capture textarea').fill('Follow up');
  await page.getByText('Save and return').click();
  await home.getByText('Process inbox',{exact:true}).click();
  const date=await page.evaluate(()=>{
    const d=new Date();d.setDate(d.getDate()+1);
    return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10);
  });
  await expect(home.getByLabel('Work date')).toHaveValue(date);
  await home.getByText('Add task to note').click();
  await expect(home.locator('.triage')).toContainText('Inbox reviewed');
  const task=home.getByRole('checkbox',{name:'Follow up'});
  await task.click();
  await expect(task).toHaveCount(0);
  await page.reload();
  await home.getByText('Process inbox',{exact:true}).click();
  await expect(home.locator('.triage')).toContainText('Inbox reviewed');
  await home.getByText('Scheduled',{exact:true}).click();
  await expect(home.locator('.folder-work>.plan-link')).toHaveCount(1);
  await expect(home.locator('.plan-done')).toContainText('Follow up');
});
test('completion keeps a priority and compact review excludes its own journal',async({page})=>{
  await page.goto('/');
  const home=page.locator('main.planner');
  await home.getByText('Write journal').click();
  await page.locator('.moc-document').fill('Before review');
  await page.locator('.return-planner').click();
  const input=home.getByLabel('New task');
  await input.fill('Publish update');
  await input.press('Enter');
  await home.getByLabel('Priority · Publish update').click();
  await home.getByRole('checkbox',{name:'Publish update'}).click();
  await expect(home.locator('.progress-metric')).toContainText('1/1');
  await expect(home.locator('.priority-filter')).toContainText('1/3');
  await expect(home.locator('.priority-filter')).toContainText('1 done');
  await home.getByText('Review day',{exact:true}).click();
  await home.getByLabel('Reflection').fill('Sent on time');
  await home.getByText('Finish day',{exact:true}).click();
  await expect(home.getByRole('status')).toContainText('Review saved');
  await home.getByText('Write journal').click();
  const journal=page.locator('.moc-document');
  await expect(journal).toContainText('Before review');
  await expect(journal).toContainText('Sent on time');
  await expect(journal).toContainText('Notes 1');
  await expect(journal).not.toContainText('Publish update');
});
test('project labels, context and return after opening a reference',async({page})=>{
  await page.addInitScript(()=>{
    if(localStorage.getItem('notes.demo.v3'))return;
    localStorage.setItem('notes.demo.v3',JSON.stringify({
      folders:[{id:'quicknotes',name:'QuickNotes'},{id:'alpha',name:'Alpha'}],
      tags:[{id:'doc',name:'Tài liệu',color:2},{id:'ux',name:'Design',color:4},{id:'decision',name:'Quyết định',color:1}],
      notes:[]
    }));
    localStorage.setItem('notes.preferences.v2',JSON.stringify({startHere:true}));
  });
  await page.goto('/');
  const home=page.locator('main.planner');
  await home.getByText('This week',{exact:true}).click();
  await home.getByLabel('Filter by folder').selectOption('alpha');
  await home.getByText('Documents',{exact:true}).click();
  await page.keyboard.press('Control+Alt+n');
  const form=page.locator('.capture');
  await expect(form.getByLabel('Save in')).toHaveValue('alpha');
  await expect(form).toContainText('Tài liệu');
  await form.getByText('Tags',{exact:false}).click();
  await form.getByText('Design',{exact:true}).click();
  await form.getByText('Quyết định',{exact:true}).click();
  await form.locator('textarea').fill('Design principles');
  await form.getByText('Save and return').click();
  await home.locator('.folder-work').getByText('Design principles',{exact:true}).click();
  await expect(page.locator('.note-tags')).toContainText('Design');
  await page.keyboard.press('Alt+ArrowLeft');
  await expect(home.getByText('Documents',{exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(home.getByText('This week',{exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(home.getByLabel('Filter by folder')).toHaveValue('alpha');
  await home.getByText('Decisions',{exact:true}).click();
  await expect(home.locator('.folder-work')).toContainText('Design principles');
  await page.reload();
  await expect(home.locator('.resume-panel')).toContainText('Design principles');
});


test('return restores scroll, expanded rows, and opens the selected checklist line',async({page})=>{
  await page.setViewportSize({width:1130,height:610});
  await page.goto('/');
  const home=page.locator('main.planner');
  const input=home.getByLabel('New task');
  for(let i=1;i<=10;i++){
    await input.fill('Item '+i);
    await input.press('Enter');
    await expect(input).toHaveValue('');
  }
  await home.locator('.tasks-panel .planner-more').click();
  const last=home.locator('.tasks-panel').getByText('Item 10',{exact:true});
  await last.scrollIntoViewIfNeeded();
  const top=await home.evaluate(node=>node.scrollTop);
  expect(top).toBeGreaterThan(0);
  await last.click();
  await expect(page.locator('.editor-plan')).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>window.getSelection()?.anchorNode?.parentElement?.closest('li')?.textContent)).toContain('Item 10');
  await page.locator('.return-planner').click();
  await expect(last).toBeInViewport();
  await expect.poll(()=>home.evaluate(node=>Math.abs(node.scrollTop))).toBeCloseTo(top,0);
});

for(const theme of ['dark','light']){
  test('planner and review fit a narrow window in '+theme,async({page})=>{
    await page.setViewportSize({width:400,height:740});
    await page.addInitScript(theme=>{
      localStorage.setItem('notes.preferences.v2',JSON.stringify({startHere:true,theme}));
    },theme);
    await page.goto('/');
    const home=page.locator('main.planner');
    await expect(home.locator('.tasks-panel')).toBeVisible();
    await expect(page.locator('[data-pleiades-theme]').first()).toHaveAttribute('data-pleiades-theme',theme);
    const task=home.getByLabel('New task');
    await task.fill('A long task title '.repeat(8));
    await task.press('Enter');
    await expect(home.locator('.plan-star')).toBeVisible();
    const overflow=()=>home.evaluate(node=>node.scrollWidth-node.clientWidth);
    expect(await overflow()).toBeLessThanOrEqual(1);
    await home.getByText('Review day',{exact:true}).click();
    await expect(home.getByText('Finish day',{exact:true})).toBeVisible();
    expect(await overflow()).toBeLessThanOrEqual(1);
  });
}
