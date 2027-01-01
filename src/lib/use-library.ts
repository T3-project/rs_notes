import { useState, useRef, useMemo, useEffect, useLayoutEffect, useCallback } from 'react';
import { detached, startup, task, readTemplate, templateDocument, templateSnapshot, type Draft, type Template } from './workspace';
import { request, getNote, queryPage, queryIds, native } from './storage';
import { isBlankNote, newNote } from './model';
import type {
  OpenNote,
  LibraryInfo,
  NoteSummary,
  NotePage,
  EditorDocument,
  NoteEdit,
  NoteQuery,
  SaveStatus,
} from '../types';
import { cardLayout, tagIndex, type ListPosition } from './card-layout';
import { normalizeTags } from './tag-groups';
import { SaveQueue } from './save-queue';
import { setImageDimensions } from './rich-nodes';

const empty: LibraryInfo = { folders: [], tags: [], live: 0, archived: 0, pinned: 0 };
const PAGE = 100;
export function useLibrary(
  q: NoteQuery,
  scroller: HTMLElement | null,
  height: number,
  rowHeight: number,
  showTags: boolean,
  allRows: boolean,
  report: (s: string) => void,
  planning = false, quiet = false
) {
  const skipSelection = useRef(startup.has('blank') || detached);
  const [info, setInfo] = useState(empty);
  const [selected, setSelected] = useState<EditorDocument>();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [backlinks, setBacklinks] = useState<NoteSummary[]>([]);
  const [saveStatus, status] = useState<SaveStatus>('saved');
  const [saveError, error] = useState('');
  const [offset, setWindowTop] = useState(0);
  // The scroller owns exact pixels. Move the virtual window in steps smaller
  // than its six-row overscan instead of rebuilding the whole app per pixel.
  const setOffset = (top: number) => {
    const step = rowHeight * 3;
    setWindowTop(Math.floor(Math.max(0, top) / step) * step);
  };
  const [total, setTotal] = useState(0);
  const [version, refresh] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [group, setGroup] = useState(new Set<string>());
  const preserve = useRef(false);
  const anchor = useRef('');
  const go = useRef<{ id?: string; index?: number; position?: ListPosition; keepTemplate?: boolean }>({
    id: startup.get('note') ?? undefined,
  });
  const selectedRef = useRef<EditorDocument | undefined>(undefined);
  const ticket = useRef(0),
    generation = useRef(0);
  const [pages, setPages] = useState(new Map<number, NotePage>());
  const cache = useRef(pages);
  const pending = useRef(new Set<number>());
  const fail = useRef(report);
  fail.current = report;
  const refreshTemplates = useCallback(async () => {
    try {
      const list = await request<Template[]>({ op: 'templates' });
      setTemplates(list);
      // Removing a folder moves its templates and increments their revisions.
      const active = selectedRef.current;
      if (!active?.template) return;
      const moved = list.find((item) => item.id === active.id);
      if (moved?.tagIds) {
        active.tagIds = moved.tagIds;
        setSelected({ ...active });
      }
      if (moved && moved.folderId !== active.folderId) {
        active.folderId = moved.folderId;
        active.revision = moved.revision;
        setSelected({ ...active });
      }
    } catch (e) {
      fail.current(String(e));
    }
  }, []);
  const store = (page: NotePage) => {
    const m = cache.current;
    m.delete(page.offset);
    m.set(page.offset, page);
    if (m.size > 5) m.delete(m.keys().next().value!);
    setPages(new Map(m));
    setTotal(page.total);
  };
  const [queue] = useState(
    () =>
      new SaveQueue(
        async (note) => {
          if (!note.template) return request<number>({ op: 'save', note });
          await request({ op: 'saveTemplate', item: templateSnapshot(note) });
          return note.revision + 1;
        },
        (state, msg) => {
          status(state);
          error(msg || '');
        },
        (note) => {
          const active = selectedRef.current;
          if (active?.id === note.id) {
            active.revision = note.revision;
            active.content = note.content;
            setSelected({ ...active, updatedAt: note.updatedAt });
          }
          if (note.template) {
            // Update the menu even if a navigation unmounts the editor in the same tick.
            const { content: _content, ...item } = templateSnapshot(note);
            setTemplates((list) =>
              [...list.filter((v) => v.id !== item.id), item].sort((a, b) => a.name.localeCompare(b.name))
            );
            return;
          }
          // Refresh only the affected page. Keep the editor instance and scroll position.
          const g = generation.current;
          const index = [...cache.current.values()].find((p) =>
            p.items.some((n) => n.id === note.id)
          )?.offset;
          if (index != null)
            void queryPage(current.current, index)
              .then((p) => {
                if (g === generation.current) {
                  if (current.current.sort !== 'created' || current.current.query) {
                    cache.current = new Map();
                    pending.current.clear();
                  }
                  store(p);
                }
              })
              .catch((e) => fail.current(String(e)));
        }
      )
  );
  const current = useRef(q);
  current.current = q;
  const edit = (sourceId: string, patch: NoteEdit) => {
    const n = selectedRef.current;
    // An outgoing editor may still emit onUpdate between getNote and React's commit.
    if (!n || n.id !== sourceId || n.archivedAt) return;
    if (patch.tagIds && n.template) {
      n.tagIds = patch.tagIds;
      setSelected({ ...n });
    }
    if (patch.title != null) {
      n.title = patch.title;
      setSelected({ ...n });
    }
    queue.edit(n, patch);
  };
  const activate = useCallback(({ note, dimensions }: OpenNote) => {
    setImageDimensions(dimensions);
    selectedRef.current = note;
    setSelected(note);
    setBacklinks([]);
  }, []);
  const openTemplate = async (item: Draft, copied = false) => {
    const token = ++ticket.current;
    if (native && !(await task<boolean>('claim', { id: item.id, focus: true }))) return false;
    if (ticket.current !== token || queue.pending) {
      if (native) await task('claim', { id: selectedRef.current?.id || '' });
      return false;
    }
    const doc = templateDocument(item);
    skipSelection.current = false;
    clearSelection();
    activate({ note: doc, dimensions: {} });
    // Blank templates stay transient until the first edit.
    if (copied) queue.edit(doc, {});
    return true;
  };
  const activeTemplate = () => {
    const active = selectedRef.current;
    return active?.template ? templateSnapshot(active) : undefined;
  };
  // Called after the write queue flushes, so even the last keystroke counts.
  const createOrReuse = async (folderId: string, tagIds: string[]) => {
    const active = selectedRef.current;
    if (
      active &&
      !active.template &&
      !active.archivedAt &&
      active.folderId === folderId &&
      tagIds.every((id) => active.tagIds.includes(id)) &&
      isBlankNote(active)
    ) {
      return active.id;
    }

    const note = { ...newNote(folderId), tagIds };
    normalizeTags(note,info.tagGroups??[]);
    await request({ op: 'create', note });
    // A second click can arrive before the refreshed list has loaded.
    if (native) await task('claim', { id: note.id });
    skipSelection.current = false;
    ticket.current++;
    activate({ note, dimensions: {} });
    return note.id;
  };
  const open = useCallback(
    async (id: string, explicit = true) => {
      const token = ++ticket.current;
      try {
        await queue.flush();
        if (token !== ticket.current) return;
        if (!id) {
          if (native && selectedRef.current) await task('claim', { id: '' });
          selectedRef.current = undefined;
          setSelected(undefined);
          setBacklinks([]);
          return;
        }
        const data = await getNote(id);
        if (token !== ticket.current || queue.pending) return;
        if (native && (await task<boolean>('claim', { id, focus: explicit })) === false) return;
        if (token !== ticket.current || queue.pending) {
          if (native) await task('claim', { id: selectedRef.current?.id || '' });
          return;
        }
        skipSelection.current = false;
        activate(data);
        const page = await queryPage({
          view: 'all',
          sort: 'updated',
          query: '',
          filters: { tags: [] },
          linksTo: id,
        });
        if (token === ticket.current) setBacklinks(page.items.filter((n) => n.id !== id));
      } catch (e) {
        fail.current(String(e));
      }
    },
    [queue, activate]
  );
  const at = (i: number) => pages.get(Math.floor(i / PAGE) * PAGE)?.items[i % PAGE];
  const notes = useMemo(() => [...pages.values()].flatMap((p) => p.items), [pages]);
  const position = (id: string) => {
    for (const p of pages.values()) {
      const i = p.items.findIndex((n) => n.id === id);
      if (i >= 0) return p.offset + i;
    }
    return -1;
  };
  const reveal = useCallback((id?: string, index?: number, position?: ListPosition) => {
    if (id) skipSelection.current = false;
    go.current = { id, index, position };
    refresh((x) => x + 1);
  }, []);
  const reload = (keep = false) => {
    preserve.current = keep;
    if (selectedRef.current?.template) {
      go.current = { keepTemplate: true };
      refresh((v) => v + 1);
      return;
    }
    reveal(
      selectedRef.current?.id,
      Math.max(0, position(selectedRef.current?.id || '')),
      listPosition()
    );
  };
  const index = useMemo(() => tagIndex(info), [info]);
  const geometry = useMemo(() => cardLayout(pages, index, rowHeight, showTags, allRows, quiet), [pages, index, rowHeight, showTags, allRows, quiet]);
  const listPosition = () => geometry.capture(scroller?.scrollTop ?? 0, total);
  const scroll = useRef({ rowHeight, showTags, allRows, quiet });
  scroll.current = { rowHeight, showTags, allRows, quiet };
  const jump = useRef<{ catalog: LibraryInfo; top: number } | null>(null);
  const last = useRef({ geometry, info, total });
  useLayoutEffect(() => {
    const previous = last.current;
    last.current = { geometry, info, total };
    if (!scroller) return;
    if (jump.current?.catalog === info) {
      scroller.scrollTop = jump.current.top;
      jump.current = null;
      setWindowTop(scroller.scrollTop);
      return;
    }
    if (previous.info !== info || previous.total !== total || !total) return;
    const y = scroller.scrollTop;
    const position = previous.geometry.capture(y, total);
    const bottom = previous.geometry.top(total) + 22 - y - scroller.clientHeight <= 1;
    if (bottom && y > 0) scroller.scrollTop = scroller.scrollHeight;
    else {
      const next = geometry.restore(position, total);
      if (next !== y) scroller.scrollTop = next;
    }
    setWindowTop(scroller.scrollTop);
  }, [geometry, info, total, scroller]);
  useEffect(() => {
    const gen = ++generation.current;
    ticket.current++;
    const keep = preserve.current;
    preserve.current = false;
    const dest = go.current;
    go.current = {};
    pending.current.clear();
    if (!keep) {
      setGroup(new Set());
      anchor.current = '';
    }
    void (async () => {
      await queue.flush();
      if (gen !== generation.current) return;
      const info = request<LibraryInfo>({ op: 'info', archive: q.view === 'archive' });
      if (planning) {
        const catalog = await info;
        if(gen!==generation.current) return;
        cache.current = new Map();
        setPages(new Map()); setTotal(0); setInfo(catalog); setLoaded(true);
        await open('');
        return;
      }
      if(q.view==='templates') {
        const [catalog,list]=await Promise.all([info,request<Template[]>({op:'templates'})]);
        if(gen!==generation.current)return;
        setInfo(catalog);setTemplates(list);setLoaded(true);
        cache.current=new Map(); setPages(new Map());setTotal(0);
        const active=selectedRef.current;
        if(dest.keepTemplate && active?.template && (!active.revision || list.some(t=>t.id===active.id))) return;
        const target=dest.id && list.find(t=>t.id===dest.id);
        if(!target) await open('');
        else {
          const draft=await readTemplate(target);
          if(gen===generation.current) await openTemplate(draft);
        }
        return;
      }
      const [catalog, page] = await Promise.all([info, queryPage(q, 0, dest.id)]);
      let first = page;
      const i = page.index ?? Math.max(0, Math.min(dest.index ?? 0, page.total - 1));
      if (i >= page.offset + 100 || i < page.offset) first = await queryPage(q, Math.floor(i / 100) * 100);
      if (gen !== generation.current) return;
      cache.current = new Map();
      store(first);
      setInfo(catalog);
      setLoaded(true);
      if (skipSelection.current || detached) return;
      const editing = selectedRef.current;
      if (dest.keepTemplate && editing?.template && catalog.folders.some((f) => f.id === editing.folderId))
        return;
      const note = first.items[i - first.offset];
      const position = dest.position ?? { row: Math.max(0, i - 1), inset: 0 };
      const top = position.row || position.inset
        ? cardLayout(cache.current, tagIndex(catalog), scroll.current.rowHeight, scroll.current.showTags, scroll.current.allRows, scroll.current.quiet)
            .restore(position, page.total)
        : 0;
      jump.current = { catalog, top };
      setWindowTop(top);
      const active = selectedRef.current;
      if (active && note && active.id === note.id && active.revision === note.revision) {
        // The list can arrive after typing starts in a newly opened note.
        // At the same revision only the editor can have a newer title.
        const updated = { ...active, ...note, title: active.title };
        selectedRef.current = updated;
        setSelected(updated);
      } else await open(note?.id || '', !!dest.id);
    })().catch((e) => fail.current(String(e)));
    return () => {
      generation.current++;
    };
  }, [q, version, queue, open, planning]);
  const start = Math.max(0, geometry.at(offset, total) - 6);
  const end = Math.min(total, geometry.at(offset + height, total) + 1 + 6);
  useEffect(() => {
    if(planning || q.view==='templates') return;
    const gen = generation.current;
    for (let i = Math.floor(start / PAGE) * PAGE; i < end; i += PAGE) {
      if (pages.has(i) || pending.current.has(i)) continue;
      pending.current.add(i);
      void queryPage(q, i, undefined, pages.get(i - PAGE)?.items[PAGE - 1])
        .then((page) => {
          if (gen === generation.current) store(page);
        })
        .catch((e) => fail.current(String(e)))
        .finally(() => {
          if (gen === generation.current) pending.current.delete(i);
        });
    }
  }, [start, end, q, pages, planning]);
  const rows = Array.from({ length: Math.max(0, end - start) }, (_, i) => ({
    note: at(i + start),
    top: geometry.top(i + start),
    height: geometry.top(i + start + 1) - geometry.top(i + start),
  }));
  const ids = useMemo(
    () => (group.size ? group : new Set(selected && !selected.template ? [selected.id] : [])),
    [group, selected]
  );
  const clearSelection = useCallback(() => {
    setGroup(new Set());
    anchor.current = '';
  }, []);
  const selectAll = async () => {
    const list = await queryIds(q);
    if (q === current.current) setGroup(new Set(list));
  };
  const select = async (n: NoteSummary, e: React.MouseEvent) => {
    const id = n.id;
    if (e.shiftKey) {
      const list = await queryIds(q);
      if (q !== current.current) return;
      const a = Math.max(0, list.indexOf(anchor.current || selected?.id || '')),
        b = list.indexOf(id);
      anchor.current = list[a];
      setGroup(new Set(list.slice(Math.min(a, b), Math.max(a, b) + 1)));
      return;
    } else if (e.metaKey || e.ctrlKey) {
      const next = new Set(ids);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      setGroup(next);
      if (next.size && !next.has(selected?.id ?? '')) {
        anchor.current = [...next][0];
        void open(anchor.current);
      }
      return;
    } else {
      clearSelection();
      anchor.current = id;
    }
    void open(id);
  };
  useEffect(() => {
    const start = () => {
      queue.composing = true;
    };
    const end = () => {
      queue.composing = false;
      queue.schedule();
    };
    const unload = (e: BeforeUnloadEvent) => {
      if (queue.pending) {
        e.preventDefault();
        void queue.flush().catch(() => {});
      }
    };
    document.addEventListener('compositionstart', start, true);
    document.addEventListener('compositionend', end, true);
    window.addEventListener('beforeunload', unload);
    return () => {
      document.removeEventListener('compositionstart', start, true);
      document.removeEventListener('compositionend', end, true);
      window.removeEventListener('beforeunload', unload);
    };
  }, [queue]);
  return {
    info,
    selected,
    saveStatus,
    saveError,
    offset,
    total,
    notes,
    rows,
    tagIndex: index,
    listHeight: geometry.top(total),
    listPosition,
    queue,
    edit,
    createOrReuse,
    templates,
    refreshTemplates,
    openTemplate,
    activeTemplate,
    reload,
    reveal,
    open,
    backlinks,
    setOffset,
    loaded,
    ids,
    clearSelection,
    selectAll,
    select,
  };
}
