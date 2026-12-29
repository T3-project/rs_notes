import { directoryKey, folderNameKey, validFolderName } from './folder-path';
import { imagePattern } from './images';
import { currentLanguage, t } from './i18n';
import type { JSONContent } from '@tiptap/core';
import type { Note, View, Workspace } from '../types';
import { validateRichDocument } from './schema';

export const emptyDocument = (): JSONContent => ({ type: 'doc', content: [{ type: 'paragraph' }] });
const LEGACY_ROOT = 'rs_notes-root';
export const MAX_NOTES = 20000;
export const MAX_FOLDERS = 1000;
export const MAX_SNAPSHOT_BYTES = 64 * 1024 * 1024;

export function emptyWorkspace(): Workspace {
  return { version: 1, folders: [], tags: [], notes: [] };
}

export function folderDestinations(workspace: Workspace, id: string) {
  return workspace.folders.filter(folder => folder.id !== id);
}

export function deleteFolder(
  workspace: Workspace, id: string, destination: string, trash: boolean | 'permanent',
  now = new Date().toISOString(), replacement?: string,
): Workspace {
  if (!workspace.folders.some(folder => folder.id === id)) return workspace;
  const folders = folderDestinations(workspace, id);
  const needsTarget = workspace.notes.some(note => note.folderId === id && (trash !== 'permanent' || note.deletedAt));
  if (!folders.length && needsTarget && replacement && validFolderName(replacement) && !conflictsWithFolder(workspace.folders, replacement)) {
    destination = crypto.randomUUID();
    folders.push({ id: destination, name: replacement });
  }
  if (needsTarget && !folders.some(folder => folder.id === destination)) return workspace;
  const notes = workspace.notes.filter(note => trash !== 'permanent' || note.folderId !== id || !!note.deletedAt).map(note => {
    if (note.folderId !== id) return note;
    // A trashed note still needs a valid folder for a later restore.
    if (note.deletedAt) return { ...note, folderId: destination };
    return { ...note, folderId: destination, deletedAt: trash ? now : null };
  });
  return { ...workspace, folders, notes };
}

export function newNote(folderId: string, now = new Date().toISOString()): Note {
  return { id: crypto.randomUUID(), folderId, title: '', content: emptyDocument(), plainText: '', createdAt: now, updatedAt: now, pinned: false, deletedAt: null };
}

// Images, dividers and tables can have an empty plain-text preview.
export function isBlankNote(note: Note): boolean {
  return !note.title.trim() && !note.plainText.trim() &&
    (note.content.content ?? []).every(block =>
      block.type === 'paragraph' && (block.content ?? []).every(node =>
        node.type === 'hardBreak' || (node.type === 'text' && !node.text?.trim())
      )
    );
}

export const normalizeSearch = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').trim();

const searchText = new WeakMap<Note, string>();

export function updateTags(notes: Note[], keys: Set<string>, remove?: string, add?: string): Note[] {
  return notes.map(note => {
    if (!keys.has(note.id) || note.deletedAt) return note;
    const current = note.tagIds ?? [];
    const next = current.filter(id => id !== remove);
    if (add && !next.includes(add)) {
      const position = remove ? current.indexOf(remove) : -1;
      next.splice(position < 0 ? next.length : position, 0, add);
    }
    if (next.length === current.length && current.every((id, i) => id === next[i])) return note;
    return { ...note, tagIds: next };
  });
}

export function matchesTag(note: Note, view: View) {
  if (view === 'untagged') return !note.tagIds?.length;
  return !view.startsWith('tag:') || !!note.tagIds?.includes(view.slice(4));
}

export type SortOrder = 'created' | 'updated' | 'title';
export interface Filters {
  tags: string[];
  field?: 'both' | 'title' | 'body';
  pinned?: boolean;
  includeTrash?: boolean;
  createdFrom?: string;
  createdTo?: string;
  updatedFrom?: string;
  updatedTo?: string;
}

export function toggleId(ids: string[], id: string) {
  return ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id];
}

