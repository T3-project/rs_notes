import { deleteFolder, ROOT_FOLDER } from './model';
import { expect, test } from 'vitest';
import { initialWorkspace } from '../seed';
import { findRelocations, readVault, planVault, type VaultData } from './vault';

const empty: VaultData = { files: {}, legacy: null, index: null };

test('migrates the old workspace once, preserving rich text and pins across restart', () => {
  const workspace = initialWorkspace();
  const migrated = readVault({ ...empty, legacy: workspace })!;
  const index = planVault(migrated.workspace, migrated);
  expect(index.documents[0].path).toBe('Notes/A quiet space for ideas.md');
  expect(index.documents[0].markdown).toContain('- [x]');
  const files = Object.fromEntries(index.documents.map(doc => [doc.path!, doc.markdown]));
  expect(readVault({ index, files, legacy: null })?.workspace).toEqual(workspace);
});

test('recognizes nested and root files, retaining original bytes until a body edit', () => {
  const files = { 'Gốc.md': '## Xin chào\r\n\r\n**Đậm**\r\n', 'A/B/Test.md': '- [x] thử' };
  const first = readVault({ ...empty, files })!;
  const note = first.workspace.notes.find(n => n.title === 'Gốc')!;
  expect(note.content.content?.[0].type).toBe('heading');
  const index = planVault(first.workspace, first);
  expect(index.documents).toEqual(first.documents);
  const changed = readVault({ index, files: { 'Gốc.md': 'Từ bên ngoài' }, legacy: null })!;
  expect(changed.workspace.notes.find(n => n.title === 'Gốc')?.plainText).toBe('Từ bên ngoài');
  expect(changed.workspace.notes).toHaveLength(1);
  expect(changed.documents.map(doc => doc.path)).toEqual(['Gốc.md']);
});

test('does not reuse a sibling path or expose user-controlled path components', () => {
  const data = initialWorkspace();
  data.folders[0].name = '../..';
  data.notes = data.notes.slice(0, 2).map(n => ({ ...n, title: 'CON', folderId: data.folders[0].id }));
  const first = planVault(data, null);
  expect(first.documents[0].path).toMatch(/_CON\.md$/);
  expect(first.documents[1].path).toMatch(/_CON \(2\)\.md$/);
  expect(first.documents[0].path).not.toContain('..');
  const trashed = planVault({ ...data, notes: data.notes.map(n => ({ ...n, deletedAt: n.createdAt })) }, first);
  expect(trashed.documents.every(d => d.path === null)).toBe(true);
  expect(planVault(data, trashed).documents).toEqual(first.documents);
});

test('keeps code fences and literal Markdown distinct through consecutive saves', () => {
  for (const source of ['```js\ncode\n```\n', '---\ntitle: abc\n---\n\n\nbody\n']) {
    let index = readVault({ ...empty, files: { 'A.md': source } })!;
    for (const suffix of ['1', '2']) {
      const next = structuredClone(index.workspace);
      const block = next.notes[0].content.content![0];
      block.content![0].text += suffix;
      index = planVault(next, index);
      const body = block.content![0].text;
      expect(index.documents[0].markdown).toBe(source.startsWith('`') ? '```js\n' + body + '\n```\n' : body);
    }
  }
});

test('Tiptap trailing paragraph does not turn an external file into a fenced code block', () => {
  const source = '---\ntitle: Test\n---\n\nBody';
  let index = readVault({ ...empty, files: { 'Note.md': source } })!;
  const edit = structuredClone(index.workspace);
  edit.notes[0].content.content!.push({ type: 'paragraph' });
  index = planVault(edit, index);
  expect(index.documents[0].markdown).toBe(source);
  expect(index.documents[0].external).toBe(true);
  const next = structuredClone(edit);
  next.notes[0].content.content![0].content![0].text += '!';
  expect(planVault(next, index).documents[0].markdown).toBe(source + '!');
});

