import { directory, segment } from './folder-path';
import { parseRich } from './rich-markdown';
import { t } from './i18n';
import { MarkdownManager } from '@tiptap/markdown';
import { docToPlainText, markdownBody } from './export';
import { removeLegacyRoot, type ChooseHome, emptyWorkspace, emptyDocument, newNote, validateWorkspace } from './model';
import { richContentExtensions } from './schema';
import type { Note, Workspace } from '../types';

export interface VaultDocument {
  id: string;
  path: string | null;
  markdown: string;
  external: boolean;
}
export interface VaultIndex { workspace: Workspace; documents: VaultDocument[] }
export interface VaultData {
  index: VaultIndex | null;
  files: Record<string, string>;
  upgrading?: boolean;
}

const manager = new MarkdownManager({ extensions: richContentExtensions() });

function parseFile(markdown: string, note: Note) {
  if (!markdown.trim()) return emptyDocument();
  // Keep unsupported Markdown visible, including embeds, YAML and raw HTML.
  try {
    const content = parseRich(markdown, manager);
    if (!docToPlainText(content) && !content.content?.length) throw new Error('Empty parse');
    validateWorkspace({ version: 1, folders: [{ id: note.folderId, name: 'Markdown' }], notes: [{ ...note, tagIds: undefined, content }] });
    return content;
  } catch {
    return { type: 'doc', content: [{ type: 'codeBlock', content: [{ type: 'text', text: markdown }] }] };
  }
}

export type Relocation = { id: string; previous: string; choices: string[] };

// Offer exact byte matches only. Even a single candidate may actually
// be a different file with identical content, especially for blank notes.
export function findRelocations({ index, files }: VaultData): Relocation[] {
  if (!index) return [];
  const known = new Set(index.documents.map(d => d.path));
  const fresh = new Map<string,string[]>();
  for (const [path, text] of Object.entries(files)) {
    if (!path.includes("/") || known.has(path)) continue;
    if (!fresh.has(text)) fresh.set(text, []);
    fresh.get(text)!.push(path);
  }
  return index.documents.flatMap(d => {
    if (!d.path || Object.hasOwn(files, d.path)) return [];
    const choices = fresh.get(d.markdown);
    return choices ? [{ id: d.id, previous: d.path, choices }] : [];
  });
}

// Reconcile by relative path. The rich document cache is valid only while the
// corresponding Markdown still matches exactly, including line endings.
export function readVault({ index, files }: VaultData, moves = new Map<string,string>()): VaultIndex {
  const paths = Object.keys(files).filter(path => path.includes('/')).sort();
  if (!index && !paths.length) return { workspace: emptyWorkspace(), documents: [] };
  const old = index ? validateWorkspace(index.workspace) : null;
  const folders = old?.folders.slice() ?? [];
  const notes: Note[] = [];
  const documents: VaultDocument[] = [];
  const previous = new Map(index?.documents.map(doc => [doc.id, doc]));
  const used = new Set<string>();
  const moved = new Map(Array.from(moves, ([id,path]) => [path,id]));
  if (moved.size !== moves.size) throw Error('Duplicate relocation target');
  const now = new Date().toISOString();
  for (const note of old?.notes ?? []) {
    const doc = previous.get(note.id);
    if (!doc) throw new Error(t('The index is missing a note file.', 'Chỉ mục thiếu tệp ghi chú.'));
    // Only in-app Trash survives without a file. Missing live files were deleted externally.
    if (note.deletedAt) {
      notes.push(note);
      documents.push(doc);
      continue;
    }
    if (doc.path === null || !Object.hasOwn(files, doc.path)) continue;
    used.add(doc.path);
    const markdown = files[doc.path];
    if (markdown === doc.markdown) {
      notes.push(note);
      documents.push(doc);
    } else {
      const content = parseFile(markdown, note);
      notes.push({ ...note, content, updatedAt: now, plainText: docToPlainText(content) });
      documents.push({ ...doc, markdown, external: true });
    }
  }
  for (const path of paths) {
    if (used.has(path)) continue;
    const slash = path.lastIndexOf('/');
    const directory = path.slice(0, Math.max(0, slash));
    let folder = folders.find(f => f.name === directory);
    if (!folder) {
      folder = { id: crypto.randomUUID(), name: directory };
      folders.push(folder);
    }
    const id = moved.get(path);
    if (id) {
      const note = old?.notes.find(n => n.id === id);
      const prior = previous.get(id);
      if (!note || note.deletedAt || !prior?.path || Object.hasOwn(files, prior.path) || prior.markdown !== files[path])
        throw Error('Invalid relocation');
      const filename = path.slice(slash + 1);
      const title = prior.path.split('/').pop() === filename ? note.title : filename.slice(0,-3);
      notes.push({ ...note, folderId: folder.id, title });
      documents.push({ ...prior, path });
      continue;
    }
    const note = newNote(folder.id, now);
    note.title = path.slice(slash + 1, -3);
    note.content = parseFile(files[path], note);
    note.plainText = docToPlainText(note.content);
    notes.push(note);
    documents.push({ id: note.id, path, markdown: files[path], external: true });
  }
  return { workspace: validateWorkspace({ version: 1, tags: old?.tags, folders, notes }), documents };
}

