import { useEffect, useRef } from 'react';
import type { NoteSummary, Tag } from '../types';
import type { SaveQueue } from './save-queue';
import { t } from './i18n';

export function useNoteDrag(
  queue: SaveQueue,
  ids: Set<string>,
  move: (ids: Set<string>, folder: string) => void,
  template: (ids: Set<string>) => void,
  archive: (ids: Set<string>) => void
) {
  const start = usePanelDrag(queue);
  return (e: React.PointerEvent<HTMLElement>, note: NoteSummary) => {
    if (note.archivedAt) return;
    const keys = ids.has(note.id) ? ids : new Set([note.id]);
    start(e, {
      label: keys.size === 1 ? note.title || t('New note', 'Ghi chú mới') : keys.size + t(' notes', ' ghi chú'),
      scroll: '.folder-items,.browse-dropdown',
      target: '[data-folder-target], [data-archive-target], [data-template-target]',
      accepts: el => keys.size !== 1 || el.folderTarget !== note.folderId,
      drop(target) {
        if (target.templateTarget !== undefined) template(keys);
        else if (target.archiveTarget !== undefined) archive(keys);
        else if (target.folderTarget) move(keys, target.folderTarget);
      },
    });
  };
}

export function useTagDrag(queue: SaveQueue, assign: (id: string, tag: string) => void) {
  const start = usePanelDrag(queue);
  return (e: React.PointerEvent<HTMLElement>, tag: Tag) => start(e, {
    label: tag.name,
    scroll: '.notes-scroll',
    target: '[data-tag-target]',
    drop: target => { if (target.tagTarget) assign(target.tagTarget, tag.id); },
  });
}

type DragOptions = {
  label: string;
  scroll: string;
  target: string;
  accepts?: (target: DOMStringMap) => boolean;
  drop: (target: DOMStringMap) => void;
};

function usePanelDrag(queue: SaveQueue) {
  const cancel = useRef<() => void>(() => {});
  useEffect(() => () => cancel.current(), []);
  return (e: React.PointerEvent<HTMLElement>, options: DragOptions) => {
    if (!e.isPrimary || e.button) return;
    cancel.current();
    const button = e.currentTarget, pointer = e.pointerId;
    let x = e.clientX,
      y = e.clientY,
      frame = 0;
    let ghost: HTMLElement | undefined,
      over: HTMLElement | null = null;
    const paint = () => {
      const el = document.elementFromPoint(x, y);
      const box = el?.closest<HTMLElement>(options.scroll);
      if (box) {
        const rect = box.getBoundingClientRect();
        box.scrollTop += y < rect.top + 30 ? -8 : y > rect.bottom - 30 ? 8 : 0;
      }
      let next = el?.closest<HTMLElement>(options.target) ?? null;
      if (next && options.accepts && !options.accepts(next.dataset)) next = null;
      if (over !== next) {
        over?.classList.remove('drop-active');
        over = next;
        over?.classList.add('drop-active');
      }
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
      ghost.textContent = options.label;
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
      if (target) options.drop(target);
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