test('reconciliation drops external deletions but keeps in-app Trash restorable across autosaves', () => {
  const first = readVault({ ...empty, files: { 'A.md': 'external', 'B.md': 'in app' } })!;
  const workspace = structuredClone(first.workspace);
  const trashed = workspace.notes[1];
  trashed.deletedAt = trashed.createdAt;
  const index = planVault(workspace, first);
  expect(index.documents.map(doc => doc.path)).toEqual(['A.md', null]);

  // A.md was removed on disk. B.md was removed by the app.
  const loaded = readVault({ ...empty, index })!;
  expect(loaded.workspace.notes).toEqual([trashed]);
  expect(loaded.documents).toEqual([index.documents[1]]);
  const saved = planVault(loaded.workspace, loaded);
  expect(saved.documents).toEqual(loaded.documents);
  const reopened = readVault({ ...empty, index: saved })!;
  const restored = structuredClone(reopened.workspace);
  restored.notes[0].deletedAt = null;
  expect(planVault(restored, reopened).documents).toEqual([{ ...index.documents[1], path: 'B.md' }]);
});

test('deleting the last Markdown file leaves an empty library on autosave and restart', () => {
  const index = readVault({ ...empty, files: { 'Last.md': 'gone' } })!;
  const loaded = readVault({ ...empty, index })!;
  expect(loaded.workspace.notes).toEqual([]);
  const saved = planVault(loaded.workspace, loaded);
  expect(saved.documents).toEqual([]);
  expect(readVault({ ...empty, index: saved })).toEqual(saved);
});

test('folder deletion preserves Markdown, resolves path collisions and retains restore targets', () => {
  const before = readVault({ ...empty, files: {
    'SWA/Example.md': '# Keep me', 'Other/Example.md': 'Untouched',
  } })!;
  const original = before.workspace;
  const from = original.folders.find(f => f.name === 'SWA')!.id;
  const to = original.folders.find(f => f.name === 'Other')!.id;
  const source = original.notes.find(note => note.folderId === from)!;
  for (const target of [from, 'missing']) expect(deleteFolder(original, from, target, false)).toBe(original);
  const moved = planVault(deleteFolder(original, from, to, false), before);
  expect(moved.documents.find(d => d.id === source.id)).toMatchObject({ path: 'Other/Example (2).md', markdown: '# Keep me' });
  const trashed = planVault(deleteFolder(original, from, to, true), before);
  expect(trashed.documents.find(d => d.id === source.id)).toMatchObject({ path: null, markdown: '# Keep me' });
  const loaded = readVault({ ...empty, index: trashed, files: { 'Other/Example.md': 'Untouched' } })!;
  const next = deleteFolder(loaded.workspace, to, ROOT_FOLDER, false);
  expect(next.folders.map(f => f.id)).toEqual([ROOT_FOLDER]);
  expect(deleteFolder(next, ROOT_FOLDER, 'missing', true)).toBe(next);
  expect(next.notes.find(n => n.id === source.id)?.deletedAt).toEqual(trashed.workspace.notes.find(n => n.id === source.id)?.deletedAt);
  const restored = planVault({ ...next, notes: next.notes.map(n => ({ ...n, deletedAt: null })) }, loaded);
  expect(restored.documents.find(d => d.id === source.id)).toMatchObject({ markdown: '# Keep me' });
  expect(restored.documents.every(d => d.path && !d.path.includes('/'))).toBe(true);
  expect(new Set(restored.documents.map(d => d.path)).size).toBe(2);
});

test('explicit external moves preserve ID and metadata even with duplicate bodies', () => {
  const index = readVault({ ...empty, files: {'A/Before.md':'body'} })!;
  const original = index.workspace.notes[0];
  original.pinned = true;
  original.createdAt = '2020-02-02T01:00:00Z';
  const data = { ...empty, index, files:{'B/After.md':'body','A/New.md':'body'} };
  expect(findRelocations(data)[0].choices).toHaveLength(2);
  const result = readVault(data, new Map([[original.id,'B/After.md']]))!;
  const moved = result.workspace.notes.find(n=>n.id===original.id)!;
  expect(moved).toMatchObject({pinned:true, title:'After',createdAt:original.createdAt});
  expect(result.workspace.folders.find(f=>f.id===moved.folderId)?.name).toBe('B');
  expect(planVault(result.workspace,result).documents).toEqual(result.documents);
});

test('permanent deletion keeps old Trash restorable', () => {
  const index = readVault({ ...empty, files:{'Test/A.md':'A','Test/B.md':'B'} })!;
  const [a,b] = index.workspace.notes;
  b.deletedAt = b.createdAt;
  const next = deleteFolder(index.workspace, a.folderId, ROOT_FOLDER, 'permanent');
  expect(next.notes).toEqual([{...b,folderId:ROOT_FOLDER}]);
  expect(planVault(next,index).documents[0].path).toBeNull();
});
