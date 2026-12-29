import { t } from '../lib/i18n';
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface ColumnResizerProps {
  label: string;
  /** ID of the panel whose width this separator controls. */
  controls: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  onReset: () => void;
  className?: string;
  right?: boolean;
}

interface DragSession {
  pointerId: number;
  startX: number;
  startWidth: number;
  scale: number;
  target: HTMLDivElement;
  previousCursor: string;
  previousSelection: string;
}

/** An overlay separator: it consumes no additional column width. */
export function ColumnResizer({ label, controls, value, min, max, onChange, onReset, right = false, className = '' }: ColumnResizerProps) {
  // A pane docked on the right grows when its left edge moves left.
  const direction = right ? -1 : 1;
  const [dragging, setDragging] = useState(false);
  const session = useRef<DragSession | null>(null);
  const latest = useRef({ value, min, max, onChange, onReset });
  latest.current = { value, min, max, onChange, onReset };

  const changeWidth = useCallback((next: number) => {
    const current = latest.current;
    current.onChange(Math.round(Math.max(current.min, Math.min(current.max, next))));
  }, []);

  const finish = useCallback(() => {
    const active = session.current;
    if (!active) return;
    session.current = null;
    document.documentElement.classList.remove('is-column-resizing');
    if (document.body.style.cursor === 'col-resize') document.body.style.cursor = active.previousCursor;
    if (document.body.style.userSelect === 'none') document.body.style.userSelect = active.previousSelection;
    if (active.target.hasPointerCapture(active.pointerId)) active.target.releasePointerCapture(active.pointerId);
    setDragging(false);
  }, []);

  useEffect(() => {
    const hidden = () => { if (document.hidden) finish(); };
    window.addEventListener('blur', finish);
    window.addEventListener('resize', finish);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('blur', finish);
      window.removeEventListener('resize', finish);
      document.removeEventListener('visibilitychange', hidden);
      finish();
    };
  }, [finish, right]);

  const begin = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary || latest.current.max <= latest.current.min) return;
    event.preventDefault();
    event.stopPropagation();
    finish();
    const target = event.currentTarget;
    const panel = target.parentElement;
    // Native page zoom uses logical CSS coordinates. CSS zoom in the browser
    // preview scales client rectangles, so convert pointer movement back to
    // the panel's layout pixels. Do not scale or touch the editable document.
    const scale = panel && panel.offsetWidth > 0 ? panel.getBoundingClientRect().width / panel.offsetWidth : 1;
    target.setPointerCapture(event.pointerId);
    session.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: latest.current.value,
      scale: Number.isFinite(scale) && scale > 0 ? scale : 1,
      target,
      previousCursor: document.body.style.cursor,
      previousSelection: document.body.style.userSelect,
    };
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
    document.documentElement.classList.add('is-column-resizing');
    setDragging(true);
  };

  const move = (event: PointerEvent<HTMLDivElement>) => {
    const active = session.current;
    if (!active || event.pointerId !== active.pointerId) return;
    event.preventDefault();
    changeWidth(active.startWidth + direction * (event.clientX - active.startX) / active.scale);
  };

  const keydown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229 || event.altKey || event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? 20 : 10;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      event.stopPropagation();
      changeWidth(latest.current.value + direction * (event.key === 'ArrowLeft' ? -step : step));
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault();
      event.stopPropagation();
      changeWidth(event.key === 'Home' ? latest.current.min : latest.current.max);
    } else if (event.key === 'Escape' && session.current) {
      event.preventDefault();
      event.stopPropagation();
      finish();
    }
  };

  return <div
    className={`column-resizer ${dragging ? 'is-dragging' : ''} ${className}`}
    role="separator" aria-orientation="vertical" aria-label={label}
    aria-controls={controls} aria-valuemin={min} aria-valuemax={max} aria-valuenow={Math.round(value)}
    aria-valuetext={`${Math.round(value)} pixel`} aria-disabled={max <= min}
    title={`${label} · ${t('Drag to resize, double-click to reset', 'Kéo để thay đổi, nhấp đúp để đặt lại')}`}
    tabIndex={0} data-window-no-drag
    onPointerDown={begin} onPointerMove={move}
    onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
    onDoubleClick={event => { event.preventDefault(); event.stopPropagation(); finish(); latest.current.onReset(); }}
    onKeyDown={keydown}
  />;
}
