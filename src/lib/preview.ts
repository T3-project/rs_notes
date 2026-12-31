// Isolated browser demo. Desktop always uses Rust and never reads browser notes.
import type { Draft } from './workspace';
import type { NoteDocument, Folder, Tag, Move, TagGroup, Deadline } from '../types';
import { normalizeSearch as fold } from './model';
import { docToPlainText } from './export';
import { assignTag, groupKey, matchesDeadline, policyFor } from './tag-groups';
import { QUICK } from './storage';
type Demo = NoteDocument & { moves?: number };
const key = 'notes.demo.v3';
const decode = () =>
  JSON.parse(localStorage.getItem(key) || 'null') ?? {
    folders: [{ id: QUICK, name: 'QuickNotes' }],
    tags: [],
    notes: [],
  };
const db: { folders: Folder[]; tags: Tag[]; tagGroups: TagGroup[]; notes: Demo[]; templates: Draft[]; prefs?: unknown } = decode();
db.tags ??= [];
db.tagGroups ??= [];
db.templates ??= [];
for (const n of db.notes) {
  n.tagIds ??= [];
  n.revision ??= 1;
}
function summary({ content, ...meta }: Demo) {
  return { ...meta, preview: docToPlainText(content).replace(/\s+/g, ' ').slice(0, 160) };
}
function configure(tags: Tag[], tag: Tag, policy?: TagGroup) {
  const key = groupKey(tag.group);
  const groups = db.tagGroups
    .map((g) => ({ ...g, order: g.order.filter((id) => id !== tag.id || g.key === key) }))
    .filter((g) => g.order.length && g.key !== key);
  const next = policy ?? db.tagGroups.find((g) => g.key === key);
  if (key && next && next.kind !== 'static') {
    const actual = tags.filter((t) => groupKey(t.group) === key).map((t) => t.id);
    const order = [...new Set([...next.order.filter((id) => actual.includes(id)), ...actual])];
    groups.push({ key, kind: next.kind, cycle: next.kind === 'dynamic' && next.cycle, order });
  }
  for (const n of db.notes) {
    if (groups.some((g) => g.kind === 'dynamic' && n.tagIds.filter((id) => g.order.includes(id)).length > 1))
      throw Error('Multiple states in one group');
    for (const [id, d] of Object.entries(n.deadlines ?? {})) {
      if (policyFor(groups, id)?.kind !== 'temporal' ||
          (d.finishTag && policyFor(groups, d.finishTag)?.kind !== 'dynamic'))
        throw Error('A deadline still uses this group');
    }
  }
  return groups;
}

function syncDeadlines(n: Demo) {
  for (const [id, d] of Object.entries(n.deadlines ?? {})) {
    if (!n.tagIds.includes(id)) delete n.deadlines![id];
    else if (d.finishTag) d.completedAt = n.tagIds.includes(d.finishTag) ? d.completedAt ?? Date.now() : null;
  }
}

