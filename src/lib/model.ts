import type { JSONContent } from '@tiptap/core';
import type { NoteDocument } from '../types';
export const emptyDocument = (): JSONContent => ({ type: 'doc', content: [{ type: 'paragraph' }] });
export function newNote(folderId: string, now = new Date().toISOString()): NoteDocument {
  return {
    id: crypto.randomUUID(),
    folderId,
    title: '',
    content: emptyDocument(),
    preview: '',
    tagIds: [],
    revision: 1,
    createdAt: now,
    updatedAt: now,
    pinned: false,
    archivedAt: null,
  };
}

// Inspect the document itself: an image or a link may have no text preview.
export function isBlankNote({ title, content }: NoteDocument) {
  return (
    !title.trim() &&
    (content.content ?? []).every(
      (block) =>
        block.type === 'paragraph' &&
        (block.content ?? []).every((node) => node.type === 'text' && !node.text?.trim())
    )
  );
}

export const foldText = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLocaleLowerCase('vi');
export const normalizeSearch = (value: string) => foldText(value).trim();
export type SortOrder = 'created' | 'updated' | 'title';
export interface Filters {
  folders?: string[][];
  tagSets?: string[][];
  titles?: string[][];
  texts?: string[][];
  deadlineSets?: NonNullable<Filters['deadline']>[][];
  expression?: string;
  tags: string[];
  deadline?: 'open' | 'soon' | 'overdue' | 'completed' | 'unlimited' | 'running' | 'stopped';
  field?: 'both' | 'title' | 'body';
  pinned?: boolean;
  folder?: string;
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
}

export function toggleId(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id];
}

const two = (n: number) => String(n).padStart(2, '0');
export function creationTime(iso: string) {
  const d = new Date(iso);
  return (
    two(d.getHours()) +
    ':' +
    two(d.getMinutes()) +
    ' ' +
    two(d.getDate()) +
    '/' +
    two(d.getMonth() + 1) +
    '/' +
    two(d.getFullYear() % 100)
  );
}
