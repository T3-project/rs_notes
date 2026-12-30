import { ChevronRight, ArrowLeft, Check, type LucideIcon } from 'lucide-react';
import { t } from '../lib/i18n';
import { useState, useEffect, useLayoutEffect, useRef } from 'react';

export interface Action {
  label: string;
  run?: () => void;
  icon?: LucideIcon;
  shortcut?: string;
  group?: boolean;
  children?: Action[];
  color?: string;
  tagId?: string;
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
  items: Action[];
}

export function ActionMenu({ popup, close }: { popup: Popup; close: () => void }) {
  const [path, setPath] = useState<Action[]>([]);
  const level = path.at(-1);
  const back = () => setPath(path.slice(0, -1));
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
    const choices = menu.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    choices[level && choices.length > 1 ? 1 : 0]?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [popup, level]);

  useEffect(() => {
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
  }, [close]);

  const dismiss = () => {
    close();
    popup.trigger.focus({ preventScroll: true });
  };
  return (
    <div
      ref={ref}
      className="dropdown action-menu"
      role="menu"
      aria-label={level?.label ?? popup.label}
      onContextMenu={(event) => event.preventDefault()}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) return;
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
        const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: buttons.length - 1 }[event.key];
        if (typeof next !== 'number') return;
        event.preventDefault();
        buttons[(next + buttons.length) % buttons.length].focus();
      }}
    >
      {level ? (
        <button role="menuitem" onClick={back}>
          <ArrowLeft size={15} />
          {t('Back', 'Quay lại')} · {level.label}
        </button>
      ) : (
        <div className="menu-heading">{popup.label}</div>
      )}
      {(level?.children ?? popup.items).map((item, i) => (
        <div key={i}>
          {item.section && <div className="tag-group-heading" data-hint-text={item.section}>{item.section}</div>}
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
              if (item.children) setPath([...path, item]);
              else {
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
      ))}
    </div>
  );
}
