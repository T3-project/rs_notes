import { useRef, useState, useEffect } from 'react';
import { Button } from '@pleiades/ui';
import { t } from '../lib/i18n';
import { native, getNote, queryIds, request, exchange } from '../lib/storage';
import type { LibraryInfo, NoteQuery } from '../types';
type Format = 'md' | 'txt' | 'pdf' | 'notes';
export interface PrintOptions {
  paper: 'auto' | 'white' | 'light' | 'dark';
  merge: boolean;
  numbers: boolean;
  letter: boolean;
  landscape: boolean;
  created: boolean;
  updated: boolean;
  folder: boolean;
  tags: boolean;
  zip: boolean;
}
const defaults: PrintOptions = {
  paper: 'white',
  merge: false,
  numbers: false,
  letter: false,
  landscape: false,
  created: false,
  updated: false,
  folder: false,
  tags: false,
  zip: false,
};
interface Props {
  ids: Set<string>;
  query: NoteQuery;
  info: LibraryInfo;
  theme: string;
  settings?: PrintOptions;
  remember: (o: PrintOptions) => void;
  flush: () => Promise<void>;
  close: (message?: string) => void;
}
export default function ExportPanel({ ids, query, info, theme, settings, remember, flush, close }: Props) {
  const [format, formatAs] = useState<Format>('pdf');
  const [options, change] = useState<PrintOptions>({ ...defaults, ...settings });
  const [progress, setProgress] = useState(0),
    [error, setError] = useState('');
  const [preview, setPreview] = useState(false);
  const cancelled = useRef(false);
  const release = useRef<() => void>(() => {});
  const busy = progress !== 0;
  const merge = format === 'pdf' && options.merge && ids.size > 1;
  const zip = options.zip && !merge && format !== 'notes' && native;
  useEffect(
    () => () => {
      cancelled.current = true;
      release.current();
    },
    []
  );
  const option = (key: Exclude<keyof PrintOptions, 'paper'>, label: string) => (
    <label>
      <input
        type="checkbox"
        checked={options[key]}
        onChange={() => change({ ...options, [key]: !options[key] })}
      />
      {label}
    </label>
  );
  async function run(inspect = false) {
    setError('');
    setProgress(1);
    cancelled.current = false;
    let session = false;
    const check = () => {
      if (cancelled.current) throw Error(t('Cancelled', 'Đã hủy'));
    };
    try {
      await flush();
      check();
      if (format === 'notes') {
        const path = await exchange({ op: 'transfer', ids: [...ids] });
        if (path) close(path);
        return;
      }
      remember(options);
      const { filenames, textFile } = await import('../lib/transfer');
      let order = [...ids];
      if (ids.size > 1) {
        const list = await queryIds(query);
        const visible = list.filter((id) => ids.has(id));
        if (visible.length === ids.size) order = visible;
      }
      const data: { id: string; title: string }[] = [];
      if (order.length === 1) data.push((await getNote(order[0])).note);
      else {
        for (let i = 0; i < order.length; i += 100) {
          check();
          const keys = order.slice(i, i + 100);
          const titles = await request<Record<string, string>>({ op: 'titles', ids: keys });
          for (const id of keys) data.push({ id, title: titles[id] });
        }
      }
      const names = filenames(data, format),
        name = merge ? 'Notes.pdf' : names.get(order[0])!;
      const grouped = !merge && order.length > 1;
      check();
      if (native && !inspect) {
        session = !!(await exchange({ op: 'begin', name, ext: format, grouped, zip }));
        if (!session) return;
      }
      let offset = 0;
      for (const [i, id] of order.entries()) {
        check();
        setProgress(i + 1);
        const { note } = await getNote(id);
        const filename = names.get(id)!;
        if (format === 'pdf') {
          const { renderNote } = await import('../lib/print');
          const output = await renderNote(note, info, options, theme === 'dark', merge ? offset : 0);
          try {
            check();
            if (inspect) {
              const wrap = document.createElement('div');
              wrap.className = 'print-preview';
              const hide = document.createElement('button');
              hide.textContent = t('Close preview', 'Đóng xem trước');
              hide.onclick = () => release.current();
              const key = (e: KeyboardEvent) => {
                if (e.key === 'Escape') {
                  e.stopImmediatePropagation();
                  release.current();
                }
              };
              window.addEventListener('keydown', key, true);
              wrap.append(hide, output.root);
              document.body.append(wrap);
              release.current = () => {
                window.removeEventListener('keydown', key, true);
                output.cleanup();
                wrap.remove();
                setPreview(false);
              };
              setPreview(true);
              hide.focus();
              return;
            }
            if (native)
              await exchange({
                op: 'part',
                ...options,
                name: filename,
                id,
                merge,
                pages: output.pages,
                links: output.links,
              });
            else window.print();
            offset += output.pages;
          } finally {
            if (!inspect || cancelled.current) output.cleanup();
          }
        } else {
          const { rasterizeDiagrams }=await import('../lib/transfer');
          const payload = textFile(format==='md' ? await rasterizeDiagrams(note):note, format === 'md', names);
          if (native) await exchange({ op: 'part', name: filename, ...payload });
          else {
            const link = document.createElement('a');
            link.href = URL.createObjectURL(new Blob([payload.text], { type: 'text/plain;charset=utf-8' }));
            link.download = filename;
            link.click();
            setTimeout(() => URL.revokeObjectURL(link.href), 1000);
          }
        }
      }
      check();
      const path = session ? await exchange({ op: 'finish', name, numbers: options.numbers }) : undefined;
      session = false;
      close(path || undefined);
    } catch (err) {
      setError(String(err));
    } finally {
      if (session) await exchange({ op: 'cancel' }).catch(console.error);
      setProgress(0);
    }
  }
  return (
    <>
      <p>
        {ids.size} {t('notes', 'ghi chú')}
      </p>
      <fieldset disabled={busy || preview} className="print-options">
        <select
          aria-label={t('Format', 'Định dạng')}
          value={format}
          onChange={(e) => formatAs(e.target.value as Format)}
          className="full"
        >
          <option value="pdf">PDF</option>
          <option value="md">Markdown</option>
          <option value="txt">TXT</option>
          {native && <option value="notes">Notes (.notes)</option>}
        </select>
        {format === 'pdf' && (
          <>
            {ids.size > 1 && native && (
              <label className="full">
                <input type="checkbox" checked={merge} onChange={() => change({ ...options, merge: !merge })} />
                {t('Merge into one PDF', 'Gộp thành một PDF')}
              </label>
            )}
            <select
              className="full"
              aria-label={t('Page theme', 'Giao diện trang')}
              value={options.paper}
              onChange={(e) => change({ ...options, paper: e.target.value as PrintOptions['paper'] })}
            >
              <option value="white">{t('White paper', 'Giấy trắng')}</option>
              <option value="auto">{t('Match Notes', 'Theo giao diện Notes')}</option>
              <option value="light">{t('Light', 'Sáng')}</option>
              <option value="dark">{t('Dark', 'Tối')}</option>
            </select>
            {option('created', t('Created', 'Ngày tạo'))}
            {option('updated', t('Modified', 'Ngày sửa'))}
            {option('folder', t('Folder', 'Thư mục'))}
            {option('tags', t('Tags', 'Thẻ'))}
            <select
              aria-label={t('Page size', 'Khổ giấy')}
              value={options.letter ? 'Letter' : 'A4'}
              onChange={(e) => change({ ...options, letter: e.target.value === 'Letter' })}
            >
              <option>A4</option>
              <option>Letter</option>
            </select>
            {option('landscape', t('Landscape', 'Ngang'))}
            {option('numbers', t('Page numbers', 'Số trang'))}
          </>
        )}
        {native && !merge && format !== 'notes' && option('zip', t('ZIP archive', 'Đóng gói ZIP'))}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      {busy && (
        <p role="status">
          {progress} / {ids.size}
        </p>
      )}
      <div className="dialog-actions">
        {format === 'pdf' && (
          <Button disabled={busy} onClick={() => void run(true)}>
            {t('Preview', 'Xem trước')}
            {ids.size > 1 ? t(' first note', ' bài đầu') : ''}
          </Button>
        )}
        <Button onClick={() => (busy ? (cancelled.current = true) : close())}>{t('Cancel', 'Hủy')}</Button>
        <Button disabled={busy} variant="primary" onClick={() => void run()}>
          {t('Export', 'Xuất')}
        </Button>
      </div>
    </>
  );
}
