import { ChevronRight, ArrowLeft, Check, type LucideIcon } from 'lucide-react';
import { normalizeSearch } from '../lib/model';
import { t } from '../lib/i18n';
import { useState, useLayoutEffect, useRef } from 'react';

export interface Action {
  label: string;
  run?: () => void;
  icon?: LucideIcon;
  shortcut?: string;
  group?: boolean;
  children?: Action[];
  color?: string;
  tagId?: string;
  picker?: Set<string>;
  tagGroup?: string;
  section?: string;
  checked?: boolean;
  danger?: boolean;
  disabled?: boolean;
}

export interface Popup {
  label: string;
  x: number;
  y: number;
  trigger: HTMLElement;
  targets?: Set<string>;
  items: Action[];
}

export function ActionMenu({ popup, close, children, pick, page }: {
  page?: React.ReactNode;
  popup: Popup; close: () => void; children?: React.ReactNode; pick?: (targets: Set<string>) => void;
}) {
  const [path, setPath] = useState<Action[]>([]);
  const level = path.at(-1);
  const [query, setQuery] = useState('');
  const items = level?.children ?? popup.items;
  const searchable = items.length >= 12 && items.some(item => item.tagId);
  const term = normalizeSearch(query.trim());
  const matches = searchable && term ? items.filter(item =>
    !item.tagId || normalizeSearch((item.tagGroup ?? '') + ' ' + item.label).includes(term)
  ) : items;
  const back = () => {
    setQuery('');
    setPath(path.slice(0, -1));
  };
  const editing = !!page;
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const menu = ref.current!;
    const shell = menu.offsetParent as HTMLElement;
    const position = () => {
      const frame = shell.getBoundingClientRect();
      const scale = frame.width / shell.offsetWidth;
      const left = (popup.x - frame.left) / scale;
      const top = (popup.y - frame.top) / scale;
      menu.style.left = Math.max(6, Math.min(left, shell.clientWidth - menu.offsetWidth - 6)) + 'px';
      menu.style.top = Math.max(6, Math.min(top, shell.clientHeight - menu.offsetHeight - 6)) + 'px';
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(shell);
    observer.observe(menu);
    menu.scrollTop = 0;
    if (editing) return () => observer.disconnect();
    const choices = menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    const field = menu.querySelector('input');
    (field ?? choices[level && choices.length > 1 ? 1 : 0])?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [popup, level, editing]);

  useLayoutEffect(() => {
    if (editing) return;
    const outside = (event: Event) => {
      if (!ref.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    window.addEventListener('blur', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      window.removeEventListener('blur', close);
    };
  }, [close, editing]);

  const dismiss = () => {
    close();
    popup.trigger.focus({ preventScroll: true });
  };
  return (
    <div
      ref={ref}
      className={editing ? "action-menu picker-step" : children ? "dropdown action-menu tag-picker" : "dropdown action-menu"}
      role={editing ? undefined : "menu"}
      aria-label={level?.label ?? popup.label}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (editing || event.nativeEvent.isComposing || event.keyCode === 229) return;
        if (event.target instanceof HTMLInputElement) {
          if (event.key === 'Enter' || event.key === 'ArrowDown') {
            event.preventDefault();
            const first = ref.current?.querySelector<HTMLButtonElement>('button[data-hint-tag]:not(:disabled)');
            if (event.key === 'Enter') first?.click();
            else (first ?? ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
            return;
          }
          if (event.key !== 'Escape' && event.key !== 'Tab') return;
        }
        if (event.key === 'ArrowLeft' && level) {
          event.preventDefault();
          back();
          return;
        }
        if (event.key === 'ArrowRight' && (event.target as Element).hasAttribute('aria-haspopup')) {
          event.preventDefault();
          (event.target as HTMLButtonElement).click();
          return;
        }
        if (event.key === 'Escape' || event.key === 'Tab') {
          event.stopPropagation();
          if (event.key === 'Escape') event.preventDefault();
          dismiss();
          return;
        }
        const buttons = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
        );
        if (!buttons.length) return;
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if ((children || searchable) && event.key === 'ArrowUp' && index === (level ? 1 : 0)) {
          event.preventDefault();
          ref.current?.querySelector('input')?.focus();
          return;
        }
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: buttons.length - 1 }[event.key];
        if (typeof next !== 'number') return;
        event.preventDefault();
        buttons[(next + buttons.length) % buttons.length].focus();
      }}
    >
      {page}
      {children ? <div className="picker-list" hidden={editing}>{children}</div> : <>{level ? (
        <button role="menuitem" onClick={back}>
          <ArrowLeft size={15} />
          {t('Back', 'Quay lại')} · {level.label}
        </button>
      ) : (
        <div className="menu-heading">{popup.label}</div>
      )}
      {searchable && (
        <input className="tag-search" type="search" aria-label={t('Find a tag', 'Tìm thẻ trong menu')}
          placeholder={t('Find tags or groups', 'Tìm thẻ hoặc nhóm')} value={query}
          onChange={e => { setQuery(e.target.value); if (ref.current) ref.current.scrollTop = 0; }} />
      )}
      {searchable && term && !matches.some(item => item.tagId) && (
        <div role="status" className="menu-heading">{t('No matching tags', 'Không tìm thấy thẻ')}</div>
      )}
      {matches.map((item, i) => (
        <div key={i}>
          {term && item.tagGroup ? (
            item.tagGroup !== matches[i - 1]?.tagGroup && <div className="tag-group-heading">{item.tagGroup}</div>
          ) : item.section && <div className="tag-group-heading" data-hint-text={item.section}>{item.section}</div>}
          {(item.group || item.danger) && i > 0 && <hr />}
          <button
            disabled={item.disabled}
            role="menuitem"
            aria-label={item.label}
            data-hint-tag={item.tagId}
            aria-current={item.color && item.checked ? 'true' : undefined}
            aria-haspopup={item.children ? 'menu' : undefined}
            className={item.danger ? 'danger' : undefined}
            onClick={() => {
              if (item.picker) { pick?.(item.picker); setPath([]); }
              else if (item.children) {
                setQuery('');
                setPath([...path, item]);
              } else {
                dismiss();
                item.run?.();
              }
            }}
          >
            {item.icon ? (
              <item.icon size={15} aria-hidden="true" style={{ color: item.color }} />
            ) : (
              item.color && <i className="color-sample" style={{ background: item.color }} />
            )}
            <span>{item.label}</span>
            {item.checked && !item.color && <Check size={15} />}
            {item.shortcut && <kbd>{item.shortcut}</kbd>}
            {item.children && <ChevronRight size={15} />}
          </button>
        </div>
      ))}</>
      }
    </div>
  );
}
