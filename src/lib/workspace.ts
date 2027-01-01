import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { listen } from '@tauri-apps/api/event';
import type { JSONContent } from '@tiptap/core';
import { native, request } from './storage';
import { t } from './i18n';
import { validateRichDocument } from './schema';
import { fillTemplate, joinVariables } from './template-date';
import { newNote } from './model';
import type { EditorDocument } from '../types';
import { docToPlainText } from './export';

export const startup = new URLSearchParams(location.search);
export const detached = startup.has('settings');
export const initialView = startup.get('view')==='templates' ? 'templates' : startup.get('folder')
  ? 'folder:' + startup.get('folder')
  : startup.get('view') === 'archive'
    ? 'archive'
    : 'all';
export function task<T = void>(op: string, params: Record<string, unknown> = {}): Promise<T> {
  if (!native) {
    if (op === 'new' || op === 'settings') {
      const url = new URL(location.href);
      url.search = '';
      if (op === 'settings') url.searchParams.set('settings', String(params.section || 'general'));
      else if (params.id) {
        url.searchParams.set('note', String(params.id));
        if (params.template) url.searchParams.set('view','templates');
      }
      else {
        url.searchParams.set('blank', '1');
        if (params.folder) url.searchParams.set('folder', String(params.folder));
      }
      window.open(url.href, '_blank');
    }
    if (op === 'attach') {
      window.opener?.postMessage({ section: params.section }, location.origin);
      window.close();
    }
    if (op === 'quit') window.close();
    return Promise.resolve((op === 'claim') as T);
  }
  return invoke('window_task', { request: { op, ...params } });
}
export function closeWindow() {
  if (native) return getCurrentWindow().close();
  window.close();
  return Promise.resolve();
}
export function onNative<T>(name: string, fn: (payload: T) => void) {
  if (!native) return () => {};
  let stopped = false;
  const unregister = listen<T>('notes:' + name, (event) => {
    if (!stopped) fn(event.payload);
  });
  return () => {
    stopped = true;
    void unregister.then((f) => f());
  };
}
export interface Template {
  tagIds?:string[];
  id: string;
  name: string;
  folderId: string;
  title: string;
  revision: number;
}
export type Draft = Template & { content: JSONContent };
export async function readTemplate(item: Template): Promise<Draft> {
  const content = await request<JSONContent>({ op: 'templateContent', id: item.id, revision: item.revision });
  validateRichDocument(content);
  return { ...item, content };
}
export function fromTemplate(item: Draft, tags: string[], date = new Date()) {
  const fill=(s:string)=>fillTemplate(s,date);
  const note = newNote(item.folderId, date.toISOString());
  note.tagIds = [...new Set([...(item.tagIds??[]),...tags])];
  note.title = fill(item.title);
  let cursor: undefined | number;
  let pos = 0;
  const visit = (n: JSONContent): JSONContent[] => {
    if (n.type === 'text') {
      const raw = n.text ?? '';
      if (raw.includes('{{cursor}}') && cursor === undefined)
        cursor = pos + fill(raw.split('{{cursor}}')[0]).length;
      const text = fill(raw);
      pos += text.length;
      return text ? [{ ...n, text }] : [];
    }
    if (n.type === 'doc') return [{ ...n, content: n.content?.flatMap(visit) }];
    if (
      ['hardBreak', 'noteLink', 'fileLink', 'noteImage', 'diagram', 'mathInline', 'mathBlock', 'horizontalRule'].includes(n.type ?? '')
    ) {
      pos++;
      return [n];
    }
    pos++;
    if (n.type === 'taskItem' && n.attrs?.plan)
      n.attrs = { ...n.attrs, plan:null, finished:null, checked:false };
    const content = n.content && joinVariables(n.content).flatMap(visit);
    pos++;
    return [{ ...n, content }];
  };
  note.content = visit(structuredClone(item.content))[0];
  return { note, cursor };
}
export function blankTemplate(folderId: string): Draft {
  return {
    folderId,
    id: crypto.randomUUID(),
    revision: 0,
    name: '',
    title: '',
    content: newNote(folderId).content,
  };
}

function templateName(title: string, content: JSONContent) {
  const clean = (text: string) =>
    text.replace(/\{\{(?:date\}\}(?:[+-]\d+[dwmy])?|(?:time|cursor)\}\})/g, '').replace(/[\s\p{Cc}]+/gu, ' ').trim();
  const name = clean(title) || clean(docToPlainText(content)) || t('Untitled template', 'Mẫu chưa đặt tên');
  return Array.from(name).slice(0, 64).join('').trimEnd();
}

export function templateDocument(item: Draft): EditorDocument {
  const { id, title, folderId, revision, content, name } = item;
  // Older templates may have a separate menu label. Preserve it when editing their content.
  const customName = name && name !== templateName(title, content) ? name : undefined;
  return { ...newNote(folderId), id, title, revision, content, tagIds:item.tagIds??[], template: { customName } };
}

export function templateSnapshot(doc: EditorDocument): Draft {
  const { id, title, folderId, revision, content } = doc;
  return { id, title, folderId, revision, content, tagIds:doc.tagIds, name: doc.template?.customName || templateName(title, content) };
}
