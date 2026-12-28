import { currentLanguage, t } from './i18n';
import type { JSONContent } from '@tiptap/core';
import type { Note, View, Workspace } from '../types';
import { validateRichDocument } from './schema';

export const emptyDocument = (): JSONContent => ({ type: 'doc', content: [{ type: 'paragraph' }] });
export const ROOT_FOLDER = 'rs_notes-root';
export const MAX_NOTES = 20000;
export const MAX_FOLDERS = 1000;
export const MAX_SNAPSHOT_BYTES = 64 * 1024 * 1024;

export function newNote(folderId: string, now = new Date().toISOString()): Note {
  return { id: crypto.randomUUID(), folderId, title: '', content: emptyDocument(), plainText: '', createdAt: now, updatedAt: now, pinned: false, deletedAt: null };
}

export const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').trim();

const searchText = new WeakMap<Note, string>();

export function visibleNotes(workspace: Workspace, view: View, query: string, sort: 'updated' | 'title' = 'updated'): Note[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  return workspace.notes.filter(note => {
    if (view === 'trash' ? !note.deletedAt : !!note.deletedAt) return false;
    if (view === 'pinned' && !note.pinned) return false;
    if (view.startsWith('folder:') && note.folderId !== view.slice(7)) return false;
    if (!words.length) return true;
    let haystack = searchText.get(note);
    if (haystack === undefined) {
      haystack = normalizeSearch(note.title + ' ' + note.plainText);
      searchText.set(note, haystack);
    }
    return words.every(word => haystack.includes(word));
  }).sort((a, b) => {
    if (view !== 'trash' && a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
    if (sort === 'title') return (a.title || t('New note', 'Ghi chú mới')).localeCompare(b.title || t('New note', 'Ghi chú mới'), currentLanguage());
    return Date.parse(view === 'trash' ? b.deletedAt! : b.updatedAt) - Date.parse(view === 'trash' ? a.deletedAt! : a.updatedAt);
  });
}

const monthLabels = new Map<string, Intl.DateTimeFormat>();

export function noteGroup(note: Note, view: View, now = new Date()): string {
  if (note.pinned && view !== 'trash') return t('Pinned', 'Đã ghim');
  const date = new Date(view === 'trash' ? note.deletedAt! : note.updatedAt);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((today - day) / 86_400_000);
  if (diff <= 0) return t('Today', 'Hôm nay');
  if (diff === 1) return t('Yesterday', 'Hôm qua');
  if (diff < 7) return t('Previous 7 days', '7 ngày qua');
  if (diff < 30) return t('Previous 30 days', '30 ngày qua');
  const locale = t('en-US', 'vi-VN');
  let formatter = monthLabels.get(locale);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric' });
    monthLabels.set(locale, formatter);
  }
  return formatter.format(date);
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const nodeTypes = new Set(['doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem', 'blockquote', 'codeBlock', 'hardBreak', 'horizontalRule', 'table', 'tableRow', 'tableCell', 'tableHeader']);
const markTypes = new Set(['bold', 'italic', 'underline', 'strike', 'code', 'link']);

function validateDocument(value: unknown, depth = 0): asserts value is JSONContent {
  if (depth > 80 || !object(value) || typeof value.type !== 'string' || !nodeTypes.has(value.type)) throw new Error(t('Unsupported note format.', 'Định dạng nội dung ghi chú không được hỗ trợ.'));
  if ('text' in value && typeof value.text !== 'string') throw new Error(t('Invalid text content.', 'Nội dung văn bản không hợp lệ.'));
  if (value.type === 'text' && typeof value.text !== 'string') throw new Error(t('Missing text content.', 'Nội dung văn bản bị thiếu.'));
  if ('attrs' in value && !object(value.attrs)) throw new Error(t('Invalid content attributes.', 'Thuộc tính nội dung không hợp lệ.'));
  if ('marks' in value) {
    if (!Array.isArray(value.marks)) throw new Error(t('Invalid text formatting.', 'Định dạng văn bản không hợp lệ.'));
    for (const mark of value.marks) {
      if (!object(mark) || typeof mark.type !== 'string' || !markTypes.has(mark.type)) throw new Error(t('Unsupported text formatting.', 'Định dạng văn bản không được hỗ trợ.'));
      if (mark.type === 'link' && object(mark.attrs) && typeof mark.attrs.href === 'string' && !/^(https?:\/\/|mailto:|tel:|#)/i.test(mark.attrs.href)) throw new Error('Bản sao lưu chứa liên kết không an toàn.');
    }
  }
  if ('content' in value) {
    if (!Array.isArray(value.content)) throw new Error(t('Invalid note structure.', 'Cấu trúc ghi chú không hợp lệ.'));
    for (const child of value.content) validateDocument(child, depth + 1);
  }
}

export function validateWorkspace(value: unknown): Workspace {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.folders) || !Array.isArray(value.notes)) throw new Error(t('Expected a version 1 rs_notes backup.', 'Đây không phải bản sao lưu rs_notes phiên bản 1.'));
  if (value.folders.length < 1 || value.folders.length > MAX_FOLDERS || value.notes.length > MAX_NOTES) throw new Error(t('Invalid number of folders or notes.', 'Số lượng thư mục hoặc ghi chú không hợp lệ.'));
  const folderIds = new Set<string>();
  for (const folder of value.folders) {
    if (!object(folder) || typeof folder.id !== 'string' || !validId(folder.id) || typeof folder.name !== 'string' || !folder.name.trim() || folder.name.length > 120 || folderIds.has(folder.id)) throw new Error(t('Invalid folder or duplicate folder ID.', 'Thư mục không hợp lệ hoặc trùng mã.'));
    folderIds.add(folder.id);
  }
  const ids = new Set<string>();
  for (const note of value.notes) {
    if (!object(note) || typeof note.id !== 'string' || !validId(note.id) || ids.has(note.id) || typeof note.folderId !== 'string' || !folderIds.has(note.folderId)) throw new Error(t('Invalid note or missing folder.', 'Ghi chú không hợp lệ hoặc tham chiếu thư mục bị thiếu.'));
    if (typeof note.title !== 'string' || note.title.length > 1000 || typeof note.plainText !== 'string' || typeof note.pinned !== 'boolean') throw new Error(t('Invalid note attributes.', 'Thuộc tính ghi chú không hợp lệ.'));
    for (const key of ['createdAt', 'updatedAt'] as const) {
      if (!validTimestamp(note[key])) throw new Error(t('Note dates must use ISO format, for example 2026-12-08T10:00:00.000Z.', 'Ngày của ghi chú phải có định dạng ISO, ví dụ 2026-12-08T10:00:00.000Z.'));
    }
    if (note.deletedAt !== null && !validTimestamp(note.deletedAt)) throw new Error(t('Invalid deletion date.', 'Ngày xoá ghi chú không hợp lệ.'));
    validateDocument(note.content);
    if (note.content.type !== 'doc') throw new Error(t('Missing note document.', 'Thiếu nội dung gốc của ghi chú.'));
    validateRichDocument(note.content);
    ids.add(note.id);
  }
  return value as unknown as Workspace;
}

function validTimestamp(value: unknown): boolean {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/.test(value) && Number.isFinite(Date.parse(value));
}

function validId(value: string): boolean {
  return value.length > 0 && new TextEncoder().encode(value).length <= 128 && !/[\u0000-\u001f\u007f]/.test(value);
}

/** Backups are merged as copies; existing notes and IDs are never overwritten. */
export function mergeBackup(current: Workspace, backup: Workspace): Workspace {
  const folderMap = new Map<string, string>();
  const folders = [...current.folders];
  for (const folder of backup.folders) {
    const existing = folders.find(f => normalizeSearch(f.name) === normalizeSearch(folder.name));
    const id = existing?.id ?? crypto.randomUUID();
    folderMap.set(folder.id, id);
    if (!existing) folders.push({ id, name: folder.name });
  }
  return { version: 1, folders, notes: [...current.notes, ...backup.notes.map(note => ({ ...note, id: crypto.randomUUID(), folderId: folderMap.get(note.folderId)! }))] };
}