export function preview(r: Record<string, any>): unknown {
  const find = (id: string) => db.notes.find((n) => n.id === id)!;
  const id = r.id;
  const ids = new Set<string>(r.ids);
  const rows = db.notes.filter((n) => ids.has(n.id));
  let result: unknown = null;
  switch (r.op) {
    case 'templates':
      return db.templates.map(({ content, ...rest }) => rest);
    case 'templateContent':
      return structuredClone(db.templates.find((n) => n.id === id && n.revision === r.revision)!.content);
    case 'saveTemplate': {
      const old = db.templates.find((n) => n.id === r.item.id);
      if ((old?.revision ?? 0) !== r.item.revision || (old && old.folderId !== r.item.folderId))
        throw Error('Template conflict');
      const item = { ...structuredClone(r.item), revision: r.item.revision + 1 };
      if (old) Object.assign(old, item);
      else db.templates.push(item);
      break;
    }
    case 'deleteTemplate':
      if (!db.templates.some((item) => item.id === id && item.revision === r.revision))
        throw Error('Template conflict');
      db.templates = db.templates.filter((item) => item.id !== id);
      break;
    case 'prefs':
      return JSON.parse(localStorage.getItem('notes.preferences.v2') || 'null');
    case 'preferences':
      localStorage.setItem('notes.preferences.v2', JSON.stringify(r.value));
      return;
    case 'info': {
      const live = db.notes.filter((n) => !n.archivedAt);
      const scope = r.archive ? db.notes.filter((n) => n.archivedAt) : live;
      return {
        tagGroups: structuredClone(db.tagGroups),
        live: live.length,
        archived: db.notes.length - live.length,
        pinned: live.filter((n) => n.pinned).length,
        untagged: live.filter((n) => !n.tagIds.length).length,
        folders: db.folders.map((f) => ({ ...f, count: scope.filter((n) => n.folderId === f.id).length })),
        tags: db.tags.map((t) => ({ ...t, count: scope.filter((n) => n.tagIds.includes(t.id)).length })),
      };
    }
    case 'selection': {
      const tags: Record<string, number> = {};
      for (const n of rows) for (const id of n.tagIds) tags[id] = (tags[id] ?? 0) + 1;
      return { pinned: rows.filter((n) => n.pinned).length, tags };
    }
    case 'titles':
      return Object.fromEntries(rows.map((n) => [n.id, n.title]));
    case 'page': {
      const f = r.filters || {},
        v = r.view,
        arch = v === 'archive';
      const words = fold(r.query || '').split(/\s+/);
      const now = Date.now();
      const all = db.notes.filter((n) => {
        if (!matchesDeadline(n, f.deadline, now)) return false;
        if (
          !!n.archivedAt !== arch ||
          ((v === 'pinned' || f.pinned) && !n.pinned) ||
          (v === 'untagged' && n.tagIds.length)
        )
          return false;
        if ((v?.startsWith('folder:') && v.slice(7) !== n.folderId) || (f.folder && f.folder !== n.folderId))
          return false;
        if (f.tags?.some((t: string) => !n.tagIds.includes(t))) return false;
        if (r.linksTo && !JSON.stringify(n.content).includes('"id":"' + r.linksTo + '"')) return false;
        for (const date of ['created', 'updated'] as const) {
          const d = new Date(n[(date + 'At') as 'createdAt' | 'updatedAt']).toLocaleDateString('sv-SE');
          if (d < (f[date + 'From'] || '') || d > (f[date + 'To'] || '9999')) return false;
        }
        return (
          !r.query ||
          words.every(
            (w) =>
              ((arch || f.field !== 'body') && fold(n.title).includes(w)) ||
              (!arch && f.field !== 'title' && fold(docToPlainText(n.content)).includes(w))
          )
        );
      });
      const order = (n: Demo) => (arch ? n.archivedAt! : r.sort === 'updated' ? n.updatedAt : n.createdAt);
      all.sort(
        (a, b) =>
          (arch ? 0 : Number(b.pinned) - Number(a.pinned)) ||
          (r.sort === 'title' ? fold(a.title).localeCompare(fold(b.title)) : order(b).localeCompare(order(a)))
      );
      if (r.idsOnly) return all.map((n) => n.id);
      const index = all.findIndex((n) => n.id === r.locate);
      const offset = index < 0 ? r.offset || 0 : Math.floor(index / 100) * 100;
      return {
        items: all.slice(offset, offset + 100).map(summary),
        total: all.length,
        index: index < 0 ? null : index,
        offset,
      };
    }
    case 'get':
      if (!find(id)) throw Error('Missing note');
      return { note: structuredClone(find(id)), dimensions: {} };
    case 'create':
    case 'import':
      db.notes.push(...(r.notes || [r.note]).map((n: Demo) => {
        if (db.tagGroups.some((g) => g.kind === 'dynamic' && n.tagIds.filter((id) => g.order.includes(id)).length > 1))
          throw Error('Multiple states in one group');
        const note = { ...structuredClone(n), revision: 1 };
        syncDeadlines(note);
        return note;
      }));
      result = 1;
      break;
    case 'save': {
      const n = find(r.note.id);
      if (n.archivedAt || n.revision !== r.note.revision) throw Error('Edit conflict');
      Object.assign(n, { title: r.note.title, content: r.note.content, updatedAt: r.note.updatedAt });
      result = ++n.revision;
      break;
    }
    case 'removeFolder':
      if (id === QUICK) throw Error(QUICK);
      for (const item of db.templates)
        if (item.folderId === id) {
          item.folderId = r.target;
          item.revision++;
        }
      db.folders = db.folders.filter((f) => f.id !== id);
      db.notes.forEach((n) => {
        if (n.folderId === id) n.folderId = n.archivedAt ? QUICK : r.target;
      });
      break;
    case 'folder':
      if (id === QUICK && r.name !== 'QuickNotes') throw Error(QUICK);
      if (db.folders.some((f) => f.id !== id && f.name.toLowerCase() === r.name.toLowerCase()))
        throw Error('Duplicate folder');
      {
        const f = db.folders.find((f) => f.id === id);
        const folder = { id, name: r.name, description: r.description ?? f?.description };
        if (f) Object.assign(f, folder);
        else db.folders.push(folder);
      }
      break;
    case 'removeTag':
      db.tags = db.tags.filter((t) => t.id !== id);
      db.tagGroups = db.tagGroups.map((g) => ({ ...g, order: g.order.filter((t) => t !== id) }))
        .filter((g) => g.order.length);
      for (const n of db.notes) {
        n.tagIds = n.tagIds.filter((t) => t !== id);
        if (n.deadlines) delete n.deadlines[id];
        for (const d of Object.values(n.deadlines ?? {})) if (d.finishTag === id) d.finishTag = null;
      }
      break;
    case 'tag':
    case 'assign':
      if (r.op === 'tag') {
        const prev = db.tags.find((t) => t.id === id);
        const tag = {
          id,
          name: r.name,
          color: r.color,
          shade: r.shade,
          group: r.group === undefined ? prev?.group : r.group,
          description: r.description ?? prev?.description,
        };
        const tags = prev ? db.tags.map((t) => t.id === id ? tag : t) : [...db.tags, tag];
        db.tagGroups = configure(tags, tag, r.policy);
        db.tags = tags;
      }
      for (const n of rows) {
        if (n.archivedAt) continue;
        n.tagIds = assignTag(n.tagIds, db.tagGroups, r.remove, r.add);
        if (r.deadline && r.add) {
          n.deadlines = { ...n.deadlines, [r.add]: structuredClone(r.deadline as Deadline) };
        }
        syncDeadlines(n);
      }
      break;
    case 'move':
      result = rows
        .filter((n) => n.folderId !== r.target)
        .map((n) => {
          const from = n.folderId;
          n.folderId = r.target;
          n.moves = (n.moves || 0) + 1;
          return { id: n.id, from, token: n.moves };
        });
      break;
    case 'undo':
      result = (r.moves as Move[]).filter((m) => {
        const n = find(m.id);
        if (!n || n.moves !== m.token || !db.folders.some((f) => f.id === m.from)) return false;
        n.folderId = m.from;
        n.moves++;
        return true;
      }).length;
      break;
    case 'pin':
      rows.forEach((n) => (n.pinned = r.value));
      break;
    case 'archive':
    case 'unarchive':
      rows.forEach((n) => {
        n.archivedAt = r.op === 'archive' ? new Date().toISOString() : null;
        n.revision++;
      });
      break;
    case 'affected':
      return db.notes.filter(
        (n) =>
          !ids.has(n.id) && [...ids].some((id) => JSON.stringify(n.content).includes('"id":"' + id + '"'))
      ).length;
    case 'delete':
      db.notes = db.notes.filter((n) => !ids.has(n.id));
      break;
    case 'duplicate': {
      const keys = new Map(rows.map((n) => [n.id, crypto.randomUUID()]));
      for (const n of rows) {
        const id = keys.get(n.id)!;
        result ??= id;
        const content = JSON.parse(JSON.stringify(n.content), (k, v) =>
          k === 'id' && keys.has(v) ? keys.get(v) : v
        );
        db.notes.push({
          ...n,
          deadlines: structuredClone(n.deadlines),
          id,
          content,
          title: n.title + (r.suffix ?? ' (copy)'),
          pinned: false,
          createdAt: new Date().toISOString(),
        });
      }
      break;
    }
    default:
      return null;
  }
  try {
    localStorage.setItem(key, JSON.stringify(db));
  } catch (error) {
    Object.assign(db, decode());
    throw error;
  }
  return result;
}
