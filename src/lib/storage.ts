import { t } from './i18n';
import { groupKey } from './tag-groups';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { LibraryInfo, NotePage, NoteQuery, NoteSummary, OpenNote } from '../types';
import { validateRichDocument } from './schema';
export const native = isTauri();
export const QUICK = 'quicknotes';
type Request = { op: string; [key: string]: unknown };
export async function request<T = unknown>(request: Request): Promise<T> {
  const result= native ? await invoke<T>('library',{request}) : (await import('./preview')).preview(request) as T;
  if(request.op==='info') {
    const info=result as LibraryInfo;
    // The invisible separator keeps built-in groups distinct from same-named custom groups.
    const labels = new Map([['\x01time',t('Time','Thời gian')],['\x01state',t('Status','Trạng thái')],['\x01category',t('Category','Phân loại')]]);
    for(const tag of info.tags) {
      if(tag.id==='builtin:time') tag.name=t('No deadline','Vô thời hạn');
      if(tag.group && labels.has(tag.group)) tag.group='\u2063Notes · '+labels.get(tag.group);
    }
    for(const group of info.tagGroups??[]) if(labels.has(group.key)) group.key=groupKey('\u2063Notes · '+labels.get(group.key));
  }
  return result;
}
export function exchange<T = string | null>(request: Request) {
  return invoke<T>('exchange', { request });
}
export const queryPage = (q: NoteQuery, offset = 0, locate?: string, after?: NoteSummary) =>
  request<NotePage>({ op: 'page', ...q, offset, locate, after });
export const queryIds = (q: NoteQuery) => request<string[]>({ op: 'page', ...q, idsOnly: true });
export async function getNote(id: string): Promise<OpenNote>;
export async function getNote(id: string, optional: true): Promise<OpenNote | null>;
export async function getNote(id: string, optional = false) {
  const data = await request<OpenNote | null>({ op: 'get', id, optional });
  if (!data) return null;
  validateRichDocument(data.note.content);
  return data;
}
export async function addStarter() {
  const { starterPack } = await import('./starter');
  const { icons, items, note } = starterPack(await request<LibraryInfo>({ op: 'info' }));
  validateRichDocument(note.content);
  await request({ op: 'starter', items, note });
  return { icons, note };
}

export let initial: Record<string, any> | null = null;
export async function preferences() {
  initial = await request({ op: 'prefs' });
  if (!native && !initial && localStorage.getItem('notes.demo.v3') === null)
    initial = { startHere:true, tagsOpen:false };
  return initial;
}
