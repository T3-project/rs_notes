import { deleteFolder, emptyWorkspace, newNote, removeLegacyRoot, validateWorkspace } from './model';
import { expect, test } from 'vitest';
import { initialWorkspace } from '../../tests/seed';
import { prepareUpgrade, findRelocations, readVault, planVault, type VaultData } from './vault';

const empty: VaultData = { files: {}, index: null };

test('round-trips an existing workspace, preserving rich text and pins across restart', () => {
  const workspace = initialWorkspace();
  const index = planVault(workspace, null);
  expect(index.documents[0].path).toBe('Notes/A quiet space for ideas.md');
  expect(index.documents[0].markdown).toContain('- [x]');
  const files = Object.fromEntries(index.documents.map(doc => [doc.path!, doc.markdown]));
  expect(readVault({ index, files })?.workspace).toEqual(workspace);
});

test('ignores root files and recognizes nested files, retaining original bytes until a body edit', () => {
  const files = { 'Ignored.md':'loose', 'A/Gốc.md': '## Xin chào\r\n\r\n**Đậm**\r\n', 'A/B/Test.md': '- [x] thử' };
  const first = readVault({ ...empty, files })!;
  const note = first.workspace.notes.find(n => n.title === 'Gốc')!;
  expect(note.content.content?.[0].type).toBe('heading');
  const index = planVault(first.workspace, first);
  expect(index.documents).toEqual(first.documents);
  const changed = readVault({ index, files: { 'A/Gốc.md': 'Từ bên ngoài' } })!;
  expect(changed.workspace.notes.find(n => n.title === 'Gốc')?.plainText).toBe('Từ bên ngoài');
  expect(changed.workspace.notes).toHaveLength(1);
  expect(changed.documents.map(doc => doc.path)).toEqual(['A/Gốc.md']);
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
    let index = readVault({ ...empty, files: { 'Work/A.md': source } })!;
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
  let index = readVault({ ...empty, files: { 'Work/Note.md': source } })!;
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
  const first = readVault({ ...empty, files: { 'Work/A.md': 'external', 'Work/B.md': 'in app' } })!;
  const workspace = structuredClone(first.workspace);
  const trashed = workspace.notes[1];
  trashed.deletedAt = trashed.createdAt;
  const index = planVault(workspace, first);
  expect(index.documents.map(doc => doc.path)).toEqual(['Work/A.md', null]);

  // A.md was removed on disk. B.md was removed by the app.
  const loaded = readVault({ ...empty, index })!;
  expect(loaded.workspace.notes).toEqual([trashed]);
  expect(loaded.documents).toEqual([index.documents[1]]);
  const saved = planVault(loaded.workspace, loaded);
  expect(saved.documents).toEqual(loaded.documents);
  const reopened = readVault({ ...empty, index: saved })!;
  const restored = structuredClone(reopened.workspace);
  restored.notes[0].deletedAt = null;
  expect(planVault(restored, reopened).documents).toEqual([{ ...index.documents[1], path: 'Work/B.md' }]);
});

test('deleting the last Markdown file leaves an empty library on autosave and restart', () => {
  const index = readVault({ ...empty, files: { 'Work/Last.md': 'gone' } })!;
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
  expect(deleteFolder(loaded.workspace, to, '', false)).toBe(loaded.workspace);
  const next = deleteFolder(loaded.workspace, to, '', false, undefined, 'New');
  expect(next.folders.map(f => f.name)).toEqual(["New"]);
  expect(deleteFolder(next, next.folders[0].id, 'missing', true)).toBe(next);
  expect(next.notes.find(n => n.id === source.id)?.deletedAt).toEqual(trashed.workspace.notes.find(n => n.id === source.id)?.deletedAt);
  const restored = planVault({ ...next, notes: next.notes.map(n => ({ ...n, deletedAt: null })) }, loaded);
  expect(restored.documents.find(d => d.id === source.id)).toMatchObject({ markdown: '# Keep me' });
  expect(restored.documents.every(d => d.path && d.path.startsWith('New/'))).toBe(true);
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
  const next = deleteFolder(index.workspace, a.folderId, '', 'permanent', undefined, 'Saved');
  expect(next.notes).toEqual([{...b,folderId:next.folders[0].id}]);
  expect(planVault(next,index).documents[0].path).toBeNull();
});

