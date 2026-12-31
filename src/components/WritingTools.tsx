import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { Editor } from '@tiptap/core';
import { isMath, openMath } from '../lib/math-nodes';
import { NodeSelection, AllSelection, TextSelection } from '@tiptap/pm/state';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Highlighter,
  Baseline,
  ImagePlus,
  Link,
  Table,
  Plus,
  FileText,
  Trash2,
  Copy,
  Download,
  ZoomIn,
  Pencil,
} from 'lucide-react';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { t } from '../lib/i18n';
import { normalizeSearch, creationTime } from '../lib/model';
import { palette, tone, colorName } from '../lib/palette';
import { saveImage, copyImage, exportImage, loadImage } from '../lib/images';
import { editorActions } from './editor-actions';
import { insertDiagram, pickFile } from '../lib/extra-nodes';
import { exchange, native } from '../lib/storage';
import { getNote, queryPage } from '../lib/storage';
import type { NoteSummary as Note } from '../types';
import type { Action } from './ActionMenu';

export interface WritingTools {
  notes: Note[];
  folders: Map<string, string>;
  backlinks: Note[];
  warn: (error: string) => void;
  open: (id: string) => void;
  openWindow: (id: string) => void;
  create: (title: string) => Note | undefined;
  menu: (event: MouseEvent<HTMLElement>, title: string, items: Action[]) => void;
}

type Point = { left: number; top: number };
type Suggestion = Point & {
  from: number;
  to: number;
  query: string;
  index: number;
  limit?: number;
  manual?: boolean;
};
type Entry = { kind: 'caption' | 'url'; value: string };
const titleOf = (n: Note) => n.title || t('New note', 'Ghi chú mới');

function anchor(editor: Editor, width: number, above = false): Point {
  const root = editor.view.dom.closest('.rich-editor') as HTMLElement;
  const bounds = root.getBoundingClientRect();
  const scale = bounds.width / root.offsetWidth || 1;
  const rect = editor.view.coordsAtPos(editor.state.selection.from);
  const x = (rect.left - bounds.left) / scale;
  const y = (rect.top - bounds.top) / scale;
  const bottom = (rect.bottom - bounds.top) / scale;
  const top = above
    ? y > 90
      ? y - 44
      : bottom + 6
    : bottom + 270 < root.clientHeight
      ? bottom + 6
      : Math.max(42, y - 268);
  return { left: Math.max(6, Math.min(root.clientWidth - width - 6, x - (above ? width / 2 : 0))), top };
}

const locationOf = (tools: WritingTools, note: Note) =>
  (tools.folders.get(note.folderId) || t('Root folder', 'Thư mục gốc')) + ' / ' + titleOf(note);

function candidates(tools: WritingTools, id: string, s: Suggestion) {
  const folder = tools.notes.find((n) => n.id === id)?.folderId;
  const words = normalizeSearch(s.query)
    .split(/[\s/]+/)
    .filter(Boolean);
  const matches = tools.notes
    .filter((n) => {
      if (n.archivedAt || n.id === id) return false;
      const path = normalizeSearch(locationOf(tools, n));
      return words.every((word) => path.includes(word));
    })
    .sort((a, b) => Number(b.folderId === folder) - Number(a.folderId === folder));
  const limit = s.limit ?? 20;
  return { options: matches.slice(0, limit), more: matches.length > limit };
}

