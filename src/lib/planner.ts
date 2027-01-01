import type { JSONContent } from '@tiptap/core';
import type { NoteDocument } from '../types';
import { currentLanguage, t } from './i18n';

export type Span = 'day' | 'week' | 'month';
export type Range = { from: string; until: string };
type Source = Pick<NoteDocument, 'id' | 'folderId' | 'title'>;
export type Planned = Source & { ordinal: number; revision: number; plan: string; finished: string | null; label: string };
export type Due = Source & { dueAt: number; completedAt?: number | null; label: string; tag: string };
export type Activity = Source & Pick<NoteDocument, 'createdAt' | 'updatedAt' | 'preview'>;
export type ProjectProgress = { id:string; total:number; done:number };
export type Overview = {
  tasks: Planned[]; deadlines: Due[]; notes: Activity[];
  projects: ProjectProgress[]; scheduled: string[];
};

export function dayKey(date = new Date()) {
  const pad = (x: number) => String(x).padStart(2, '0');
  return date.getFullYear() + '-' + pad(date.getMonth()+1) + '-' + pad(date.getDate());
}
export const asDate = (day: string) => new Date(day + 'T12:00:00');
export function shift(day: string, count: number) {
  const d = asDate(day);
  d.setDate(d.getDate() + count);
  return dayKey(d);
}
export function range(day: string, span: Span): Range {
  if (span === 'month') {
    const d = asDate(day);
    d.setDate(1);
    const from = dayKey(d);
    d.setMonth(d.getMonth()+1);
    return { from, until: dayKey(d) };
  }
  const from = span === 'week' ? shift(day, -((asDate(day).getDay()+6)%7)) : day;
  return { from, until: shift(from, span === 'week' ? 7 : 1) };
}
export function interval(plan: string) {
  const [span, day] = plan.split(':');
  return range(day, span as Span);
}
export function schedule(day: string, span: Span) {
  return span + ':' + range(day, span).from;
}
export function pretty(day: string, options: Intl.DateTimeFormatOptions = {day:'numeric',month:'short'}) {
  return asDate(day).toLocaleDateString(currentLanguage() === 'vi' ? 'vi-VN' : 'en-US', options);
}
export function periodLabel(day: string, span: Span) {
  if (span === 'month') return pretty(day, {month:'long',year:'numeric'});
  if (span === 'week') {
    const {from,until} = range(day, span);
    return pretty(from) + ' – ' + pretty(shift(until,-1));
  }
  return pretty(day,{weekday:'long',day:'numeric',month:'long'});
}
export function presets(today: string) {
  return [
    [schedule(today,'day'),t('Today','Hôm nay')],
    [schedule(shift(today,1),'day'),t('Tomorrow','Ngày mai')],
    [schedule(today,'week'),t('This week','Tuần này')],
    [schedule(today,'month'),t('This month','Tháng này')],
  ];
}
export function planLabel(plan: string, today: string) {
  const [span,day] = plan.split(':');
  return presets(today).find(([key])=>key===plan)?.[1] ??
    (span==='day' ? pretty(day) : periodLabel(day,span as Span));
}
export const within = (date: string, r: Range) => date >= r.from && date < r.until;

// Use the same preorder as Rust, including nested and unscheduled items.
export function eachTask(node: JSONContent, visit: (node: JSONContent) => void) {
  if (node.type === 'taskItem') visit(node);
  node.content?.forEach(child => eachTask(child, visit));
}
export function updateTask(note: NoteDocument, task: Planned, patch: {plan?: string | null; checked?: boolean}) {
  if (note.id !== task.id || task.revision !== note.revision || note.archivedAt)
    throw Error(t('The note changed. Review it and try again.', 'Ghi chú đã thay đổi. Hãy xem lại và thử lại.'));
  let index = 0;
  let changed = false;
  eachTask(note.content, node => {
    if (index++ !== task.ordinal || node.attrs?.plan !== task.plan) return;
    changed = true;
    node.attrs = { ...node.attrs, ...patch };
    if (patch.checked !== undefined || patch.plan === null)
      node.attrs.finished = patch.checked ? dayKey() : null;
  });
  if (!changed) throw Error(t('Task not found','Không tìm thấy việc'));
  note.updatedAt = new Date().toISOString();
  return note;
}

// A stable per-library key survives renaming, folder moves and concurrent opens.
export const journalId = (day: string) => 'adf76f02-8585-492d-a62e-0000' + day.replaceAll('-', '');

// Keep keys compatible with the first planner release. Never store task text in preferences.
export function priorityKey(item: Planned) {
  let fingerprint=0;
  for(let i=0;i<item.label.length;i++) fingerprint=(Math.imul(fingerprint,31)+item.label.charCodeAt(i))|0;
  return item.id+'/'+item.ordinal+'/'+fingerprint;
}

export function priorityDate(item: Planned, today: string) {
  if(item.finished) return item.finished;
  if(interval(item.plan).until<=today) return today;
  return item.plan.startsWith('day:') ? item.plan.slice(4) : '';
}

export function priorityIndex(tasks: Planned[], saved: Record<string,string[]>, today:string) {
  const valid = new Map<string,Set<string>>();
  for(const item of tasks) {
    const date=priorityDate(item,today);
    if(!date || !saved[date]?.length) continue;
    if(!valid.has(date)) valid.set(date,new Set());
    valid.get(date)!.add(priorityKey(item));
  }
  return new Map(Array.from(valid,([date,keys])=>[date,saved[date].filter(k=>keys.has(k)).slice(0,3)]));
}

export function periodTasks(tasks:Planned[], day:string, span:Span, today:string) {
  const period=range(day,span);
  const waiting:Planned[]=[], planned:Planned[]=[], done:Planned[]=[];
  for (const item of tasks) {
    if(item.finished) {
      if(within(item.finished,period)) done.push(item);
      continue;
    }
    const when=interval(item.plan);
    if(when.until<=today && within(today,period)) waiting.push(item);
    else if(when.from<period.until && when.until>period.from &&
      (span==='month'||item.plan.startsWith('day:')||span==='week'&&item.plan.startsWith('week:'))) planned.push(item);
  }
  planned.sort((a,b)=>interval(a.plan).from.localeCompare(interval(b.plan).from));
  const remaining=planned.length+waiting.length;
  return {waiting,planned,done,remaining,total:remaining+done.length};
}

// A duplicate can otherwise be produced by a second window or stale inbox page.
export function scheduleInbox(note:NoteDocument,date:string) {
  let scheduled=false;
  eachTask(note.content,node=>{if(node.attrs?.plan)scheduled=true});
  if(scheduled) return false;
  const text=note.title.trim()||note.preview.trim();
  if(!text) throw Error(t('Give the note a title first','Hãy đặt tên cho ghi chú trước'));
  (note.content.content??=[]).push({type:'taskList',content:[
    {type:'taskItem',attrs:{checked:false,plan:schedule(date,'day')},
      content:[{type:'paragraph',content:[{type:'text',text}]}]}
  ]});
  note.updatedAt=new Date().toISOString();
  return true;
}
