import { invoke, isTauri } from '@tauri-apps/api/core';
import type { NotePage, NoteQuery, NoteSummary, OpenNote } from '../types';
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
export let initial: Record<string, any> | null = null;
export async function preferences() {
  initial = await request({ op: 'prefs' });
  return initial;
}