export function useWritingTools(editor: Editor | null, tools: WritingTools, id: string) {
  const file = useRef<HTMLInputElement>(null);
  const [bubble, setBubble] = useState<Point | null>(null);
  const [suggest, setSuggest] = useState<Suggestion | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!entry && !preview) return;
    const guard = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setEntry(null);
        setPreview('');
        editor?.commands.focus();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') e.preventDefault();
      if (
        e.key === 'Escape' ||
        ((e.ctrlKey || e.metaKey) && ['s', 'e', 'n', 'p'].includes(e.key.toLowerCase()))
      )
        e.stopPropagation();
    };
    document.addEventListener('keydown', guard, true);
    return () => document.removeEventListener('keydown', guard, true);
  }, [entry, preview, editor]);
  const [extra, setExtra] = useState<Note[]>([]);
  useEffect(() => {
    let active = true;
    if (!suggest) {
      setExtra([]);
      return;
    }
    const term = suggest.query.split('/').pop()!.trim();
    const limit = suggest.limit ?? 20;
    void (async () => {
      const rows: Note[] = [];
      do {
        const page = await queryPage(
          { view: 'all', sort: 'created', filters: { tags: [], field: 'title' }, query: term },
          rows.length
        );
        rows.push(...page.items);
        if (!active || rows.length >= page.total || !page.items.length) break;
      } while (rows.length <= limit + 1);
      if (active) setExtra(rows);
    })().catch(console.error);
    return () => {
      active = false;
    };
  }, [suggest?.query, suggest?.limit]);
  if (suggest)
    tools = { ...tools, notes: [...new Map([...tools.notes, ...extra].map((n) => [n.id, n])).values()] };
  const latest = useRef({ tools, suggest });
  latest.current = { tools, suggest };
  const warn = (error: unknown) => latest.current.tools.warn(String(error));
  const inspect = async (key: string) => {
    const blob = await loadImage(key);
    if (editor && !editor.isDestroyed) setPreview(URL.createObjectURL(blob));
  };
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview]
  );
  const insertImage = async (blob: Blob, pos?: number) => {
    if (!editor?.isEditable || editor.isDestroyed) return;
    const { doc, selection } = editor.state;
    if (doc.resolve(pos ?? selection.from).parent.type.spec.code) {
      warn(t('Insert images outside code blocks.', 'Chèn ảnh bên ngoài khối mã.'));
      return;
    }
    try {
      const key = await saveImage(blob);
      if (editor.isDestroyed || !editor.isEditable) return;
      if (editor.state.doc !== doc)
        throw Error(t('Document changed. Insert again.', 'Nội dung đã thay đổi. Hãy chèn lại.'));
      const range = pos ?? { from: selection.from, to: selection.to };
      editor
        .chain()
        .focus()
        .insertContentAt(range, { type: 'noteImage', attrs: { key, width: 100, caption: '' } })
        .run();
    } catch (error) {
      warn(error);
    }
  };
  const choose = (s: Suggestion, index: number) => {
    if (!editor?.isEditable || editor.isDestroyed) return;
    const api = latest.current.tools;
    const { options, more } = candidates(api, id, s);
    if (more && index === options.length) {
      setSuggest({ ...s, index, limit: options.length + 20 });
      return;
    }
    const create = index === options.length + Number(more) && s.query.trim();
    const note = options[index] ?? (create ? api.create(s.query.trim()) : undefined);
    if (!note) return;
    setSuggest(null);
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from: s.from, to: s.to },
        { type: 'noteLink', attrs: { id: note.id, label: titleOf(note) } }
      )
      .run();
  };
  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const refresh = () => {
      if (editor.isDestroyed || editor.view.composing || !editor.isEditable || !editor.isFocused) return;
      const { selection } = editor.state;
      const { $from, from, to } = selection;
      const match =
        selection.empty && !$from.parent.type.spec.code
          ? /\[\[([^\[\]\n]{0,120})$/.exec(
              $from.parent.textBetween(
                Math.max(0, $from.parentOffset - 122),
                $from.parentOffset,
                '\n',
                '\ufffc'
              )
            )
          : null;
      setSuggest(
        match ? { ...anchor(editor, 320), query: match[1], from: from - match[0].length, to, index: 0 } : null
      );
      setBubble(
        !selection.empty &&
          (selection instanceof TextSelection || selection instanceof AllSelection) &&
          !$from.parent.type.spec.code
          ? anchor(editor, 272, true)
          : null
      );
    };
    const close = () => {
      setBubble(null);
      setSuggest(null);
    };
    const reposition = () => {
      if (editor.isDestroyed) return;
      setBubble((current) => (current ? anchor(editor, 272, true) : null));
      setSuggest((current) => (current ? { ...current, ...anchor(editor, 320) } : null));
    };
    const key = (e: KeyboardEvent) => {
      const s = latest.current.suggest;
      if (!s && e.key === 'Escape' && !e.isComposing) setBubble(null);
      if (e.isComposing || e.keyCode === 229 || editor.view.composing || !s) return;
      if (!['Escape', 'ArrowDown', 'ArrowUp', 'Enter'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') return close();
      const { options, more } = candidates(latest.current.tools, id, s);
      const count = options.length + Number(more) + Number(!!s.query.trim());
      if (!count) return;
      if (e.key === 'Enter') choose(s, Math.min(count - 1, s.index));
      else setSuggest({ ...s, index: (s.index + (e.key === 'ArrowDown' ? 1 : -1) + count) % count });
    };
    const paste = (e: ClipboardEvent) => {
      if (!editor.isEditable) return;
      const image = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'));
      const link = /^#note-([^\s]+)$/.exec(e.clipboardData?.getData('text/plain') ?? '');
      const note =
        link && latest.current.tools.notes.find((n) => !n.archivedAt && encodeURIComponent(n.id) === link[1]);
      if (link && !image && !note) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const pos = editor.state.selection.from;
        void getNote(decodeURIComponent(link[1]))
          .then(({ note }) => {
            if (!editor.isDestroyed && editor.isEditable)
              editor.commands.insertContentAt(pos, {
                type: 'noteLink',
                attrs: { id: note.id, label: titleOf(note) },
              });
          })
          .catch(warn);
        return;
      }
      if (!image && !note) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (image) void insertImage(image);
      else if (note)
        editor.commands.insertContent({ type: 'noteLink', attrs: { id: note.id, label: titleOf(note) } });
    };
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return;
      if (!editor.isEditable) {
        e.preventDefault();
        return;
      }
      e.preventDefault();
      e.stopImmediatePropagation();
      const pos = editor.view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos;
      void insertImage(e.dataTransfer.files[0], pos);
    };
    const drag = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const click = (e: globalThis.MouseEvent) => {
      const target = e.target as HTMLElement;
      const note = target.closest<HTMLElement>('[data-note-id]');
      const image = target.closest<HTMLElement>('[data-asset]');
      if (target.closest('[data-file-id],a[href^="http"]') && !note) {
        e.preventDefault();
        menu(e as unknown as MouseEvent<HTMLElement>);
        return;
      }
      if (note) {
        e.preventDefault();
        latest.current.tools.open(note.dataset.noteId!);
      }
      if (image) {
        e.preventDefault();
        void inspect(image.dataset.asset!).catch(warn);
      }
    };
    const finish = () => {
      requestAnimationFrame(refresh);
    };
    const scroller = dom.closest('.editor-page-scroll');
    editor.on('selectionUpdate', refresh).on('update', refresh).on('focus', finish);
    dom.addEventListener('compositionend', finish);
    dom.addEventListener('keydown', key, true);
    dom.addEventListener('paste', paste, true);
    dom.addEventListener('drop', drop, true);
    dom.addEventListener('dragover', drag);
    dom.addEventListener('click', click, true);
    scroller?.addEventListener('scroll', reposition);
    const outside = (e: Event) => {
      if (!(e.target as Element)?.closest('.writing-popover')) close();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      editor.off('selectionUpdate', refresh).off('update', refresh).off('focus', finish);
      dom.removeEventListener('compositionend', finish);
      dom.removeEventListener('keydown', key, true);
      dom.removeEventListener('paste', paste, true);
      dom.removeEventListener('drop', drop, true);
      dom.removeEventListener('dragover', drag);
      dom.removeEventListener('click', click, true);
      scroller?.removeEventListener('scroll', reposition);
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [editor, id]);

  const askLink = () => {
    if (!editor) return;
    const { from, to } = editor.state.selection;
    setBubble(null);
    setSuggest({ ...anchor(editor, 320), manual: true, from, to, query: '', index: 0 });
  };
  const colors = (type: 'ink' | 'highlight'): Action[] => [
    ...palette.map((_, color) => ({
      label: colorName(color),
      color: tone(color),
      checked: editor?.isActive(type, { color }),
      run: () => editor?.chain().focus().setMark(type, { color }).run(),
    })),
    {
      label: t('Default', 'Mặc định'),
      group: true,
      run: () => editor?.chain().focus().unsetMark(type).run(),
    },
  ];
  const menu = (event: MouseEvent<HTMLElement>) => {
    if (!editor) return;
    setBubble(null);
    setSuggest(null);
    const target = event.target as HTMLElement;
    const atomic = target.closest<HTMLElement>('[data-asset],[data-note-id],[data-file-id],[data-formula]');
    if (atomic) {
      const pos = editor.view.posAtDOM(
        atomic.parentNode!,
        Array.from(atomic.parentNode!.childNodes).indexOf(atomic)
      );
      editor.commands.setNodeSelection(pos);
    } else if (
      event.type === 'contextmenu' &&
      (editor.state.selection.empty ||
        target.closest('a') ||
        (target.closest('td,th') && !editor.isActive('table')))
    ) {
      const pos = editor.view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
      if (pos !== undefined) editor.commands.setTextSelection(pos);
    }
    const sel = editor.state.selection;
    const node = sel instanceof NodeSelection ? sel.node : null;
    const edit = editor.isEditable;
    const remove = {
      icon: Trash2,
      danger: true,
      label: t('Remove', 'Gỡ bỏ'),
      run: () => editor.chain().focus().deleteSelection().run(),
    };
    if (node && isMath(node.type.name)) {
      const items: Action[] = [];
      if (edit) items.push({ label: t('Edit formula', 'Sửa công thức'), run: () => openMath(editor) });
      items.push({
        label: t('Copy LaTeX', 'Sao chép LaTeX'),
        icon: Copy,
        run: () => navigator.clipboard.writeText(node.attrs.latex).catch(warn),
      });
      if (edit) items.push(remove);
      return tools.menu(event, t('Formula', 'Công thức'), items);
    }
    if (node?.type.name === 'fileLink') {
      const { id, label } = node.attrs;
      const command = (action: string) => exchange<string>({ op: 'localFile', action, id, label });
      const items: Action[] = [
        { label: t('Open file', 'Mở tệp'), disabled: !id || !native, run: () => command('open').catch(warn) },
        {
          label: t('Show in folder', 'Mở thư mục chứa'),
          disabled: !id || !native,
          run: () => command('folder').catch(warn),
        },
        {
          label: t('Copy path', 'Sao chép đường dẫn'),
          disabled: !id || !native,
          run: () =>
            command('path')
              .then((path) => navigator.clipboard.writeText(path))
              .catch(warn),
        },
      ];
      if (edit)
        items.push(
          {
            label: t('Locate file…', 'Chọn lại tệp…'),
            disabled: !native,
            run: () => pickFile(editor).catch(warn),
          },
          {
            label: t('Unlink', 'Gỡ liên kết'),
            run: () => editor.chain().focus().insertContent({ type: 'text', text: label }).run(),
          }
        );
      return tools.menu(event, label, items);
    }
    if (node?.type.name === 'noteImage') {
      const { key, caption } = node.attrs;
      const items: Action[] = [
        { label: t('View image', 'Xem ảnh'), icon: ZoomIn, run: () => inspect(key).catch(warn) },
        { label: t('Copy image', 'Sao chép ảnh'), icon: Copy, run: () => copyImage(key).catch(warn) },
        { label: t('Save image…', 'Lưu ảnh…'), icon: Download, run: () => exportImage(key).catch(warn) },
      ];
      if (edit)
        items.push(
          {
            label: t('Caption…', 'Chú thích…'),
            group: true,
            icon: Pencil,
            run: () => setEntry({ kind: 'caption', value: caption }),
          },
          {
            label: t('Resize', 'Đổi kích thước'),
            children: [25, 50, 75, 100].map((width) => ({
              label: width + '%',
              checked: width === node.attrs.width,
              run: () => editor.chain().focus().updateAttributes('noteImage', { width }).run(),
            })),
          },
          remove
        );
      return tools.menu(event, t('Image', 'Ảnh'), items);
    }
    if (node?.type.name === 'noteLink') {
      const items: Action[] = [
        { label: t('Open note', 'Mở ghi chú'), icon: FileText, run: () => tools.open(node.attrs.id) },
        { label: t('Open in new window', 'Mở trong cửa sổ mới'), run: () => tools.openWindow(node.attrs.id) },
        {
          label: t('Copy note link', 'Sao chép liên kết'),
          icon: Copy,
          run: () => navigator.clipboard.writeText('#note-' + encodeURIComponent(node.attrs.id)).catch(warn),
        },
      ];
      if (edit)
        items.push(
          { label: t('Change link', 'Sửa liên kết'), icon: Pencil, run: askLink },
          {
            label: t('Unlink', 'Gỡ liên kết'),
            run: () => editor.chain().focus().insertContent({ type: 'text', text: node.attrs.label }).run(),
          }
        );
      const targetNote = tools.notes.find((n) => n.id === node.attrs.id);
      return tools.menu(event, targetNote ? locationOf(tools, targetNote) : node.attrs.label, items);
    }
    const actions = editorActions(editor, tools.warn);
    const url = target.closest('a')?.getAttribute('href') ?? editor.getAttributes('link').href;
    if (url) {
      const linkActions: Action[] = [
        {
          label: t('Copy link', 'Sao chép liên kết'),
          icon: Copy,
          run: () => navigator.clipboard.writeText(url).catch(warn),
        },
      ];
      if (/^https?:\/\//i.test(url))
        linkActions.unshift({
          label: t('Open link', 'Mở liên kết'),
          icon: Link,
          run: () =>
            isTauri()
              ? invoke('open_web_link', { url }).catch(warn)
              : window.open(url, '_blank', 'noopener,noreferrer'),
        });
      if (edit)
        linkActions.push(
          {
            label: t('Edit link', 'Sửa liên kết'),
            icon: Pencil,
            run: () => setEntry({ kind: 'url', value: url }),
          },
          {
            label: t('Unlink', 'Gỡ liên kết'),
            run: () => editor.chain().focus().extendMarkRange('link').unsetLink().run(),
          }
        );
      actions.unshift(...linkActions);
    }
    if (edit) {
      if (editor.isActive('table'))
        actions.unshift({
          icon: Table,
          label: t('Table', 'Bảng'),
          children: [
            { label: t('Add row', 'Thêm hàng'), run: () => editor.chain().focus().addRowAfter().run() },
            { label: t('Add column', 'Thêm cột'), run: () => editor.chain().focus().addColumnAfter().run() },
            {
              label: t('Merge cells', 'Gộp ô'),
              disabled: !editor.can().mergeCells(),
              run: () => editor.chain().focus().mergeCells().run(),
            },
            {
              label: t('Split cell', 'Tách ô'),
              disabled: !editor.can().splitCell(),
              run: () => editor.chain().focus().splitCell().run(),
            },
            {
              label: t('Delete row', 'Xoá hàng'),
              danger: true,
              run: () => editor.chain().focus().deleteRow().run(),
            },
            {
              label: t('Delete column', 'Xoá cột'),
              danger: true,
              run: () => editor.chain().focus().deleteColumn().run(),
            },
            {
              label: t('Delete table', 'Xoá bảng'),
              danger: true,
              run: () => editor.chain().focus().deleteTable().run(),
            },
          ],
        });
      actions.push(
        { label: t('Text color', 'Màu chữ'), icon: Baseline, children: colors('ink') },
        { label: t('Highlight', 'Màu nền'), icon: Highlighter, children: colors('highlight') },
        {
          label: t('Insert', 'Chèn'),
          icon: Plus,
          group: true,
          children: [
            {
              label: t('Local file…', 'Tệp trên máy…'),
              disabled: !native,
              run: () => pickFile(editor).catch(warn),
            },
            { label: t('Math', 'Toán học'), run: () => openMath(editor) },
            { label: t('Diagram', 'Sơ đồ'), run: () => insertDiagram(editor) },
            { label: t('Image…', 'Hình ảnh…'), icon: ImagePlus, run: () => file.current?.click() },
            { label: t('Note link', 'Liên kết ghi chú'), icon: FileText, shortcut: '[[', run: askLink },
            {
              label: t('Web link…', 'Liên kết web…'),
              icon: Link,
              run: () => setEntry({ kind: 'url', value: '' }),
            },
            {
              label: t('Table', 'Bảng'),
              icon: Table,
              run: () => editor.chain().focus().insertTable({ rows: 3, cols: 3 }).run(),
            },
          ],
        }
      );
    }
    tools.menu(event, t('Edit', 'Chỉnh sửa'), actions);
  };
  const { options, more } = suggest ? candidates(tools, id, suggest) : { options: [], more: false };
  const createIndex = options.length + Number(more);
  const duplicates = new Map<string, number>();
  for (const note of options) {
    const path = locationOf(tools, note);
    duplicates.set(path, (duplicates.get(path) ?? 0) + 1);
  }
  const suggestions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    suggestions.current?.querySelector('.current')?.scrollIntoView({ block: 'nearest' });
  }, [suggest?.index, suggest?.limit]);
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const dom = editor.view.dom;
    const reveal = (event: Event) => {
      const anchor = (event.target as HTMLElement).closest<HTMLElement>('[data-note-id]');
      if (!anchor) return;
      const api = latest.current.tools;
      const note = api.notes.find((n) => n.id === anchor.dataset.noteId);
      anchor.title = note
        ? locationOf(api, note)
        : t('Linked note is unavailable.', 'Ghi chú liên kết không còn khả dụng.');
    };
    dom.addEventListener('mouseover', reveal);
    dom.addEventListener('focusin', reveal);
    return () => {
      dom.removeEventListener('mouseover', reveal);
      dom.removeEventListener('focusin', reveal);
    };
  }, [editor]);
  const controls = editor && (
    <>
      <input
        type="file"
        ref={file}
        hidden
        accept="image/png,image/jpeg,image/gif,image/webp"
        onChange={(e) => {
          const image = e.target.files?.[0];
          if (image) void insertImage(image);
          e.target.value = '';
        }}
      />
      {bubble && editor.isEditable && (
        <div className="writing-popover formatting" style={bubble} onMouseDown={(e) => e.preventDefault()}>
          {(
            [
              ['bold', Bold, t('Bold', 'In đậm')],
              ['italic', Italic, t('Italic', 'In nghiêng')],
              ['underline', Underline, t('Underline', 'Gạch chân')],
              ['strike', Strikethrough, t('Strikethrough', 'Gạch ngang')],
            ] as const
          ).map(([mark, Icon, label]) => (
            <button
              key={mark}
              aria-label={label}
              aria-pressed={editor.isActive(mark)}
              onClick={() => editor.chain().focus().toggleMark(mark).run()}
            >
              <Icon size={16} />
            </button>
          ))}
          <button
            aria-label={t('Text color', 'Màu chữ')}
            onClick={(e) => tools.menu(e, t('Text color', 'Màu chữ'), colors('ink'))}
          >
            <Baseline size={16} />
          </button>
          <button
            aria-label={t('Highlight', 'Màu nền')}
            onClick={(e) => tools.menu(e, t('Highlight', 'Màu nền'), colors('highlight'))}
          >
            <Highlighter size={16} />
          </button>
          <button aria-label={t('Note link', 'Liên kết ghi chú')} onClick={askLink}>
            <Link size={16} />
          </button>
        </div>
      )}
      {suggest && editor.isEditable && (
        <div
          ref={suggestions}
          className="writing-popover suggestions"
          style={{ left: suggest.left, top: suggest.top }}
          onMouseDown={(e) => {
            if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
          }}
        >
          {suggest.manual && (
            <input
              autoFocus
              value={suggest.query}
              placeholder={t('Search notes', 'Tìm ghi chú')}
              onChange={(e) =>
                setSuggest({ ...suggest, query: e.target.value.slice(0, 120), index: 0, limit: 20 })
              }
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setSuggest(null);
                  editor.commands.focus();
                }
                if (e.key === 'Enter') choose(suggest, suggest.index);
                if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                  e.preventDefault();
                  setSuggest({
                    ...suggest,
                    index: Math.max(
                      0,
                      Math.min(
                        createIndex - Number(!suggest.query.trim()),
                        suggest.index + (e.key === 'ArrowDown' ? 1 : -1)
                      )
                    ),
                  });
                }
              }}
            />
          )}
          {options.map((note, i) => (
            <button
              key={note.id}
              className={suggest.index === i ? 'current' : ''}
              onClick={() => choose(suggest, i)}
            >
              <FileText size={15} />
              <span title={locationOf(tools, note)}>
                {locationOf(tools, note)}
                {(duplicates.get(locationOf(tools, note)) ?? 0) > 1 && (
                  <small>
                    {creationTime(note.createdAt)} · {note.id.slice(0, 8)}
                  </small>
                )}
              </span>
            </button>
          ))}
          {more && (
            <button
              className={suggest.index === options.length ? 'current' : ''}
              onClick={() => choose(suggest, options.length)}
            >
              {t('Show more', 'Xem thêm')}
            </button>
          )}
          {!!suggest.query.trim() && (
            <button
              className={suggest.index === createIndex ? 'current' : ''}
              onClick={() => choose(suggest, createIndex)}
            >
              <Plus size={15} />
              <span>
                {t('Create', 'Tạo')} “{suggest.query}” ·{' '}
                {tools.folders.get(tools.notes.find((n) => n.id === id)?.folderId ?? '')}
              </span>
            </button>
          )}
        </div>
      )}
      {(entry || preview) && (
        <div
          className="media-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setEntry(null);
              setPreview('');
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.nativeEvent.isComposing) {
              e.stopPropagation();
              setEntry(null);
              setPreview('');
            }
          }}
        >
          {preview && (
            <button autoFocus aria-label={t('Close preview', 'Đóng ảnh')} onClick={() => setPreview('')}>
              <img alt="" src={preview} />
            </button>
          )}
          {entry && (
            <form
              className="dialog"
              onSubmit={(e) => {
                e.preventDefault();
                if (entry.kind === 'caption')
                  editor.chain().focus().updateAttributes('noteImage', { caption: entry.value }).run();
                else {
                  if (!/^https?:\/\/[^\s]+$/i.test(entry.value))
                    return tools.warn(t('Use http or https.', 'Dùng http hoặc https.'));
                  const chain = editor.chain().focus().extendMarkRange('link');
                  if (editor.state.selection.empty && !editor.isActive('link'))
                    chain
                      .insertContent({
                        type: 'text',
                        text: entry.value,
                        marks: [{ type: 'link', attrs: { href: entry.value } }],
                      })
                      .run();
                  else chain.setLink({ href: entry.value }).run();
                }
                setEntry(null);
              }}
            >
              <label>
                {entry.kind === 'caption' ? t('Caption', 'Chú thích') : 'URL'}
                <input
                  autoFocus
                  className="dialog-input"
                  value={entry.value}
                  maxLength={1000}
                  onChange={(e) => setEntry({ ...entry, value: e.target.value })}
                />
              </label>
              <button type="submit">{t('Save', 'Lưu')}</button>
            </form>
          )}
        </div>
      )}
    </>
  );
  const backlinks = tools.backlinks.length > 0 && (
    <details className="backlinks">
      <summary>
        {t('Linked from', 'Được liên kết từ')} ({tools.backlinks.length})
      </summary>
      {tools.backlinks.map((n) => (
        <button
          key={n.id}
          onClick={() => tools.open(n.id)}
          onContextMenu={(e) =>
            tools.menu(e, titleOf(n), [
              { label: t('Open note', 'Mở ghi chú'), run: () => tools.open(n.id) },
              { label: t('Open in new window', 'Mở trong cửa sổ mới'), run: () => tools.openWindow(n.id) },
            ])
          }
        >
          {locationOf(tools, n)}
        </button>
      ))}
    </details>
  );
  return { controls, backlinks, menu };
}
