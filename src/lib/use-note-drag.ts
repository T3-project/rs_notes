import { useEffect, useRef } from 'react';
import type { NoteSummary } from '../types';
import type { SaveQueue } from './save-queue';
import { t } from './i18n';

export function useNoteDrag(
  queue: SaveQueue,
  ids: Set<string>,
  visible: boolean,
  browse: (on: boolean) => void,
  move: (ids: Set<string>, folder: string) => void,
  archive: (ids: Set<string>) => void
) {
  const cancel = useRef<() => void>(() => {});
  useEffect(() => () => cancel.current(), []);
  return (e: React.PointerEvent<HTMLButtonElement>, note: NoteSummary) => {
    if (!e.isPrimary || e.button || note.archivedAt) return;
    cancel.current();
    const button = e.currentTarget,
      pointer = e.pointerId;
    const keys = ids.has(note.id) ? ids : new Set([note.id]);
    let x = e.clientX,
      y = e.clientY,
      frame = 0,
      opened = false;
    let ghost: HTMLElement | undefined,
      over: HTMLElement | null = null;
    const paint = () => {
      const el = document.elementFromPoint(x, y);
      if (!visible && !opened && el?.closest('[data-browse]')) {
        opened = true;
        browse(true);
      }
      const box = el?.closest<HTMLElement>('.folder-items,.browse-dropdown');
      if (box) {
        const rect = box.getBoundingClientRect();
        box.scrollTop += y < rect.top + 30 ? -8 : y > rect.bottom - 30 ? 8 : 0;
      }
      over?.classList.remove('drop-active');
      over = el?.closest<HTMLElement>('[data-folder-target], [data-archive-target]') ?? null;
      if (keys.size === 1 && over?.dataset.folderTarget === note.folderId) over = null;
      over?.classList.add('drop-active');
      ghost!.classList.toggle('invalid', !over);
      ghost!.style.transform = 'translate(' + (x + 14) + 'px,' + (y + 14) + 'px)';
    };
    const loop = () => {
      paint();
      frame = requestAnimationFrame(loop);
    };
    const motion = (event: PointerEvent) => {
      if (event.pointerId !== pointer) return;
      x = event.clientX;
      y = event.clientY;
      if (ghost || Math.hypot(x - e.clientX, y - e.clientY) < 6) return;
      queue.dragging = true;
      ghost = document.createElement('div');
      ghost.className = 'drag-note';
      ghost.textContent =
        keys.size === 1 ? note.title || t('New note', 'Ghi chú mới') : keys.size + t(' notes', ' ghi chú');
      document.body.append(ghost);
      loop();
    };
    const suppress = (click: MouseEvent) => {
      click.preventDefault();
      click.stopImmediatePropagation();
    };
    const stop = () => {
      cancel.current = () => {};
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', key, true);
      window.removeEventListener('blur', stop);
      button.removeEventListener('pointermove', motion);
      button.removeEventListener('pointerup', drop);
      button.removeEventListener('pointercancel', stop);
      button.removeEventListener('lostpointercapture', stop);
      if (button.hasPointerCapture(pointer)) button.releasePointerCapture(pointer);
      if (ghost) {
        over?.classList.remove('drop-active');
        ghost.remove();
        window.addEventListener('click', suppress, true);
        setTimeout(() => window.removeEventListener('click', suppress, true), 0);
        queue.dragging = false;
        queue.schedule();
      }
      if (opened) browse(false);
    };
    function key(ev: KeyboardEvent) {
      if (ev.key === 'Escape') {
        ev.stopImmediatePropagation();
        stop();
      }
    }
    function drop(ev: PointerEvent) {
      if (ev.pointerId !== pointer) return;
      if (ghost) {
        x = ev.clientX;
        y = ev.clientY;
        paint();
      }
      const target = over?.dataset;
      stop();
      if (target?.archiveTarget !== undefined) archive(keys);
      else if (target?.folderTarget) move(keys, target.folderTarget);
    }
    cancel.current = stop;
    button.setPointerCapture(pointer);
    button.addEventListener('pointermove', motion);
    button.addEventListener('pointerup', drop);
    button.addEventListener('pointercancel', stop);
    button.addEventListener('lostpointercapture', stop);
    window.addEventListener('keydown', key, true);
    window.addEventListener('blur', stop);
  };
}
