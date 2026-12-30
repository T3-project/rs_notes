import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Tag } from 'lucide-react';
import type { LibraryInfo } from '../types';
import { t } from '../lib/i18n';
import { tagSwatch } from '../lib/palette';
import { FolderIcon, type FolderIconId } from './FolderIcon';

const selector = '[data-hint-folder], [data-hint-tag], [data-hint-text]';

// A single tooltip outside the scrollable columns also works for virtual rows
// and menus. Never take pointer capture or focus from the item underneath.
export function LibraryTooltip({ library, icons, archived }: {
  library: LibraryInfo;
  icons: Partial<Record<string, FolderIconId>>;
  archived: boolean;
}) {
  const [target, setTarget] = useState<HTMLElement | null>(null);
  const tip = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current: HTMLElement | null = null;
    let timer: number | undefined;
    const hide = () => {
      if (!current) return;
      window.clearTimeout(timer);
      current = null;
      setTarget(null);
    };
    const enter = (event: PointerEvent | FocusEvent) => {
      if (!(event.target instanceof Element)) return;
      const pointer = event instanceof PointerEvent;
      if (pointer) {
        if (event.buttons || event.pointerType === 'touch') return;
      } else if (!event.target.matches(':focus-visible')) return;
      const next = event.target.closest<HTMLElement>(selector);
      if (!next || current === next) return;
      hide();
      current = next;
      timer = window.setTimeout(() => {
        const active = pointer ? next.matches(':hover') : next.contains(document.activeElement);
        if (active && next.isConnected && !next.closest('[inert]')) setTarget(next);
        else hide();
      }, 400);
    };
    const leave = (event: PointerEvent | FocusEvent) => {
      if (!(event.target instanceof Node) || !current?.contains(event.target)) return;
      if (event.relatedTarget instanceof Node && current.contains(event.relatedTarget)) return;
      hide();
    };
    const listeners = new AbortController();
    const options = { capture: true, signal: listeners.signal };
    document.addEventListener('pointerover', enter, options);
    document.addEventListener('pointerout', leave, options);
    document.addEventListener('focusin', enter, options);
    document.addEventListener('focusout', leave, options);
    // A queued scroll can arrive after pointerover. Recheck pending hovers
    // when the timer fires, but dismiss a visible tooltip immediately.
    document.addEventListener('scroll', () => {
      if (tip.current) hide();
    }, options);
    for (const event of ['pointerdown', 'pointercancel', 'keydown', 'contextmenu']) {
      document.addEventListener(event, hide, options);
    }
    window.addEventListener('blur', hide, { signal: listeners.signal });
    window.addEventListener('resize', hide, options);
    window.addEventListener('pleiades:app-zoom', hide, options);
    return () => {
      listeners.abort();
      window.clearTimeout(timer);
    };
  }, []);

  const data = target?.dataset;
  const tag = data?.hintTag && library.tags.find((item) => item.id === data.hintTag);
  const folder = data?.hintFolder && library.folders.find((item) => item.id === data.hintFolder);
  const item = tag || folder;
  const label = item ? item.name : data?.hintText;

  useLayoutEffect(() => {
    const el = tip.current;
    if (!el || !target) return;
    const parent = el.offsetParent as HTMLElement;
    const bounds = parent.getBoundingClientRect();
    const scale = bounds.width / parent.offsetWidth || 1;
    const rect = target.getBoundingClientRect();
    const center = ((rect.left + rect.right) / 2 - bounds.left) / scale;
    const below = (rect.bottom - bounds.top) / scale + 6;
    const above = (rect.top - bounds.top) / scale - el.offsetHeight - 6;
    const maxTop = parent.clientHeight - el.offsetHeight - 8;
    const maxLeft = parent.clientWidth - el.offsetWidth - 8;
    el.style.left = Math.max(8, Math.min(center - el.offsetWidth / 2, maxLeft)) + 'px';
    el.style.top = Math.max(8, below <= maxTop ? below : above) + 'px';
    const previous = target.getAttribute('aria-describedby');
    target.setAttribute('aria-describedby', previous ? previous + ' ' + el.id : el.id);
    return () => {
      if (previous) target.setAttribute('aria-describedby', previous);
      else target.removeAttribute('aria-describedby');
    };
  }, [target, label, item, archived]);

  if (!label) return null;
  const count = item ? item.count ?? 0 : 0;
  return (
    <div ref={tip} id="library-tooltip" className="library-tooltip" role="tooltip">
      {tag && <Tag size={16} aria-hidden="true" style={{ color: tagSwatch(tag).tone }} />}
      {folder && <FolderIcon id={icons[folder.id]} size={16} />}
      <div>
        <bdi>{label}</bdi>
        {item && (
          <small>
            {tag ? t('Tag', 'Thẻ') : t('Folder', 'Thư mục')} · {count}{' '}
            {archived
              ? t(count === 1 ? 'archived note' : 'archived notes', 'ghi chú đã lưu trữ')
              : t(count === 1 ? 'note' : 'notes', 'ghi chú')}
          </small>
        )}
      </div>
    </div>
  );
}
