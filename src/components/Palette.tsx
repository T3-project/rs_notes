import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  Command as CommandIcon,
  FileText,
  Folder as FolderIcon,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { complete, parseCommand, type Command } from '../lib/commands';
import { t } from '../lib/i18n';
import { queryPage, request } from '../lib/storage';
import { policyFor } from '../lib/tag-groups';
import { KindIcon } from './TagGroups';
import type { Template } from '../lib/workspace';
import type { LibraryInfo, NoteSummary } from '../types';

type Hit = Pick<NoteSummary, 'id' | 'folderId' | 'title'>;
interface Option {
  label: string;
  detail?: string;
  icon: React.ReactNode;
  run: () => void;
  fill?: string;
}
const log: string[] = [];
export function Palette({
  mode,
  initial,
  lib,
  recent,
  templates,
  close,
  execute,
  advanced,
  open,
  flush,
}: {
  mode: 'quick' | 'command';
  initial?: string;
  lib: LibraryInfo;
  recent: string[];
  templates: Template[];
  close: () => void;
  execute: (cmd: Command) => void;
  advanced: () => void;
  open: (id: string) => void;
  flush: () => Promise<void>;
}) {
  const quick = mode === 'quick';
  const [draft, set] = useState(initial ?? '');
  const [index, select] = useState(0);
  const [result, show] = useState<{ term: string; items: Hit[]; total?: number; error?: string }>();
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const composing = useRef(false);
  const pending = useRef(false);
  const value = draft.trim();
  let command: Command | undefined,
    error = '';
  if (!quick && value) {
    try {
      command = parseCommand(value, lib, templates);
    } catch (e) {
      error = (e as Error).message;
    }
  }
  const found = command?.op === 'notes' ? command.filters : undefined;
  const ready = result?.term === value ? result : undefined;
  useLayoutEffect(() => {
    const previous = document.activeElement as HTMLElement;
    input.current?.focus();
    if (initial) input.current?.setSelectionRange(initial.length, initial.length);
    return () => previous?.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!quick && !found) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        await flush();
        if (!live) return;
        const page = quick
          ? { items: await request<Hit[]>({ op: 'quick', term: value, ids: recent }) }
          : await queryPage({ view: 'all', query: '', sort: 'updated', filters: found! });
        if (live) show({ term: value, ...page });
      } catch (e) {
        if (live) show({ term: value, items: [], error: String(e) });
      }
    }, 45);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [value, quick, lib, templates]);
  const fill = (v: string) => {
    set(v);
    select(0);
    pending.current = false;
    input.current?.focus();
  };
  const run = (c: Command) => {
    if (value) log.splice(0, log.length, ...[value, ...log.filter((s) => s !== value)].slice(0, 8));
    execute(c);
  };
  const suggestions = quick ? [] : complete(draft.trimStart(), lib, templates);
  const issue = ready?.error || (error && !suggestions.length ? error : '');
  const noMatches = (command?.op === 'tags' || command?.op === 'folders') && !command.items.length;
  const options: Option[] = [];
  const addHits = () =>
    ready?.items.forEach((n) =>
      options.push({
        label: n.title || t('New note', 'Ghi chú mới'),
        detail: lib.folders.find((f) => f.id === n.folderId)?.name,
        icon: <FileText />,
        run: () => open(n.id),
      })
    );
  if (quick) addHits();
  else {
    if (command?.op === 'create')
      options.push({
        label: t('Create', 'Tạo') + ' · ' + (command.name || command.template?.name || command.entity),
        detail: command.folder?.name ?? command.group ?? command.desc,
        icon: <CommandIcon />,
        run: () => run(command!),
      });
    if (found)
      options.push({
        label: t('Apply filters', 'Áp dụng bộ lọc'),
        detail: String(ready?.total ?? '…'),
        icon: <Search />,
        run: () => run(command!),
      });
    if (command?.op === 'tags')
      for (const tag of command.items)
        options.push({
          label: tag.name,
          detail: tag.group ?? undefined,
          icon: <KindIcon tag={tag} kind={policyFor(lib.tagGroups, tag.id)?.kind} />,
          run: () => run({ op: 'tags', items: [tag] }),
        });
    if (command?.op === 'folders')
      for (const f of command.items)
        options.push({ label: f.name, icon: <FolderIcon />, run: () => run({ op: 'folders', items: [f] }) });
    for (const s of suggestions)
      options.push({ ...s, fill: s.value, detail: s.value, icon: <CommandIcon />, run: () => fill(s.value) });
    if (found) addHits();
    if (!value) {
      options.push({
        label: t('Advanced search', 'Tìm kiếm nâng cao'),
        icon: <SlidersHorizontal />,
        run: advanced,
      });
      for (const v of log)
        options.push({
          label: v,
          detail: t('Recent', 'Gần đây'),
          icon: <CommandIcon />,
          fill: v,
          run: () => fill(v),
        });
    }
  }
  const active = Math.min(index, Math.max(0, options.length - 1));
  useEffect(() => {
    list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
  }, [active]);
  useEffect(() => {
    if (ready && pending.current) {
      pending.current = false;
      options[0]?.run();
    }
  }, [ready]);
  const label = quick ? t('Find by title', 'Tìm theo tiêu đề') : t('Command palette', 'Bảng lệnh');
  return (
    <div
      className="dialog-backdrop palette-layer"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="palette" role="dialog" aria-modal="true" aria-label={label}>
        <div className="search-row">
          {quick ? <Search size={18} /> : <CommandIcon size={18} />}
          <input
            role="combobox"
            ref={input}
            value={draft}
            aria-label={label}
            aria-controls="choices"
            aria-expanded
            aria-invalid={!!issue}
            aria-describedby={issue ? 'command-error' : undefined}
            aria-activedescendant={options.length ? 'choice-' + active : undefined}
            autoComplete="off"
            placeholder={label}
            onChange={(e) => fill(e.target.value)}
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            onKeyDown={(e) => {
              if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) return;
              if (e.key === 'Escape') {
                e.stopPropagation();
                close();
                return;
              }
              if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab'].includes(e.key)) return;
              e.preventDefault();
              if (e.key === 'Tab') {
                const choice = options[active]?.fill ?? suggestions[0]?.value;
                if (choice) fill(choice);
              } else if (e.key === 'Enter') {
                if (quick && !ready) pending.current = true;
                else options[active]?.run();
              } else if (options.length)
                select((active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
            }}
          />
          <button tabIndex={-1} aria-label={t('Close', 'Đóng')} onClick={close}>
            <X size={16} />
          </button>
        </div>
        {issue && (
          <p id="command-error" role="alert">
            {issue}
          </p>
        )}
        {noMatches && (
          <p className="hint" role="status">
            {t('No matches', 'Không có kết quả')}
          </p>
        )}
        {!quick && !issue && !noMatches && value && (
          <p className="hint">
            {value.startsWith('create ')
              ? t(
                  'Quote names with spaces. Enter to create.',
                  'Tên có khoảng trắng cần dấu nháy kép. Enter để tạo.'
                )
              : t(
                  'Comma = OR · Space = AND · Quote phrases',
                  'Dấu phẩy = hoặc · Khoảng trắng = và · Đặt cụm từ trong dấu nháy kép'
                )}
          </p>
        )}
        <div id="choices" ref={list} role="listbox">
          {options.map((o, i) => (
            <button
              role="option"
              tabIndex={-1}
              key={i}
              id={'choice-' + i}
              aria-selected={active === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={o.run}
            >
              {o.icon}
              <span>{o.label}</span>
              <small>{o.detail}</small>
            </button>
          ))}
          {!options.length && !issue && !noMatches && (
            <p role="status">{quick && !ready ? '…' : t('No results', 'Không có kết quả')}</p>
          )}
        </div>
        <footer>
          ↑ ↓ {t('Navigate', 'Di chuyển')}　{!quick && 'Tab ' + t('Complete', 'Gợi ý') + '　'}↵{' '}
          {t('Choose', 'Chọn')}　Esc
        </footer>
      </div>
    </div>
  );
}
