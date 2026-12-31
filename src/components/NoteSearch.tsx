import { createPortal } from 'react-dom';
import { queryPage } from '../lib/storage';
import { useState, useRef, useEffect, type RefObject } from 'react';
import { Search, X, FileText } from 'lucide-react';
import type { NoteSummary as Note, View, LibraryInfo, NotePage } from '../types';
import { t } from '../lib/i18n';
import { type Filters, type SortOrder, normalizeSearch } from '../lib/model';

function excerpt(text: string, words: string[], crop = false) {
  const folded = text.normalize('NFC').replace(/\s+/g, ' ').trim();
  const haystack = normalizeSearch(folded);
  const ranges: [number, number][] = [];
  for (const word of words) {
    const start = haystack.indexOf(word);
    if (start >= 0) ranges.push([start, start + word.length]);
  }
  ranges.sort((a, b) => a[0] - b[0]);
  let cursor = crop ? Math.max(0, (ranges[0]?.[0] ?? 0) - 24) : 0;
  const spans: React.ReactNode[] = cursor ? ['…'] : [];
  for (const [start, end] of ranges) {
    if (start < cursor) continue;
    spans.push(folded.slice(cursor, start), <mark key={start}>{folded.slice(start, end)}</mark>);
    cursor = end;
  }
  return [...spans, folded.slice(cursor, cursor + 100)];
}

export function NoteSearch({
  container,
  preview,
  flush,
  workspace,
  view,
  field,
  query,
  apply,
  filters,
  sort,
}: {
  container: HTMLElement | null;
  preview: (active: boolean) => void;
  filters: Filters;
  sort: SortOrder;
  flush: () => Promise<void>;
  workspace: LibraryInfo;
  view: View;
  field: RefObject<HTMLInputElement | null>;
  query: string;
  apply: (query: string, id?: string) => void;
}) {
  const [draft, setDraft] = useState(query);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const composing = useRef(false);
  const pendingEnter = useRef(false);
  const words = normalizeSearch(draft).split(/\s+/).filter(Boolean);
  const show = open && words.length > 0;
  const [error, setError] = useState('');
  useEffect(() => {
    preview(show);
    return () => preview(false);
  }, [show, preview]);
  const score = (note: Note) => words.filter((word) => normalizeSearch(note.title).includes(word)).length;
  const [page, setPage] = useState<NotePage>();
  useEffect(() => {
    let live = true;
    setPage(undefined);
    setError("");
    if (!show) return;
    const timer = setTimeout(
      () =>
        void flush()
          .then(() => queryPage({ view, query: draft, sort, filters }))
          .then((data) => {
            if (live) setPage(data);
          })
          .catch(err => { if (live) { pendingEnter.current = false; setError(String(err)); } }),
      22
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [view, draft, sort, filters, show, workspace]);
  const matches = page?.items.slice().sort((a, b) => score(b) - score(a)) ?? [];
  const items = matches.slice(0, 7);
  const active = ((index % (items.length + 1)) + items.length + 1) % (items.length + 1);
  const close = () => {
    pendingEnter.current = false;
    setOpen(false);
    setDraft(query);
    setIndex(0);
  };
  const choose = (i: number) => {
    if (composing.current || !(page?.total ?? 0)) return;
    const term = items[i] ? '' : draft.trim();
    apply(term, items[i]?.id);
    pendingEnter.current = false;
    setOpen(false);
    setDraft(term);
    field.current?.blur();
  };
  useEffect(() => {
    if (page && pendingEnter.current) {
      pendingEnter.current = false;
      choose(0);
    }
  }, [page]);
  useEffect(close, [query, view, filters]);
  useEffect(() => {
    if (show) document.getElementById('match-' + active)?.scrollIntoView({ block: 'nearest' });
  }, [active, show]);
  return (
    <div className="search-field" data-window-no-drag>
      <Search size={17} />
      <input
        ref={field}
        value={draft}
        autoComplete="off"
        aria-autocomplete="list"
        aria-controls={show ? 'matches' : undefined}
        aria-activedescendant={show && (page?.total ?? 0) ? 'match-' + active : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          composing.current = false;
          close();
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
        }}
        onChange={(e) => {
          pendingEnter.current = false;
          setDraft(e.target.value);
          setOpen(true);
          setIndex(0);
        }}
        onKeyDown={(e) => {
          if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === 'Escape') {
            e.stopPropagation();
            field.current?.blur();
            return;
          }
          if (!show) return;
          if (e.key === 'Enter') {
            e.preventDefault();
            if (!page) pendingEnter.current = true;
            else choose(active);
          }
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            setIndex((i) => i + (e.key === 'ArrowDown' ? 1 : -1));
          }
        }}
        placeholder={t('Search notes', 'Tìm kiếm ghi chú')}
        aria-label={t('Search notes', 'Tìm ghi chú')}
      />
      {draft || query ? (
        <button
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (query) apply('');
            setDraft('');
            field.current?.focus();
          }}
          aria-label={t('Clear search', 'Xoá tìm kiếm')}
        >
          <X size={14} />
        </button>
      ) : (
        <span aria-hidden="true" />
      )}
      {show && container && createPortal(
        <div
          className="matches"
          role="listbox"
          id="matches"
          data-ready={!!page}
          data-count={page?.total ?? 0}
          onMouseDown={(e) => e.preventDefault()}
        >
          {error && <p role="alert">{error}</p>}
          {items.map((note, i) => (
            <button
              key={note.id}
              id={'match-' + i}
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              onClick={() => choose(i)}
            >
              <FileText size={16} />
              <span>
                {excerpt(note.title || t('New note', 'Ghi chú mới'), words)}
                <small>
                  <bdi data-hint-folder={note.folderId}>{workspace.folders.find((f) => f.id === note.folderId)?.name}</bdi>
                  {' · '}
                  {excerpt(note.preview, words, true)}
                </small>
              </span>
            </button>
          ))}
          {(page?.total ?? 0) ? (
            <button
              role="option"
              id={'match-' + items.length}
              tabIndex={-1}
              aria-selected={active === items.length}
              onClick={() => choose(items.length)}
            >
              <Search size={16} />
              {t('Show all results', 'Xem tất cả kết quả')} ({page?.total ?? 0})
            </button>
          ) : !page ? (!error && <div role="status">{t('Searching…','Đang tìm…')}</div>) : (
            <div className="menu-heading">{t('No notes found', 'Chưa tìm thấy ghi chú')}</div>
          )}
        </div>, container
      )}
    </div>
  );
}
