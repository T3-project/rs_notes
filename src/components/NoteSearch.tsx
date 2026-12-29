import { useState, useRef, useEffect, type RefObject } from 'react';
import { Search, X, FileText } from 'lucide-react';
import type { Note, View, Workspace } from '../types';
import { t } from '../lib/i18n';
import { type Filters, type SortOrder, normalizeSearch, toggleId, visibleNotes } from '../lib/model';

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
  apply, filters, sort,
}: {
  filters: Filters;
  sort: SortOrder;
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
  const matches = show ? visibleNotes(workspace, view, draft,sort,filters).sort((a, b) => score(b) - score(a)) : [];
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
        <kbd>Ctrl P</kbd>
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

export function AdvancedSearch({ workspace, view, filters, query, apply }: {
  workspace: Workspace; view: View; filters: Filters; query: string;
  apply: (scope: View, filters: Filters, query: string) => void;
}) {
  const [text, setText] = useState(query);
  const [scope, setScope] = useState(view);
  const [draft, setDraft] = useState(filters);
  const dates = [['created',t('Created','Ngày tạo')],['updated',t('Modified','Ngày chỉnh sửa')]] as const;
  const invalid = dates.some(([field]) => (draft[`${field}From`] || '') > (draft[`${field}To`] || '9999-12-31'));
  return <form className="advanced" onSubmit={event => {
    event.preventDefault();
    if (!invalid) apply(scope, scope === 'untagged' ? {...draft,tags:[]} : draft, text.trim());
  }}>
    <input type="search" className="dialog-input" aria-label={t('Keywords','Từ khoá')} placeholder={t('Keywords','Từ khoá')}
      value={text} onChange={event=>setText(event.target.value)} />
    <label>{t('Search in','Tìm trong')}
      <select value={scope} onChange={e=>setScope(e.target.value as View)}>
        <option value="all">{t('All notes','Tất cả ghi chú')}</option>
        <option value="pinned">{t('Pinned','Đã ghim')}</option>
        <option value="untagged">{t('Uncategorized','Chưa phân loại')}</option>
        <option value="trash">{t('Trash','Thùng rác')}</option>
        {workspace.folders.map(f=><option key={f.id} value={'folder:'+f.id}>{f.name}</option>)}
      </select>
    </label>
    <label>{t('Match','Nội dung')}
      <select value={draft.field || 'both'} onChange={e=>setDraft({...draft, field:e.target.value as Filters['field']})}>
        <option value="both">{t('Title and body','Tiêu đề và nội dung')}</option>
        <option value="title">{t('Title only','Chỉ tiêu đề')}</option>
        <option value="body">{t('Body only','Chỉ nội dung')}</option>
      </select>
    </label>
    {!!workspace.tags?.length && scope !== 'untagged' && <div role="group" aria-label={t('Match all tags','Có đủ các thẻ')}>
      {workspace.tags.map(tag=><button key={tag.id} type="button" aria-pressed={draft.tags.includes(tag.id)}
        onClick={()=>setDraft({...draft,tags:toggleId(draft.tags,tag.id)})}>{tag.name}</button>)}
    </div>}
    {dates.map(([field,label])=><fieldset key={field}><legend>{label}</legend>
      {(['From','To'] as const).map((edge,i)=><label key={edge}>{i ? t('To','Đến') : t('From','Từ')}
        <input type="date" aria-label={label+' '+(i?t('to','đến'):t('from','từ'))}
          value={draft[`${field}${edge}`] || ''} onChange={e=>setDraft({...draft,[field+edge]:e.target.value})}/>
      </label>)}
    </fieldset>)}
    {invalid && <small role="alert">{t('End date precedes start date.','Ngày kết thúc trước ngày bắt đầu.')}</small>}
    {scope !== 'pinned' && <label><input type="checkbox" checked={!!draft.pinned}
      onChange={e=>setDraft({...draft,pinned:e.target.checked})}/>{t('Pinned only','Chỉ ghi chú đã ghim')}</label>}
    {scope !== 'trash' && <label><input type="checkbox" checked={!!draft.includeTrash}
      onChange={e=>setDraft({...draft,includeTrash:e.target.checked})}/>{t('Include Trash','Bao gồm Thùng rác')}</label>}
    <div className="dialog-actions">
      <button type="button" onClick={()=>{setScope('all');setDraft({tags:[]});setText('');}}>{t('Reset','Đặt lại')}</button>
      <button type="submit" disabled={invalid}>{t('Search','Tìm kiếm')}</button>
    </div>
  </form>;
}
