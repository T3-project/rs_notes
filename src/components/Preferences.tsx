import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { getSystemFonts } from '@pleiades/desktop';
import { isFontFamily } from '@pleiades/theme';
import { ExternalLink, PanelTopOpen } from 'lucide-react';
import { detached } from '../lib/workspace';
import { normalizeSearch } from '../lib/model';
import { t } from '../lib/i18n';

export type Fonts = {
  ui: { fontFamily: string; fontSize: number };
  editor: { fontFamily: string; fontSize: number };
};
export function readFonts(input?: Partial<Fonts>): Fonts {
  const get = (kind: keyof Fonts, min: number, max: number, fallback: number) => {
    const f = input?.[kind];
    return {
      fontFamily:
        f && typeof f.fontFamily === 'string' && isFontFamily(f.fontFamily) ? f.fontFamily : 'system-ui',
      fontSize:
        f && Number.isInteger(f.fontSize) && f.fontSize >= min && f.fontSize <= max ? f.fontSize : fallback,
    };
  };
  return { ui: get('ui', 11, 22, 14), editor: get('editor', 10, 48, 16) };
}
export function FontSettings({ value, set }: { value: Fonts; set: (v: Fonts) => void }) {
  const [fonts, setFonts] = useState<string[]>([]);
  useEffect(() => {
    let mounted = true;
    void getSystemFonts()
      .then((list) => {
        if (mounted) setFonts(list.map((f) => f.family).filter(isFontFamily));
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);
  return (
    <div className="fonts-settings">
      {(['ui', 'editor'] as const).map((kind, i) => {
        const f = value[kind],
          name = i ? t('Notes font', 'Phông ghi chú') : t('Interface font', 'Phông giao diện');
        return (
          <div key={kind}>
            <label>
              {name}
              <select
                value={f.fontFamily}
                onChange={(e) => set({ ...value, [kind]: { ...f, fontFamily: e.target.value } })}
              >
                {Array.from(
                  new Set(['system-ui', 'serif', 'sans-serif', 'monospace', ...fonts, f.fontFamily])
                ).map((family) => (
                  <option key={family} value={family}>
                    {family === 'system-ui' ? t('Default', 'Mặc định') : family}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('Size', 'Cỡ chữ')}{' '}
              <input
                type="range"
                min={i ? 10 : 11}
                max={i ? 48 : 22}
                value={f.fontSize}
                onChange={(e) => set({ ...value, [kind]: { ...f, fontSize: +e.target.value } })}
              />
              {f.fontSize} px
            </label>
            <p style={{ fontFamily: f.fontFamily, fontSize: f.fontSize }}>
              Tiếng Việt · Đường đến bầu trời 0123
            </p>
          </div>
        );
      })}
      <button className="text-button" onClick={() => set(readFonts())}>
        {t('Reset fonts', 'Đặt lại phông')}
      </button>
    </div>
  );
}
export function PreferencesPane({
  sections,
  current,
  choose,
  toggle,
}: {
  sections: [string, string, ReactNode][];
  current: string;
  choose: (id: string) => void;
  toggle: () => void;
}) {
  const [search, setSearch] = useState('');
  const container = useRef<HTMLDivElement>(null);
  const names = sections.filter(([, label]) => normalizeSearch(label).includes(normalizeSearch(search)));
  const action = detached
    ? t('Dock settings', 'Gắn lại cài đặt')
    : t('Detach settings', 'Tách cửa sổ cài đặt');
  const jump = (key: string) => {
    choose(key);
    const node = container.current?.querySelector<HTMLElement>('[data-section="' + key + '"]');
    if (node && container.current) container.current.scrollTop = node.offsetTop;
  };
  useLayoutEffect(() => {
    jump(current);
  }, [current]);
  return (
    <div className="preferences">
      <button title={action} aria-label={action} className="detach-settings" onClick={toggle}>
        {detached ? <PanelTopOpen size={17} /> : <ExternalLink size={17} />}
      </button>
      <nav aria-label={t('Settings sections', 'Danh mục cài đặt')}>
        <input
          aria-label={t('Find settings', 'Tìm cài đặt')}
          placeholder={t('Find settings', 'Tìm cài đặt')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        {names.map(([key, label]) => (
          <button key={key} aria-current={current === key ? 'page' : undefined} onClick={() => jump(key)}>
            {label}
          </button>
        ))}
      </nav>
      <div className="settings-scroll" ref={container}>
        {names.map(([key, label, node]) => (
          <section key={key} data-section={key}>
            <h3>{label}</h3>
            {node}
          </section>
        ))}
      </div>
    </div>
  );
}
export function LibraryDivider({ ratio, change }: { ratio?: number; change: (ratio?: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const span = useRef(1);
  useLayoutEffect(() => {
    const el = ref.current!,
      parent = el.parentElement!;
    const folders = parent.querySelector<HTMLElement>('.folder-items')!,
      tags = parent.querySelector<HTMLElement>('.tag-list')!;
    const fit = () => {
      const fixed = Array.from(parent.children)
        .filter((c) => c !== folders && c !== tags)
        .reduce((v, n) => {
          const style = getComputedStyle(n);
          return (
            v + (n as HTMLElement).offsetHeight + parseFloat(style.marginTop) + parseFloat(style.marginBottom)
          );
        }, 0);
      const available = (span.current = Math.max(0, parent.clientHeight - fixed));
      const min = Math.min(70, available / 2);
      const need = (n: HTMLElement) =>
        Array.from(n.children).reduce((sum, c) => sum + (c as HTMLElement).offsetHeight + 2, 0);
      const target =
        ratio !== undefined
          ? available * ratio
          : Math.min(need(folders), Math.max(available / 2, available - need(tags)));
      folders.style.flex = '0 0 ' + Math.max(min, Math.min(available - min, target)) + 'px';
      tags.style.flex = '1 1 0';
    };
    const resize = new ResizeObserver(fit),
      observe = () => {
        resize.disconnect();
        resize.observe(parent);
        for (const n of parent.querySelectorAll(':scope > *, .folder-items > *'))
          if (n !== tags && n !== folders) resize.observe(n);
        fit();
      };
    const mutation = new MutationObserver(observe);
    mutation.observe(parent, { childList: true, subtree: true });
    observe();
    return () => {
      mutation.disconnect();
      resize.disconnect();
      folders.style.flex = '';
      tags.style.flex = '';
    };
  }, [ratio]);
  const set = (v: number) => change(Math.min(0.95, Math.max(0.05, v)));
  return (
    <div
      ref={ref}
      role="separator"
      tabIndex={0}
      aria-orientation="horizontal"
      aria-label={t('Folders and tags', 'Thư mục và thẻ')}
      className="library-divider"
      aria-valuenow={Math.round(100 * (ratio ?? 0.5))}
      onDoubleClick={() => change()}
      onPointerDown={(e) => {
        if (e.button === 0) {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          const f = e.currentTarget.parentElement!.querySelector<HTMLElement>('.folder-items')!;
          set(
            (e.clientY - f.getBoundingClientRect().top) /
              (span.current * (f.getBoundingClientRect().width / f.offsetWidth || 1))
          );
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Home') change();
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          set((ratio ?? 0.5) + (e.key === 'ArrowDown' ? 0.05 : -0.05));
        }
      }}
    />
  );
}
