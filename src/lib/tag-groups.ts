import type { Deadline, NoteSummary, TagGroup } from '../types';
import type { Filters } from './model';
import { t } from './i18n';

export const groupKey = (name?: string | null) => (name ?? '').trim().normalize().toLowerCase();

export function policyFor(groups: TagGroup[] | undefined, tag: string) {
  return groups?.find((group) => group.order.includes(tag));
}

// Replacing a state keeps the chip in its original slot, even in a batch.
export function assignTag(ids: string[], groups: TagGroup[] | undefined, remove?: string, add?: string) {
  const policy = add && policyFor(groups, add);
  const state = policy && policy.kind === 'dynamic' ? ids.find((id) => policy.order.includes(id)) : undefined;
  const slot = remove && ids.includes(remove) ? remove : state;
  const result: string[] = [];
  for (const id of ids) {
    if (id === slot && add && !ids.includes(add)) result.push(add);
    if (id !== remove && (id !== state || id === add)) result.push(id);
  }
  if (add && !result.includes(add)) result.push(add);
  return result;
}

export function toggleFilter(ids: string[], groups: TagGroup[] | undefined, id: string) {
  return ids.includes(id) ? assignTag(ids, groups, id) : assignTag(ids, groups, undefined, id);
}

export function nextState(group: TagGroup | undefined, id: string) {
  if (group?.kind !== 'dynamic' || group.order.length < 2) return;
  const index = group.order.indexOf(id);
  if (index >= 0) return group.order[index + 1] ?? (group.cycle ? group.cycleStartTagId ?? group.order[0] : undefined);
}

const minute = 60_000;
const day = 1440 * minute;
const scales = { m: minute, h: 60 * minute, d: day, w: 7 * day };

export function durationMs(input: string) {
  const match = /^(\d+)\s*([mhdw])$/.exec(input.trim().toLowerCase());
  if (!match) return;
  const ms = Number(match[1]) * scales[match[2] as keyof typeof scales];
  if (ms > 0 && Number.isSafeInteger(ms)) return ms;
}

export function localDateTime(ms: number) {
  const date = new Date(ms);
  return new Date(ms - date.getTimezoneOffset() * minute).toISOString().slice(0, 16);
}

export function matchesDeadline(note: NoteSummary, filter: Filters['deadline'], now: number, groups?:TagGroup[]) {
  if (!filter) return true;
  if(filter==='running' || filter==='stopped') return Object.values(note.timers??{}).some(timer=>
    (timer.ended==null)===(filter==='running'));
  if(filter==='unlimited') return note.tagIds.some(tag=>policyFor(groups,tag)?.kind==='temporal' && !note.timers?.[tag] && !note.deadlines?.[tag]);
  return Object.values(note.deadlines ?? {}).some(({ dueAt, completedAt }) => {
    if (completedAt != null) return filter === 'completed';
    return filter === 'open' || (filter === 'overdue' && dueAt <= now)
      || (filter === 'soon' && dueAt > now && dueAt <= now + day);
  });
}

function remaining(ms: number) {
  const minutes = Math.ceil(ms / minute);
  if (ms < minute) return Math.max(1, Math.ceil(ms / 1000)) + t('s', ' giây');
  const hours = Math.floor(minutes / 60);
  if (!hours) return minutes + t('m', ' phút');
  const [a, b] = hours < 24
    ? [hours + t('h', ' giờ'), minutes % 60 && minutes % 60 + t('m', ' phút')]
    : [Math.floor(hours / 24) + t('d', ' ngày'), hours % 24 && hours % 24 + t('h', ' giờ')];
  return b ? a + ' ' + b : a;
}

export function deadlineLabel(deadline: Deadline, now: number) {
  const { dueAt, mode, completedAt } = deadline;
  if (completedAt != null) return completedAt <= dueAt
    ? t('On time', 'Đúng hạn') : t('Completed late', 'Hoàn thành trễ');
  const delta = dueAt - now;
  if (delta <= 0) return delta === 0 ? t('Due now', 'Đến hạn') : t('Overdue ', 'Trễ ') + remaining(-delta);
  if (mode === 'deadline') return localDateTime(dueAt).replace('T', ' ');
  const time = remaining(delta);
  return t(time + ' left', 'Còn ' + time);
}

export const builtin=(id:string)=>id.startsWith('builtin:');
export const systemTags = [
  { id:'builtin:time',name:'No deadline',group:'\x01time',color:5 },
  { id:'builtin:todo',name:'Todo',group:'\x01state',color:5 },
  { id:'builtin:done',name:'Done',group:'\x01state',color:3 },
  { id:'builtin:draft',name:'Draft',group:'\x01category',color:6 },
];
export const systemGroups:TagGroup[]=[
  { key:'\x01time',kind:'temporal',cycle:false,order:['builtin:time'] },
  { key:'\x01state',kind:'dynamic',cycle:false,order:['builtin:todo','builtin:done'] },
];

export function normalizeTags(n:NoteSummary,groups:TagGroup[],history:string[]=[]) {
  const kinds=new Map(groups.flatMap(group=>group.order.map(id=>[id,group.kind] as const)));
  const ids=[...n.tagIds];
  for(const [kind,tag] of [['temporal','builtin:time'],['dynamic','builtin:todo'],['static','builtin:draft']]) {
    const matches=ids.filter(id=>(kinds.get(id)??'static')===kind);
    if(!matches.length) ids.push(tag);
    else if(matches.length>1 && ids.includes(tag) && !n.deadlines?.[tag] && !n.timers?.[tag] && !history.includes(tag))
      ids.splice(ids.indexOf(tag),1);
  }
  n.tagIds=ids;
}

export function elapsed(ms:number) {
  const seconds=Math.floor(Math.max(0,ms)/1000);
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(v=>String(v).padStart(2,'0')).join(':');
}
