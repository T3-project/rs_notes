import { invoke, isTauri } from '@tauri-apps/api/core';
import type { LibraryInfo, NotePage, NoteQuery, NoteSummary, OpenNote } from '../types';
import { validateRichDocument } from './schema';
export const native = isTauri();
export const QUICK = 'quicknotes';
type Request = { op: string; [key: string]: unknown };
export async function request<T = unknown>(request: Request): Promise<T> {
  if (native) return invoke<T>('library', { request });
  const { preview } = await import('./preview');
  return preview(request) as T;
}
export function exchange<T = string | null>(request: Request) {
  return invoke<T>('exchange', { request });
}
export const queryPage = (q: NoteQuery, offset = 0, locate?: string, after?: NoteSummary) =>
  request<NotePage>({ op: 'page', ...q, offset, locate, after });
export const queryIds = (q: NoteQuery) => request<string[]>({ op: 'page', ...q, idsOnly: true });
export const getNote = async (id: string) => {
  const data = await request<OpenNote>({ op: 'get', id });
  validateRichDocument(data.note.content);
  return data;
};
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
  if (!native && localStorage.getItem('notes.demo.v3') === null) {
    const { icons } = await addStarter();
    initial = { ...initial, starterAdded: true, folderIcons: { ...icons, ...initial?.folderIcons } };
  }
  return initial;
}
