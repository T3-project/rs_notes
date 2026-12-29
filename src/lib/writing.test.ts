import { expect, test } from 'vitest';
import { initialWorkspace } from '../seed';
import { mergeBackup, validateWorkspace, visibleNotes } from './model';
import { planVault, readVault } from './vault';
import { linksTo } from './rich-nodes';
import { docToPlainText } from './export';

test('rich Markdown survives external edits, moves and JSON merges', () => {
  const data = initialWorkspace();
  const [note, target] = data.notes;
  const key = 'a'.repeat(64) + '.png';
  note.content = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [
          {
            type: 'text',
            text: 'Đỏ',
            marks: [
              { type: 'ink', attrs: { color: 0 } },
              { type: 'highlight', attrs: { color: 3 } },
            ],
          },
          { type: 'noteLink', attrs: { id: target.id, label: 'Liên kết' } },
          { type: 'noteImage', attrs: { key, width: 50, caption: 'Thử [ảnh]' } },
        ],
      },
    ],
  };
  data.tags = [{ id: 't', name: 'Done', color: 7 }];
  note.tagIds = ['t'];
  validateWorkspace(data);
  const first = planVault(data, null);
  expect(first.documents[0].markdown).toContain('../.rs_notes/assets/' + key);
  const files = Object.fromEntries(first.documents.map((d) => [d.path!, d.markdown]));
  files[first.documents[0].path!] += '\n\nBổ sung';
  const after = readVault({ files, index: first, legacy: null })!;
  const changed = after.workspace.notes[0];
  expect(docToPlainText(changed.content)).toContain('ĐỏLiên kếtThử [ảnh]');
  expect(changed.content.content![0].content![0].marks).toHaveLength(2);
  expect(linksTo(changed.content, target.id)).toBe(true);
  const moved = structuredClone(after.workspace);
  moved.folders.find((f) => f.id === changed.folderId)!.name = 'Sub/Project';
  expect(planVault(moved, after).documents[0].markdown).toContain('../../.rs_notes/assets/');
  const copies = validateWorkspace(mergeBackup(data, after.workspace));
  expect(copies.tags).toHaveLength(1);
  expect(visibleNotes(copies, 'tag:t', '')).toHaveLength(2);
  expect(linksTo(copies.notes[data.notes.length].content, copies.notes[data.notes.length + 1].id)).toBe(true);
});

test('invalid references, unsafe image paths and untrusted markup are rejected', () => {
  const w = initialWorkspace();
  const n = w.notes[0];
  n.tagIds = ['missing'];
  expect(() => validateWorkspace(w)).toThrow();
  n.tagIds = [];
  n.content = {
    type: 'doc',
    content: [
      {
        type: 'paragraph',
        content: [{ type: 'noteImage', attrs: { key: '../foo.png', caption: '', width: 50 } }],
      },
    ],
  };
  expect(() => validateWorkspace(w)).toThrow();
  for (const md of ['![remote](https://example.org/a.png)', '<script>alert(1)</script>']) {
    const result = readVault({ files: { 'A.md': md }, index: null, legacy: null })!;
    expect(result.workspace.notes[0].content.content![0].type).toBe('codeBlock');
    expect(result.documents[0].markdown).toBe(md);
  }
});
