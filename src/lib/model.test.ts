import { describe, expect, it } from 'vitest';
import type { Note, Workspace } from '../types';
import { creationTime, emptyDocument, isBlankNote, mergeBackup, noteGroup, validateWorkspace, visibleNotes } from './model';

const createdAt = '2026-12-01T08:00:00.000Z';

function makeNote(id: string, fields: Partial<Note> = {}): Note {
  return {
    id,
    folderId: 'inbox',
    title: `Ghi chú ${id}`,
    content: emptyDocument(),
    plainText: '',
    createdAt,
    updatedAt: createdAt,
    pinned: false,
    deletedAt: null,
    ...fields,
  };
}

it('reuses only blank notes, even when rich content has no plain text', () => {
  const blank = makeNote('1', { title: '  ', tagIds: ['todo'] });
  expect(isBlankNote(blank)).toBe(true);
  expect(isBlankNote({ ...blank, title: 'Title only' })).toBe(false);
  expect(isBlankNote({ ...blank, content: { type: 'doc', content: [
    { type: 'paragraph', content: [{ type: 'text', text: '  ' }, { type: 'hardBreak' }] },
    { type: 'paragraph' },
  ] } })).toBe(true);
  for (const type of ['noteImage', 'noteLink']) {
    expect(isBlankNote({ ...blank, content: { type: 'doc', content: [
      { type: 'paragraph', content: [{ type }] },
    ] } })).toBe(false);
  }
  for (const type of ['table', 'horizontalRule', 'taskList']) {
    expect(isBlankNote({ ...blank, content: { type: 'doc', content: [{ type }] } })).toBe(false);
  }
});

function workspace(notes: Note[] = []): Workspace {
  return {
    version: 1,
    folders: [{ id: 'inbox', name: 'Ghi chú' }, { id: 'projects', name: 'Dự án' }],
    notes,
  };
}

describe('search and navigation', () => {
  it('finds Vietnamese words across title and body without requiring accents or word order', () => {
    const state = workspace([
      makeNote('match', { title: 'Đề cương luận văn', plainText: 'Bắt đầu viết tại thư viện.' }),
      makeNote('partial', { title: 'Đề cương', plainText: 'Chưa có nội dung.' }),
      makeNote('trash', { title: 'Đề cương', plainText: 'Bắt đầu', deletedAt: '2026-12-07T10:00:00.000Z' }),
    ]);

    expect(visibleNotes(state, 'all', ' DAU  de CUONG ').map(note => note.id)).toEqual(['match']);
    expect(visibleNotes(state, 'all', 'đề cương khôngcó')).toEqual([]);
    expect(visibleNotes(state, 'trash', 'de dau').map(note => note.id)).toEqual(['trash']);
  });

  it('keeps deleted notes out of normal and pinned views while respecting folder scope', () => {
    const state = workspace([
      makeNote('inbox'),
      makeNote('project', { folderId: 'projects' }),
      makeNote('pinned', { folderId: 'projects', pinned: true }),
      makeNote('deleted-pin', { pinned: true, deletedAt: '2026-12-07T08:00:00.000Z' }),
    ]);

    expect(visibleNotes(state, 'all', '').map(note => note.id)).toEqual(['pinned', 'inbox', 'project']);
    expect(visibleNotes(state, 'pinned', '').map(note => note.id)).toEqual(['pinned']);
    expect(visibleNotes(state, 'folder:projects', '').map(note => note.id)).toEqual(['pinned', 'project']);
    expect(visibleNotes(state, 'trash', '').map(note => note.id)).toEqual(['deleted-pin']);
  });

  it('orders trash by deletion time and leaves the underlying workspace untouched', () => {
    const state = workspace([
      makeNote('deleted-earlier', {
        updatedAt: '2026-12-08T12:00:00.000Z',
        deletedAt: '2026-12-06T09:00:00.000Z',
        pinned: true,
      }),
      makeNote('deleted-later', { deletedAt: '2026-12-08T09:00:00.000Z' }),
    ]);
    const before = structuredClone(state);

    expect(visibleNotes(state, 'trash', '').map(note => note.id)).toEqual(['deleted-later', 'deleted-earlier']);
    expect(state).toEqual(before);
  });

  it('groups by local calendar day when an edit was only minutes before midnight', () => {
    const now = new Date(2026, 11, 8, 0, 5);
    const previousDay = new Date(2026, 11, 7, 23, 58).toISOString();

    expect(noteGroup(makeNote('yesterday', { updatedAt: previousDay }), 'all', now)).toBe('Yesterday');
    expect(noteGroup(makeNote('today', { updatedAt: now.toISOString() }), 'all', now)).toBe('Today');
  });
});

