import { useState, useRef, useEffect, type RefObject } from 'react';
import { Search, X, FileText } from 'lucide-react';
import type { Note, View, Workspace } from '../types';
import { t } from '../lib/i18n';
import { normalizeSearch, visibleNotes } from '../lib/model';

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
  workspace,
  view,
  field,
  query,
  apply,
}: {
  workspace: Workspace;
  view: View;
  field: RefObject<HTMLInputElement | null>;
  query: string;
  apply: (query: string, id?: string) => void;
}) {
  const [draft, setDraft] = useState(query);
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const composing = useRef(false);
  const words = normalizeSearch(draft).split(/\s+/).filter(Boolean);
  const show = open && words.length > 0;
  const score = (note: Note) => words.filter((word) => normalizeSearch(note.title).includes(word)).length;
  const matches = show ? visibleNotes(workspace, view, draft).sort((a, b) => score(b) - score(a)) : [];
  const items = matches.slice(0, 7);
  const active = Math.min(index, items.length);
  const close = () => {
    setOpen(false);
    setDraft(query);
    setIndex(0);
  };
  const choose = (i: number) => {
    if (composing.current || !matches.length) return;
    const term = items[i] ? '' : draft.trim();
    apply(term, items[i]?.id);
    setOpen(false);
    setDraft(term);
    field.current?.blur();
  };
  useEffect(close, [query, view]);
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
        aria-activedescendant={show && matches.length ? 'match-' + active : undefined}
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
            choose(active);
          }
          if (['ArrowDown', 'ArrowUp'].includes(e.key)) {
            e.preventDefault();
            setIndex((active + (e.key === 'ArrowDown' ? 1 : items.length)) % (items.length + 1));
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
        <kbd>Ctrl K</kbd>
      )}
      {show && (
        <div
          className="dropdown matches"
          role="listbox"
          id="matches"
          data-count={matches.length}
          onMouseDown={(e) => e.preventDefault()}
        >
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
                  {workspace.folders.find((f) => f.id === note.folderId)?.name} ·{' '}
                  {excerpt(note.plainText, words, true)}
                </small>
              </span>
            </button>
          ))}
          {matches.length ? (
            <button
              role="option"
              id={'match-' + items.length}
              tabIndex={-1}
              aria-selected={active === items.length}
              onClick={() => choose(items.length)}
            >
              <Search size={16} />
              {t('Show all results', 'Xem tất cả kết quả')} ({matches.length})
            </button>
          ) : (
            <div className="menu-heading">{t('No notes found', 'Chưa tìm thấy ghi chú')}</div>
          )}
        </div>
      )}
    </div>
  );
}
