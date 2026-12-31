import { test, expect } from 'vitest';
import { parseCommand, complete } from './commands';
import { fillTemplate, joinVariables } from './template-date';
import type { LibraryInfo } from '../types';

const lib: LibraryInfo = {
  folders: [
    { name: 'Work', id: 'w' },
    { name: 'Học, đọc', id: 'h' },
  ],
  tags: [
    { id: 'd', name: 'Doing', group: 'Work', color: 1 },
    { id: 'r', name: 'Review', group: 'Work', color: 2 },
    { id: 's', name: 'Sách', color: 3 },
  ],
  tagGroups: [{ key: 'work', kind: 'dynamic', order: ['d', 'r'], cycle: false }],
  live: 1,
  archived: 0,
  pinned: 0,
  untagged: 0,
};
const parse = (s: string) => parseCommand(s, lib, []);
test('command filters intersect across clauses, union values and respect tag kind', () => {
  expect(parse('note folder:Work,"Học, đọc" type:dynamic tag:Doing,Review tag:Doing')).toMatchObject({
    op: 'notes',
    filters: { folders: [['w', 'h']], tagSets: [['d', 'r'], ['d']] },
  });
  expect(parse('find note tag:Doing type:static')).toMatchObject({ filters: { tagSets: [[]] } });
  expect(parse('find tag name:sach')).toMatchObject({ items: [{ id: 's' }] });
  expect(parse('find folder name:"hoc, doc"')).toMatchObject({ items: [{ id: 'h' }] });
  expect(parse('find note title:"a, b" text:"c d" deadline:soon')).toMatchObject({
    filters: { titles: [['a, b']], texts: [['c d']], deadline: 'soon' },
  });
});
test('suggestions quote names, invalid syntax cannot execute', () => {
  expect(complete('note folder:hoc', lib, [])[0].value).toBe('note folder:"Học, đọc" ');
  expect(complete('tao the', lib, [])[0].value).toBe('create tag ');
  expect(complete('note folder:Work,"hoc,', lib, [])[0].value).toBe('note folder:Work,"Học, đọc" ');
  expect(parse('note deadline:overdue,soon deadline:open')).toMatchObject({
    filters: { deadlineSets: [['overdue', 'soon'], ['open']] },
  });
  expect(parse('create folder "Docs, 2028" desc:"Mô tả"')).toMatchObject({ name: 'Docs, 2028', desc: 'Mô tả' });
  expect(parse('create tag "Done" group:Work type:dynamic')).toMatchObject({ type: 'dynamic' });
  for (const s of [
    'find note wrong:x',
    'create folder "Test"desc:"bad"',
    'create tag "  "',
    'note constructor:x',
    'create note folder:Unknown',
    'create note template:Bad',
    'find note folder:"Work',
    'find tag type:abc',
    'create tag A group:Work type:temporal',
    'create note folder:Work,Work',
  ])
    expect(() => parse(s)).toThrow();
  expect(() =>
    parseCommand(
      'create note template:A',
      lib,
      ['a', 'b'].map((id) => ({ id, name: 'A', folderId: 'w', title: '', revision: 1 }))
    )
  ).toThrow();
});
test('civil calendar clamps leap days, weeks, month and year boundaries', () => {
  const now = new Date(2028, 0, 31, 23, 55);
  expect(
    fillTemplate('{{date}} {{date}}+1d {{date}}+1m {{date}}+2m {{date}}+3y {{date}}-1d {{date}}+1w {{time}}', now)
  ).toBe('31/01/2028 01/02/2028 29/02/2028 31/03/2028 31/01/2031 30/01/2028 07/02/2028 23:55');
  expect(fillTemplate('{{date}}+1y', new Date(2024, 1, 29))).toBe('28/02/2025');
  expect(fillTemplate('{{date}}-1m', new Date(2025, 2, 31))).toBe('28/02/2025');
  expect(fillTemplate('{{date}}+1d', new Date(2025, 11, 31, 23, 59))).toBe('01/01/2026');
  expect(fillTemplate('{{date}}+1d', new Date(2025, 2, 9, 0, 5))).toBe('10/03/2025');
  expect(fillTemplate('{{date}} +1d', now)).toBe('31/01/2028 +1d');
  for (const suffix of ['+', '-1', '+1h', '+1d+2m', '+999999y'])
    expect(() => fillTemplate('{{date}}' + suffix, now)).toThrow();
});

test('template variables cross text marks without changing unrelated styles or crossing inline atoms', () => {
  const text = (text: string, bold = false) => ({ type: 'text', text, bold });
  const atom = { type: 'noteLink' };
  const run = [
    text('Start {{da', true),
    text('te}}'),
    text('+1m and {{cu'),
    text('rsor}} tail', true),
    atom,
    text('end'),
  ];
  expect(joinVariables(run)).toEqual([
    text('Start {{date}}+1m', true),
    text(' and {{cursor}}'),
    text(' tail', true),
    atom,
    text('end'),
  ]);
  expect(complete('note constructor:x', lib, [])).toEqual([]);
});