describe('backup validation', () => {
  it('accepts a JSON round trip with formatted text and a checklist', () => {
    const state = workspace([makeNote('formatted', {
      content: {
        type: 'doc',
        content: [
          { type: 'paragraph', content: [{ type: 'text', text: 'Ý tưởng', marks: [{ type: 'bold' }] }] },
          { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Đã xong' }] }] }] },
        ],
      },
      plainText: 'Ý tưởng\nĐã xong',
    })]);

    expect(validateWorkspace(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('rejects duplicate IDs and missing folder references before importing', () => {
    const duplicateNotes = workspace([makeNote('same'), makeNote('same')]);
    const missingFolder = workspace([makeNote('orphan', { folderId: 'missing' })]);
    const duplicateFolders = workspace();
    duplicateFolders.folders.push({ ...duplicateFolders.folders[0] });

    expect(() => validateWorkspace(duplicateNotes)).toThrow();
    expect(() => validateWorkspace(missingFolder)).toThrow();
    expect(() => validateWorkspace(duplicateFolders)).toThrow();
  });

  it('rejects unknown backup versions, unusable dates and unsupported document nodes', () => {
    expect(() => validateWorkspace({ ...workspace(), version: 2 })).toThrow();
    expect(() => validateWorkspace(workspace([makeNote('bad-date', { updatedAt: 'not-a-date' })]))).toThrow();
    expect(() => validateWorkspace(workspace([makeNote('image', {
      content: { type: 'doc', content: [{ type: 'unsupportedImage', attrs: { src: 'file:///private' } }] },
    })]))).toThrow();
  });

  it('rejects executable link protocols in otherwise valid imported text', () => {
    const state = workspace([makeNote('link', {
      content: {
        type: 'doc',
        content: [{ type: 'paragraph', content: [{
          type: 'text', text: 'Mở', marks: [{ type: 'link', attrs: { href: 'JaVaScRiPt:alert(1)' } }],
        }] }],
      },
    })]);

    expect(() => validateWorkspace(state)).toThrow();
  });
});

describe('non-destructive backup import', () => {
  it('imports copies even if incoming note IDs collide and reuses matching folder names', () => {
    const current = workspace([makeNote('same-id', { title: 'Bản đang dùng', plainText: 'Giữ nguyên' })]);
    const backup: Workspace = {
      version: 1,
      folders: [{ id: 'remote-projects', name: 'DỰ ÁN' }, { id: 'remote-journal', name: 'Nhật ký' }],
      notes: [
        makeNote('same-id', { title: 'Bản nhập', folderId: 'remote-projects' }),
        makeNote('remote-deleted', { folderId: 'remote-journal', deletedAt: '2026-12-06T10:00:00.000Z' }),
      ],
    };
    const currentBefore = structuredClone(current);
    const backupBefore = structuredClone(backup);

    const merged = mergeBackup(current, validateWorkspace(backup));

    expect(current).toEqual(currentBefore);
    expect(backup).toEqual(backupBefore);
    expect(merged.notes[0]).toEqual(current.notes[0]);
    expect(merged.notes).toHaveLength(3);
    expect(new Set(merged.notes.map(note => note.id)).size).toBe(3);
    expect(merged.notes[1].id).not.toBe('same-id');
    expect(merged.notes[1].title).toBe('Bản nhập');
    expect(merged.notes[1].folderId).toBe('projects');
    const journal = merged.folders.find(folder => folder.name === 'Nhật ký');
    expect(journal).toBeDefined();
    expect(merged.notes[2].folderId).toBe(journal?.id);
    expect(merged.notes[2].deletedAt).toBe(backup.notes[1].deletedAt);
    expect(merged.folders).toHaveLength(3);
    expect(() => validateWorkspace(merged)).not.toThrow();
  });
});

it('preserves Vietnamese distinctions and the actual root when importing', () => {
  const incoming = workspace([]);
  incoming.folders = [{id:'a',name:'Ma'}, {id:'b',name:'Má'}, {id:'rs_notes-root',name:'Root'}];
  expect(mergeBackup(workspace([]),incoming).folders.slice(-3)).toMatchObject([
    {name:'Ma'},{name:'Má'},{id:'rs_notes-root'},
  ]);
  incoming.folders = [{id:'a',name:'A:B'},{id:'b',name:'A?B'}];
  expect(()=>mergeBackup(workspace([]),incoming)).toThrow();
});

it('never binds an out-of-package link to an unrelated local ID', () => {
  const current = workspace([makeNote('local')]);
  const note = makeNote('copy');
  note.content = {type:'doc',content:[{type:'paragraph',content:[{type:'noteLink',attrs:{id:'local',label:'Other'}}]}]};
  const next = mergeBackup(current, workspace([note]));
  expect(next.notes[1].content.content![0].content![0].attrs!.id).not.toBe('local');
});

it('uses local creation time with leading zeros and inclusive date bounds', () => {
  const stamp = new Date(2027,0,1,0,5).toISOString();
  const note = makeNote('A',{createdAt:stamp});
  expect(creationTime(stamp)).toBe('00:05 01/01/27');
  const state = workspace([note]);
  const filters = {tags:[],createdFrom:'2027-01-01',createdTo:'2027-01-01'};
  expect(visibleNotes(state,'all','','created',filters)).toEqual([note]);
  expect(visibleNotes(state,'all','','created',{...filters,updatedFrom:'2027-01-01'})).toEqual([]);
  expect(noteGroup(note,'all',new Date(2027,0,2),'created')).toBe('Yesterday');
});
