import { expect, test } from 'vitest';
import { starterPack } from './starter';
import { validateRichDocument } from './schema';
import { cardLayout, tagIndex, tagRows } from './card-layout';
import { nextState } from './tag-groups';

test('the starter catalog has complete, non-cycling states and one valid guide', () => {
  const { items, note } = starterPack({ folders: [], tags: [] });
  const folders = items.filter(item => item.op === 'folder');
  const tags = items.filter(item => item.op === 'tag');
  const tagGroups = tags.flatMap(item => item.policy ?? []);
  expect(folders.map(f => f.name)).toEqual(['QuickNotes', 'Home', 'Projects', 'Areas', 'Knowledge', 'Resources', 'Journal']);
  expect(note.folderId).toBe('quicknotes');
  validateRichDocument(note.content);
  expect(new Set(tags.map(tag => tag.name)).size).toBe(50);
  const names = (ids: string[]) => ids.map(id => tags.find(tag => tag.id === id)!.name);
  const states = tagGroups.filter(g => g.kind === 'dynamic');
  expect(states.map(g => names(g.order).join('/'))).toEqual([
    'Backlog/Ready/In Progress/In Review/Done', 'Seed/Developing/Evergreen',
    'Queued/Reading/Finished/Processed', 'Unfamiliar/Learning/Practicing/Mastered',
    'Draft/Editing/Published', 'Low/Normal/High/Critical', 'XS/S/M/L/XL', 'Unverified/Plausible/Verified',
  ]);
  for (const state of states) expect(nextState(state, state.order.at(-1)!)).toBeUndefined();
  expect(tagGroups.filter(g => g.kind === 'temporal').flatMap(g => names(g.order))).toEqual([
    'Start', 'Due', 'Deadline', 'Review', 'Revisit', 'Follow-up', 'Revision', 'Practice', 'Remind', 'Expiry',
  ]);
  const index = tagIndex({ folders, tags, tagGroups, live: 1, pinned: 0, archived: 0, untagged: 0 });
  expect(tagRows([...note.tagIds].reverse(), index).map(row => row.kind)).toEqual(['temporal', 'dynamic', 'static']);
  const page = { offset: 100, total: 600, items: [note, { ...note, tagIds: [] }, { ...note, tagIds: [note.tagIds[1]] }] };
  const layout = cardLayout(new Map([[100, page]]), index, 64, true);
  expect([100, 101, 102, 103].map(i => layout.top(i))).toEqual([6400, 6490, 6554, 6644]);
  const expanded = cardLayout(new Map([[100,page]]), index, 64, true, true);
  expect(expanded.top(101) - expanded.top(100)).toBe(64 + 3 * 26);
  const unloaded = cardLayout(new Map(), index, 64, true);
  const saved = layout.capture(layout.top(102) + 11, 600);
  expect(unloaded.restore(saved, 600)).toBe(102 * 64 + 11);
  expect(unloaded.restore(saved, 100)).toBe(100 * 64);
  for (const i of [0, 99, 100, 101, 102, 599]) {
    expect(layout.at(layout.top(i), 600)).toBe(i);
    expect(layout.at(layout.top(i + 1) - 1, 600)).toBe(i);
  }
});

test('starter additions leave existing groups, names and descriptions intact', () => {
  const { items, icons } = starterPack({
    folders: [{ id: 'quicknotes', name: 'QuickNotes', description: 'Mine' }, { id: 'saved', name: 'HOME' }],
    tags: [{ id: 'user-tag', name: 'ready', group: 'WORKFLOW', color: 3 }],
  });
  expect(icons.saved).toBe('home');
  expect(items.some(item => item.name === 'QuickNotes' || item.name === 'Home' || item.name === 'Ready')).toBe(false);
  expect(items.some(item => item.op === 'tag' && item.group === 'Workflow')).toBe(false);
});
