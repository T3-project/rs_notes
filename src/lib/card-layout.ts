import type { LibraryInfo, NoteSummary, NotePage, Tag, TagGroup, TagKind } from '../types';

export type ListPosition = { row: number; inset: number };

const tagOrder = ['temporal', 'dynamic', 'static'] as const;
export function tagIndex(info: LibraryInfo) {
  const groups = new Map<string, TagGroup>();
  for (const group of info.tagGroups ?? []) {
    for (const id of group.order) groups.set(id, group);
  }
  return new Map(info.tags.map(tag => {
    const group = groups.get(tag.id);
    return [tag.id, { tag, group, kind: group?.kind ?? 'static' }];
  }));
}

export function visibleTags(note: NoteSummary, quiet: boolean) {
  if (!quiet) return note.tagIds;
  return note.tagIds.filter(id => id !== 'builtin:todo' && id !== 'builtin:draft' &&
    (id !== 'builtin:time' || note.deadlines?.[id] || note.timers?.[id]));
}

export function tagRows(ids: string[], index: ReturnType<typeof tagIndex>) {
  const rows: Record<TagKind, Tag[]> = { temporal: [], dynamic: [], static: [] };
  for (const id of ids) {
    const item = index.get(id);
    if (item) rows[item.kind].push(item.tag);
  }
  return tagOrder.filter(kind => rows[kind].length).map(kind => ({ kind, tags: rows[kind] }));
}

// Only index the five cached pages. Unread rows cost no memory and start at
// the base height. The scroller maintains the visible anchor as pages arrive.
export function cardLayout(pages: Map<number, NotePage>, index: ReturnType<typeof tagIndex>,
  base: number, showTags: boolean, allRows = false, quiet = false) {
  const loaded = [...pages.values()].sort((a, b) => a.offset - b.offset);
  const offsets = loaded.map(page => {
    const extra = [0];
    for (const note of page.items) {
      const lines = showTags && note.tagIds.length ? tagRows(visibleTags(note,quiet), index).length : 0;
      extra.push(extra[extra.length - 1] + (allRows ? lines : Math.min(1, lines)) * 26);
    }
    return { start: page.offset, extra };
  });
  function top(i: number) {
    let y = i * base;
    for (const { start, extra } of offsets) {
      if (i <= start) break;
      y += extra[Math.min(i - start, extra.length - 1)];
    }
    return y;
  }
  function at(y: number, count: number) {
    let lo = 0, hi = count;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (top(mid + 1) <= y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }
  // Pixel offsets change whenever a measured page leaves the cache.
  function capture(y: number, count: number): ListPosition {
    const row = at(y, count);
    return { row, inset: y - top(row) };
  }
  function restore({ row, inset }: ListPosition, count: number) {
    return row >= count ? top(count) : Math.min(top(row) + inset, top(row + 1) - 1);
  }
  return { top, at, capture, restore };
}