const two = (n: number) => String(n).padStart(2, '0');
export function creationTime(iso: string) {
  const d = new Date(iso);
  return two(d.getHours()) + ':' + two(d.getMinutes()) + ' ' + two(d.getDate()) + '/' +
    two(d.getMonth()+1) + '/' + two(d.getFullYear()%100);
}
function within(iso: string, from?: string, to?: string) {
  if (!from && !to) return true;
  const d = new Date(iso);
  const local = String(d.getFullYear()).padStart(4,'0') + '-' + two(d.getMonth()+1) + '-' + two(d.getDate());
  return (!from || local >= from) && (!to || local <= to);
}

export function inScope(note: Note, view: View, filters: Filters) {
  return (view === 'trash' ? !!note.deletedAt : !note.deletedAt || !!filters.includeTrash)
    && matchesTag(note, view) && filters.tags.every(id => note.tagIds?.includes(id))
    && (!(view === 'pinned' || filters.pinned) || note.pinned)
    && (!view.startsWith('folder:') || note.folderId === view.slice(7))
    && within(note.createdAt, filters.createdFrom, filters.createdTo)
    && within(note.updatedAt, filters.updatedFrom, filters.updatedTo);
}

export function visibleNotes(workspace: Workspace, view: View, query: string, sort: SortOrder = 'updated', filters: Filters = {tags:[]}): Note[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  return workspace.notes.filter(note => {
    if (!inScope(note,view,filters)) return false;
    if (!words.length) return true;
    if (filters.field && filters.field !== 'both') {
      const text = normalizeSearch(filters.field === 'title' ? note.title : note.plainText);
      return words.every(word => text.includes(word));
    }
    let haystack = searchText.get(note);
    if (haystack === undefined) {
      haystack = normalizeSearch(note.title + ' ' + note.plainText);
      searchText.set(note, haystack);
    }
    return words.every(word => haystack.includes(word));
  }).sort((a, b) => {
    if (view !== 'trash' && a.pinned !== b.pinned) return Number(b.pinned) - Number(a.pinned);
    if (sort === 'title') return (a.title || t('New note', 'Ghi chú mới')).localeCompare(b.title || t('New note', 'Ghi chú mới'), currentLanguage());
    const date = (n: Note) => Date.parse(view === 'trash' ? n.deletedAt! : sort === 'created' ? n.createdAt : n.updatedAt);
    return date(b) - date(a);
  });
}

const monthLabels = new Map<string, Intl.DateTimeFormat>();