// The raw Markdown fallback is a code block containing the entire file.
// StarterKit can append a trailing paragraph even without a text edit.
function literalSource(note: Note): string | undefined {
  const [first, ...rest] = note.content.content ?? [];
  if (first?.type !== 'codeBlock') return undefined;
  const raw = (first.content ?? []).map(child => child.text).join('');
  if (!rest.length || (rest.length === 1 && rest[0].type === 'paragraph' && !rest[0].content?.length)) return raw;
  return raw + '\n\n' + markdownBody({ type: 'doc', content: rest });
}

export function planVault(workspace: Workspace, previous: VaultIndex | null): VaultIndex {
  const docs = new Map(previous?.documents.map(doc => [doc.id, doc]));
  const oldNotes = new Map(previous?.workspace.notes.map(note => [note.id, note]));
  const oldFolders = new Map(previous?.workspace.folders.map(folder => [folder.id, folder.name]));
  const folders = new Map(workspace.folders.map(folder => [folder.id, folder.name]));
  const reserved = new Set(previous?.documents.map(doc => doc.path?.toLowerCase()));
  const suffixes = new Map<string, number>();
  const documents = workspace.notes.map(note => {
    const prior = docs.get(note.id);
    const old = oldNotes.get(note.id);
    const folder = folders.get(note.folderId)!;
    const sameContent = prior && old && (old.content === note.content || JSON.stringify(old.content) === JSON.stringify(note.content));
    // Real fenced blocks store only the inner code and still need fences.
    const literal = !sameContent && prior && old && literalSource(old) === prior.markdown;
    let markdown = sameContent ? prior.markdown
      : (literal ? literalSource(note) : undefined) ?? markdownBody(note.content);
    let path = prior?.path ?? null;
    if (note.deletedAt) path = null;
    else if (!path || !old || old.title !== note.title || old.folderId !== note.folderId || oldFolders.get(note.folderId) !== folder) {
      const prefix = directory(folder) + '/';
      const base = prefix + segment(note.title);
      path = base + '.md';
      const key = base.toLowerCase();
      let suffix = suffixes.get(key) ?? 2;
      while (reserved.has(path.toLowerCase()) && path !== prior?.path) path = base + ' (' + suffix++ + ').md';
      suffixes.set(key, suffix);
      reserved.add(path.toLowerCase());
    }
    if (path && (!sameContent || prior?.path !== path)) {
      const prefix = '../'.repeat(path.split('/').length-1);
      markdown = markdown.replace(/(\]\()(?:\.\.\/)*(\.notes\/assets\/[a-f0-9]{64}\.(?:jpg|png|gif|webp) "\d+%"\))/g,
        (_,start,key)=>start+prefix+key);
    }
    const external = Boolean(prior?.external && markdown === prior.markdown);
    return { id: note.id, path, markdown, external };
  });
  return { workspace, documents };
}

// Rewrite only the app's image destinations. Titles, captions, literal text,
// note links and loose files are independent of the metadata directory.
export async function prepareUpgrade(data: VaultData, choose: ChooseHome) {
  if (!data.upgrading || !data.index) return;
  const index = data.index;
  index.workspace = await removeLegacyRoot(index.workspace, choose, true);
  const ids = new Set(index.workspace.notes.map(note => note.id));
  const rewrite = (source: string) => source.replace(
    /(!\[(?:\\.|[^\]\\\n])*\]\((?:\.\.\/)*)\.rs_notes(?=\/assets\/[a-f0-9]{64}\.(?:jpg|png|gif|webp) "\d{1,3}%"\))/g, '$1.notes');
  index.documents = index.documents.filter(doc => ids.has(doc.id)).map(doc => {
    if (doc.path && Object.hasOwn(data.files, doc.path)) data.files[doc.path] = rewrite(data.files[doc.path]);
    return { ...doc, markdown: rewrite(doc.markdown) };
  });
}
