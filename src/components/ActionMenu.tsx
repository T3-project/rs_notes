import { useEffect, useLayoutEffect, useRef } from 'react';

export interface Action {
  label: string;
  run: () => void;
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
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true });
    return () => observer.disconnect();
  }, [popup]);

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
  return <div ref={ref} className="dropdown action-menu" role="menu" aria-label={popup.label}
    onContextMenu={event => event.preventDefault()}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape' || event.key === 'Tab') {
        event.stopPropagation();
        if (event.key === 'Escape') event.preventDefault();
        dismiss();
        return;
      }
      const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
      const next = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: buttons.length - 1 }[event.key];
      if (typeof next !== 'number') return;
      event.preventDefault();
      buttons[(next + buttons.length) % buttons.length].focus();
    }}>
    <div className="menu-heading">{popup.label}</div>
    {popup.items.map(item => <button key={item.label} disabled={item.disabled} role="menuitem" className={item.danger ? 'danger' : undefined}
      onClick={() => { dismiss(); item.run(); }}>{item.label}</button>)}
  </div>;
}