export function noteGroup(note: Note, view: View, now = new Date(), sort: SortOrder = 'updated'): string {
  if (note.pinned && view !== 'trash') return t('Pinned', 'Đã ghim');
  const date = new Date(view === 'trash' ? note.deletedAt! : sort === 'created' ? note.createdAt : note.updatedAt);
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

const nodeTypes = new Set(['noteImage','noteLink','doc', 'paragraph', 'text', 'heading', 'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem', 'blockquote', 'codeBlock', 'hardBreak', 'horizontalRule', 'table', 'tableRow', 'tableCell', 'tableHeader']);
const markTypes = new Set(['ink','highlight','bold', 'italic', 'underline', 'strike', 'code', 'link']);

function validateDocument(value: unknown, depth = 0): asserts value is JSONContent {
  if (depth > 80 || !object(value) || typeof value.type !== 'string' || !nodeTypes.has(value.type)) throw new Error(t('Unsupported note format.', 'Định dạng nội dung ghi chú không được hỗ trợ.'));
  if ('text' in value && typeof value.text !== 'string') throw new Error(t('Invalid text content.', 'Nội dung văn bản không hợp lệ.'));
  if (value.type === 'text' && typeof value.text !== 'string') throw new Error(t('Missing text content.', 'Nội dung văn bản bị thiếu.'));
  if ('attrs' in value && !object(value.attrs)) throw new Error(t('Invalid content attributes.', 'Thuộc tính nội dung không hợp lệ.'));
  const attrs = value.attrs;
  if (value.type === 'noteImage' && (!object(attrs) || typeof attrs.key !== 'string' || !imagePattern.test(attrs.key)
    || typeof attrs.caption !== 'string' || attrs.caption.length>1000 || typeof attrs.width !== 'number'
    || !Number.isInteger(attrs.width) || attrs.width<10 || attrs.width>100)) throw Error('Invalid image');
  if (value.type === 'noteLink' && (!object(attrs) || typeof attrs.id !== 'string' || !validId(attrs.id)
    || typeof attrs.label !== 'string' || attrs.label.length>1000)) throw Error('Invalid note link');
  if ('marks' in value) {
    if (!Array.isArray(value.marks)) throw new Error(t('Invalid text formatting.', 'Định dạng văn bản không hợp lệ.'));
    for (const mark of value.marks) {
      if (!object(mark) || typeof mark.type !== 'string' || !markTypes.has(mark.type)) throw new Error(t('Unsupported text formatting.', 'Định dạng văn bản không được hỗ trợ.'));
      if ((mark.type==='ink'||mark.type==='highlight') && (!object(mark.attrs) || typeof mark.attrs.color!=='number'
        || !Number.isInteger(mark.attrs.color) || mark.attrs.color<0 || mark.attrs.color>=8)) throw Error('Invalid color');
      if (mark.type === 'link' && object(mark.attrs) && typeof mark.attrs.href === 'string' && !/^(https?:\/\/|mailto:|tel:|#)/i.test(mark.attrs.href)) throw new Error('Bản sao lưu chứa liên kết không an toàn.');
    }
  }
  if ('content' in value) {
    if (!Array.isArray(value.content)) throw new Error(t('Invalid note structure.', 'Cấu trúc ghi chú không hợp lệ.'));
    for (const child of value.content) validateDocument(child, depth + 1);
  }
}

export function validateWorkspace(value: unknown, legacy = false): Workspace {
  if (!object(value) || value.version !== 1 || !Array.isArray(value.folders) || !Array.isArray(value.notes)) throw new Error(t('Expected a version 1 Notes backup.', 'Đây không phải bản sao lưu Notes phiên bản 1.'));
  if (value.folders.length > MAX_FOLDERS || value.notes.length > MAX_NOTES) throw new Error(t('Invalid number of folders or notes.', 'Số lượng thư mục hoặc ghi chú không hợp lệ.'));
  const folderIds = new Set<string>();
  const paths = new Set<string>();
  for (const folder of value.folders) {
    if (!object(folder) || typeof folder.id !== 'string' || !validId(folder.id) || typeof folder.name !== 'string' || !validFolderName(folder.name) || folderIds.has(folder.id)) throw new Error(t('Invalid folder or duplicate folder ID.', 'Thư mục không hợp lệ hoặc trùng mã.'));
    if (folder.id === LEGACY_ROOT && !legacy) throw Error('Invalid root folder');
    if (folder.id !== LEGACY_ROOT) {
      const key = directoryKey(folder.name);
      if (paths.has(key)) throw Error(t('Duplicate folder name.', 'Trùng tên thư mục.'));
      paths.add(key);
    }
    folderIds.add(folder.id);
  }
  const tagIds = new Set<string>();
  if (value.tags !== undefined) {
    if (!Array.isArray(value.tags)) throw new Error('Invalid tags');
    for (const tag of value.tags) {
      if (!object(tag) || typeof tag.id !== 'string' || !validId(tag.id) || tagIds.has(tag.id)
        || typeof tag.name !== 'string' || !tag.name.trim() || tag.name.length > 64
        || typeof tag.color !== 'number' || !Number.isInteger(tag.color) || tag.color < 0 || tag.color >= 8
        || (tag.shade !== undefined && (typeof tag.shade !== 'number' || !Number.isInteger(tag.shade) || tag.shade < 8 || tag.shade >= 24)))
        throw new Error(t('Invalid tag.', 'Thẻ không hợp lệ.'));
      tagIds.add(tag.id);
    }
  }
  const ids = new Set<string>();
  for (const note of value.notes) {
    if (!object(note) || typeof note.id !== 'string' || !validId(note.id) || ids.has(note.id) || typeof note.folderId !== 'string' || !folderIds.has(note.folderId)) throw new Error(t('Invalid note or missing folder.', 'Ghi chú không hợp lệ hoặc tham chiếu thư mục bị thiếu.'));
    if (typeof note.title !== 'string' || note.title.length > 1000 || typeof note.plainText !== 'string' || typeof note.pinned !== 'boolean') throw new Error(t('Invalid note attributes.', 'Thuộc tính ghi chú không hợp lệ.'));
    for (const key of ['createdAt', 'updatedAt'] as const) {
      if (!validTimestamp(note[key])) throw new Error(t('Note dates must use ISO format, for example 2026-12-08T10:00:00.000Z.', 'Ngày của ghi chú phải có định dạng ISO, ví dụ 2026-12-08T10:00:00.000Z.'));
    }
    if (note.deletedAt !== null && !validTimestamp(note.deletedAt)) throw new Error(t('Invalid deletion date.', 'Ngày xoá ghi chú không hợp lệ.'));
    if (note.tagIds !== undefined && (!Array.isArray(note.tagIds) || note.tagIds.some(id => !tagIds.has(id)) ||
      new Set(note.tagIds).size !== note.tagIds.length)) throw new Error(t('Invalid tags.', 'Thẻ không hợp lệ.'));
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

export function conflictsWithFolder(folders: Workspace['folders'], name: string, except?: string) {
  const key = directoryKey(name);
  return folders.some(f => f.id !== except && (folderNameKey(f.name) === folderNameKey(name) ||
    directoryKey(f.name) === key));
}

// Remap only links within a copied group. A foreign ID is never enough
// evidence to attach an imported link to an unrelated local document.
export function copyContent(note: Note, ids: Map<string,string>, outside?: Map<string,string>) {
  const content = structuredClone(note.content);
  const visit = (node: JSONContent) => {
    if (node.type === 'noteLink' && node.attrs) {
      const target = node.attrs.id as string;
      if (ids.has(target)) node.attrs.id = ids.get(target);
      else if (outside) {
        if (!outside.has(target)) outside.set(target, 'unresolved-' + crypto.randomUUID());
        node.attrs.id = outside.get(target);
      }
    }
    node.content?.forEach(visit);
  };
  visit(content);
  return content;
}

/** Backups are merged as copies; existing notes and IDs are never overwritten. */
export function mergeBackup(current: Workspace, backup: Workspace): Workspace {
  const folderMap = new Map<string, string>();
  const folders = [...current.folders];
  for (const folder of backup.folders) {
    if (folder.id === LEGACY_ROOT) continue;
    const existing = folders.find(f => folderNameKey(f.name) === folderNameKey(folder.name));
    if (!existing && conflictsWithFolder(folders, folder.name)) {
      throw Error(t('Conflicting folder path', 'Trùng đường dẫn thư mục') + ': ' + folder.name);
    }
    const id = existing?.id ?? crypto.randomUUID();
    folderMap.set(folder.id, id);
    if (!existing) folders.push({ id, name: folder.name });
  }
  const tags = [...current.tags ?? []];
  const tagMap = new Map<string,string>();
  for (const tag of backup.tags ?? []) {
    const existing = tags.find(x => x.name.toLowerCase() === tag.name.toLowerCase());
    const id = existing?.id ?? crypto.randomUUID();
    if (!existing) tags.push({...tag,id});
    tagMap.set(tag.id,id);
  }
  const ids = new Map(backup.notes.map(note => [note.id, crypto.randomUUID()]));
  const outside = new Map<string,string>();
  const copies = backup.notes.map(note => {
    const content = copyContent(note, ids, outside);
    return {...note, content, id: ids.get(note.id)!, folderId: folderMap.get(note.folderId)!,
      tagIds: note.tagIds && [...new Set(note.tagIds.map(id => tagMap.get(id)!))]};
  });
  return { version: 1, folders, tags, notes: [...current.notes, ...copies] };
}

// A JSON archive has no loose files to keep on disk, so relocate all its
// root notes. For a vault only Trash needs a new home.
export type ChooseHome = (folders: Workspace['folders']) => Promise<string>;
export async function removeLegacyRoot(value: unknown, choose: ChooseHome, vault: boolean) {
  const workspace = validateWorkspace(value, true);
  const folders = workspace.folders.filter(f => f.id !== LEGACY_ROOT);
  const notes = workspace.notes.filter(n => !vault || n.folderId !== LEGACY_ROOT || n.deletedAt);
  if (notes.some(n => n.folderId === LEGACY_ROOT)) {
    const name = (await choose(folders)).trim();
    let target = folders.find(f => folderNameKey(f.name) === folderNameKey(name));
    if (!target) {
      target = {id: crypto.randomUUID(), name};
      folders.push(target);
    }
    for (const note of notes) if (note.folderId === LEGACY_ROOT) note.folderId = target.id;
  }
  return validateWorkspace({ ...workspace, folders, notes });
}