test('empty and loose-only vaults have no implicit folders or notes', () => {
  for (const files of [{}, { 'ignored.md': 'loose' }]) {
    expect(readVault({ ...empty, files: files as Record<string,string> }).workspace).toEqual(emptyWorkspace());
  }
  const note = newNote('missing');
  note.deletedAt = note.createdAt;
  expect(() => validateWorkspace({ ...emptyWorkspace(), notes: [note] })).toThrow();
  for (const name of ['', ' ', '.notes', '.RS_NOTES', 'A/.notes', 'a//b', 'C:/bad', 'a/../b', 'PRN', 'a\\b']) {
    expect(() => validateWorkspace({ ...emptyWorkspace(), folders:[{id:'f',name}] })).toThrow();
  }
  expect(() => validateWorkspace({ ...emptyWorkspace(), folders:[{id:'a',name:'Má'}, {id:'b',name:'MA\u0301'}] })).toThrow();
});

test('upgrade keeps rich metadata, rewrites assets and asks where to restore root Trash', async () => {
  const id = 'rs_notes-root';
  const key = 'a'.repeat(64)+'.png';
  const workspace = initialWorkspace('vi');
  const note = workspace.notes[0];
  note.content = {type:'doc', content:[{type:'paragraph', content:[
    {type:'noteImage', attrs:{key,caption:'Ảnh',width:50}},
    {type:'noteLink', attrs:{id:workspace.notes[1].id,label:'Đích'}},
  ]}]};
  workspace.tags = [{id:'t',name:'Bài viết',color:4}];
  note.tagIds = ['t'];
  const index = planVault(workspace,null);
  const live = newNote(id);
  const trash = {...newNote(id),deletedAt:live.createdAt};
  workspace.notes.push(live,trash);
  workspace.folders.push({id,name:'Thư mục gốc'});
  index.documents.push({id:live.id,path:'loose.md',markdown:'untouched',external:false},
    {id:trash.id,path:null,markdown:'trash',external:false});
  for (const d of index.documents) d.markdown = d.markdown.replace('.notes/', '.rs_notes/');
  const files = Object.fromEntries(index.documents.filter(d=>d.path).map(d=>[d.path!,d.markdown]));
  const data = {index,files,upgrading:true};
  const original = structuredClone(data);
  await prepareUpgrade(data,async folders => {
    expect(folders.map(f=>f.id)).not.toContain(id);
    return 'Khôi phục';
  });
  const result = readVault(data);
  expect(result.workspace.notes[0]).toEqual(original.index.workspace.notes[0]);
  expect(result.workspace.notes.find(n=>n.id===live.id)).toBeUndefined();
  expect(files['loose.md']).toBe('untouched');
  expect(result.workspace.notes.at(-1)).toMatchObject({id:trash.id, deletedAt:trash.deletedAt, folderId:result.workspace.folders.at(-1)!.id});
  expect(result.documents[0].markdown).toContain('../.notes/assets/'+key);
  const archive = await removeLegacyRoot(original.index.workspace, async ()=>'Ghi chú',false);
  expect(archive.notes.at(-2)).toMatchObject({id:live.id,folderId:'notes'});
  expect(archive.folders.some(f=>f.id===id)).toBe(false);
});

test('last folder deletion only requires a replacement for surviving notes', () => {
  const folders = [{id:'a',name:'A'}];
  const workspace = {...emptyWorkspace(),folders};
  expect(deleteFolder(workspace,'a','',false)).toEqual(emptyWorkspace());
  const live = newNote('a');
  const trash = {...newNote('a'),deletedAt:live.createdAt};
  for (const notes of [[live], [live,trash], [trash]]) {
    const current = {...workspace,notes};
    for (const mode of [true,false,'permanent'] as const) {
      const result = deleteFolder(current,'a','',mode);
      if (mode==='permanent' && !notes.includes(trash)) expect(result).toEqual(emptyWorkspace());
      else {
        expect(result).toBe(current);
        const replaced = deleteFolder(current,'a','',mode,live.createdAt,'B');
        expect(validateWorkspace(replaced).folders.map(f=>f.name)).toEqual(['B']);
        expect(replaced.notes.every(n=>n.folderId===replaced.folders[0].id)).toBe(true);
        if (notes.includes(trash)) expect(replaced.notes.find(n=>n.id===trash.id)?.deletedAt).toBe(trash.deletedAt);
      }
    }
  }
});
