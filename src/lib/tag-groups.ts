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
  if (index >= 0) return group.order[index + 1] ?? (group.cycle ? group.order[0] : undefined);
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

export function matchesDeadline(note: NoteSummary, filter: Filters['deadline'], now: number) {
  if (!filter) return true;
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
