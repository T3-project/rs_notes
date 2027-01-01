import { expect, test } from 'vitest';
import { newNote } from './model';
import { periodTasks, priorityIndex, priorityKey, scheduleInbox, dayKey, eachTask, interval, journalId, range, schedule, shift, updateTask } from './planner';
import { visibleTags } from './card-layout';

test('plans are civil dates and weeks start on Monday',()=>{
  expect(range('2027-01-01','week')).toEqual({from:'2026-12-28',until:'2027-01-04'});
  expect(shift('2028-02-28',1)).toBe('2028-02-29');
  expect(interval(schedule('2028-02-29','month'))).toEqual({from:'2028-02-01',until:'2028-03-01'});
  expect(shift('2027-03-14',1)).toBe('2027-03-15');
  expect(journalId('2026-12-31')).not.toBe(journalId('2027-01-01'));
});
test('only the target nested task changes and stale positions are rejected',()=>{
  const note=newNote('quicknotes');
  const attrs={plan:'week:2026-12-28',checked:false};
  note.content={type:'doc',content:[{type:'taskList',content:[{type:'taskItem',attrs:{checked:false},content:[
    {type:'paragraph'},{type:'taskList',content:[{type:'taskItem',attrs,content:[{type:'paragraph'}]}]},
  ]}]}]};
  const task={...note,ordinal:1,plan:attrs.plan,label:'',finished:null};
  updateTask(note,task,{checked:true});
  const items:unknown[]=[];
  eachTask(note.content,item=>items.push(item.attrs));
  expect(items).toEqual([{checked:false},{...attrs,checked:true,finished:dayKey()}]);
  expect(()=>updateTask(note,{...task,revision:0},{checked:false})).toThrow();
  expect(()=>updateTask(note,{...task,ordinal:0},{checked:true})).toThrow();
});
test('quiet view keeps actual deadlines and custom labels',()=>{
  const note={...newNote('quicknotes'),tagIds:['builtin:todo','builtin:time','builtin:draft','work']};
  expect(visibleTags(note,true)).toEqual(['work']);
  expect(visibleTags(note,false)).toEqual(note.tagIds);
  expect(visibleTags({...note,timers:{'builtin:time':{started:1,ended:null}}},true)).toEqual(['builtin:time','work']);
});

test('completion keeps its star and overdue work counts once across the day and week',()=>{
  const today='2027-01-01';
  const task={...newNote('quicknotes'),ordinal:0,plan:'day:'+today,label:'Review',finished:null};
  const old={...task,ordinal:1,plan:'day:2026-12-30'};
  const complete={...task,ordinal:2,finished:today};
  const tasks=[task,old,complete];
  const saved={[today]:tasks.map(priorityKey)};
  expect(priorityIndex(tasks,saved,today).get(today)).toEqual(saved[today]);
  for(const span of ['day','week'] as const){
    const result=periodTasks(tasks,today,span,today);
    expect(result).toMatchObject({total:3,remaining:2,waiting:[old],planned:[task],done:[complete]});
  }
  expect(priorityIndex([{...old,plan:'day:2027-01-02'}],saved,today).get(today)).toBeUndefined();
});
test('inbox scheduling is idempotent after reopening, editing the title or completing the task',()=>{
  const note={...newNote('quicknotes'),title:'Research'};
  expect(scheduleInbox(note,'2027-01-02')).toBe(true);
  note.title='New title';
  eachTask(note.content,n=>{expect(n.attrs?.plan).toBe('day:2027-01-02');n.attrs!.checked=true});
  expect(scheduleInbox(note,'2027-01-03')).toBe(false);
  expect(note.content.content?.filter(n=>n.type==='taskList')).toHaveLength(1);
});
