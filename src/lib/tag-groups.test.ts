import { expect, test } from 'vitest';
import { newNote } from './model';
import {
  assignTag, deadlineLabel, durationMs, groupKey, matchesDeadline, nextState, toggleFilter,
} from './tag-groups';

const workflow = { key: 'flow', kind: 'dynamic', cycle: false, order: ['a', 'b', 'c'] } as const;
const group = { ...workflow, order: [...workflow.order] };

test('only dynamic groups replace tags, including when filtering', () => {
  expect(groupKey(' TIẾN ĐỘ '.normalize('NFD'))).toBe('tiến độ');
  expect(assignTag(['x', 'a', 'y'], [group], undefined, 'c')).toEqual(['x', 'c', 'y']);
  expect(assignTag(['x', 'a', 'y'], [], undefined, 'c')).toEqual(['x', 'a', 'y', 'c']);
  expect(assignTag(['a', 'x', 'y', 'z'], [group], 'y', 'b')).toEqual(['x', 'b', 'z']);
  expect(toggleFilter(['x', 'a'], [group], 'b')).toEqual(['x', 'b']);
  expect(toggleFilter(['x', 'b'], [group], 'b')).toEqual(['x']);
  expect(nextState(group, 'a')).toBe('b');
  expect(nextState(group, 'c')).toBeUndefined();
  expect(nextState({ ...group, cycle: true }, 'c')).toBe('a');
});

test('duration units, display, completion and filter boundaries', () => {
  expect(durationMs(' 2H ')).toBe(7200000);
  expect(durationMs('1w')).toBe(7 * 86400000);
  expect(durationMs('3d')).toBe(3 * 86400000);
  for (const invalid of ['', '0h', '-2d', '1', '2q', '1.5m']) expect(durationMs(invalid)).toBeUndefined();
  const due = { mode: 'countdown' as const, dueAt: 86400000 };
  const note = { ...newNote('home'), deadlines: { tag: due } };
  expect(deadlineLabel(due, 0)).toBe('1d left');
  expect(deadlineLabel(due, due.dueAt + 60000)).toBe('Overdue 1m');
  expect(matchesDeadline(note, 'soon', -1)).toBe(false);
  expect(matchesDeadline(note, 'soon', 0)).toBe(true);
  expect(matchesDeadline(note, 'soon', due.dueAt)).toBe(false);
  expect(matchesDeadline(note, 'overdue', due.dueAt)).toBe(true);
  const finished = { ...note, deadlines: { tag: { ...due, completedAt: 100 } } };
  expect(matchesDeadline(finished, 'completed', 0)).toBe(true);
  expect(matchesDeadline(finished, 'overdue', due.dueAt)).toBe(false);
  expect(deadlineLabel(finished.deadlines.tag, due.dueAt + 1)).toBe('On time');
});
