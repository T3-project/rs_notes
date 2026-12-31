import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { ArrowLeft, X } from 'lucide-react';
import { t } from '../lib/i18n';

interface Props {
  title: string;
  children: ReactNode;
  close: () => void;
  back?: () => void;
  anchor?: HTMLElement | null;
  floating?: boolean;
}

// Secondary forms share the workspace. Only destructive confirmations trap focus.
export function InlinePanel({ title, children, close, back, anchor, floating }: Props) {
  const panel = useRef<HTMLDivElement>(null);
  const dismiss = useRef(close);
  dismiss.current = close;
  useLayoutEffect(() => {
    const node = panel.current!;
    const previous = anchor ?? document.activeElement as HTMLElement;
    const parent = node.offsetParent as HTMLElement;
    const position = () => {
      if (!floating || !parent) return;
      const bounds = parent.getBoundingClientRect();
      const rect = previous?.isConnected ? previous.getBoundingClientRect() : null;
      const scale = bounds.width / parent.offsetWidth || 1;
      const x = rect ? (rect.left - bounds.left) / scale : (parent.clientWidth - node.offsetWidth) / 2;
      const y = rect ? (rect.bottom - bounds.top) / scale + 4 : 44;
      node.style.left = Math.max(6, Math.min(x, parent.clientWidth - node.offsetWidth - 6)) + 'px';
      node.style.top = Math.max(6, Math.min(y, parent.clientHeight - node.offsetHeight - 6)) + 'px';
    };
    const observer = new ResizeObserver(position);
    observer.observe(node);
    if (parent) observer.observe(parent);
    position();
    const outside = (event: Event) => {
      if (!node.contains(event.target as Node) && !anchor?.contains(event.target as Node)) dismiss.current();
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;
      e.preventDefault();
      e.stopPropagation();
      dismiss.current();
      if (previous?.isConnected) previous.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', escape, true);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    return () => {
      observer.disconnect();
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
    };
  }, [floating, anchor]);
  useLayoutEffect(() => {
    const node = panel.current!;
    const first = Array.from(node.querySelectorAll<HTMLElement>(
      'input:enabled:not([type=radio]), input:checked, textarea, select'
    )).find(field => field.getClientRects().length);
    (first ?? node.querySelector('button'))?.focus({ preventScroll: true });
    node.scrollTop = 0;
    if (!floating && !node.closest('.picker-step')) node.scrollIntoView({ block: 'nearest' });
  }, [title, floating]);
  return <div ref={panel} role="dialog" aria-label={title} className={'inline-panel' + (floating ? ' floating' : '')}>
    <header>
      {back && <button type="button" aria-label={t('Back','Quay lại')} onClick={back}><ArrowLeft size={16}/></button>}
      <strong>{title}</strong>
      <button type="button" aria-label={t('Close dialog','Đóng hộp thoại')} onClick={close}><X size={16}/></button>
    </header>
    {children}
  </div>;
}
