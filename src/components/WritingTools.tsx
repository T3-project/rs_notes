import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { ChainedCommands, Editor } from '@tiptap/core';
import { isMath, openMath } from '../lib/math-nodes';
import { NodeSelection } from '@tiptap/pm/state';
import {
  Highlighter,
  Baseline,
  ImagePlus, Paperclip, Sigma, Workflow, Minus,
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

export type NoteAction = { label: string; run: () => Promise<boolean> };
export interface WritingTools {
  noteActions?: (name:string,arg:string)=>NoteAction[];
  notes: Note[];
  templates: {id:string; name:string}[];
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
type Entry = { replace?:boolean; kind: 'caption' | 'url'; value: string };
const titleOf = (n: Note) => n.title || t('New note', 'Ghi chú mới');

function anchor(editor: Editor, width: number): Point {
  const root = editor.view.dom.closest('.rich-editor') as HTMLElement;
  const bounds = root.getBoundingClientRect();
  const scale = bounds.width / root.offsetWidth || 1;
  const rect = editor.view.coordsAtPos(editor.state.selection.from);
  const x = (rect.left - bounds.left) / scale;
  const y = (rect.top - bounds.top) / scale;
  const bottom = (rect.bottom - bounds.top) / scale;
  const top = bottom + 270 < root.clientHeight ? bottom + 6 : Math.max(42, y - 268);
  return { left: Math.max(6, Math.min(root.clientWidth - width - 6, x)), top };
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

export function useWritingTools(editor: Editor | null, tools: WritingTools, id: string, chooseTable:()=>void) {
  const file = useRef<HTMLInputElement>(null);
  const [entryError, setEntryError] = useState(false);
  const [suggest, setSuggest] = useState<Suggestion | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [preview, setPreview] = useState('');
  useEffect(() => {
    if (!entry && !preview) return;
    const guard = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setEntryError(false);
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
  // The row edits the current selection. Dismiss it before a pointer action can change that selection.
  useEffect(() => {
    if (!entry) return;
    const dismiss = (event: Event) => {
      if (!(event.target as Element).closest('.entry-row')) {
        setEntry(null);
        setEntryError(false);
      }
    };
    document.addEventListener('pointerdown', dismiss, true);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss, true);
      document.removeEventListener('focusin', dismiss);
    };
  }, [!!entry]);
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
    };
    const close = () => {
      setSuggest(null);
    };
    const reposition = () => {
      if (editor.isDestroyed) return;
      setSuggest((current) => (current ? { ...current, ...anchor(editor, 320) } : null));
    };
    const key = (e: KeyboardEvent) => {
      const s = latest.current.suggest;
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
  const insertions = editor ? [
    { label: t('Local file…','Tệp trên máy…'), keys:'file tep', icon:Paperclip, disabled: !native, run: () => pickFile(editor).catch(warn) },
    { label: t('Math','Toán học'), keys:'math toan', icon:Sigma, run: () => openMath(editor) },
    { label: t('Diagram','Sơ đồ'), keys:'diagram sodo so do', icon:Workflow, run: () => insertDiagram(editor) },
    { label: t('Image…','Hình ảnh…'), keys:'image anh', icon: ImagePlus, run: () => file.current?.click() },
    { label: t('Note link','Liên kết ghi chú'), keys:'link note ghichu', icon: FileText, shortcut:'[[', run: askLink },
    { label: t('Web link…','Liên kết web…'), keys:'url web', icon: Link, run: () => setEntry({kind:'url',value:'',replace:editor.state.doc.textBetween(editor.state.selection.from,editor.state.selection.to).startsWith('/')}) },
    { label: t('Table','Bảng'), keys:'table bang', icon: Table, run: () => editor.chain().focus().insertTable({rows:3,cols:3,withHeaderRow:true}).run() },
    { label: t('Horizontal divider','Đường phân cách'), keys:'divider ke ngang', icon:Minus, run: () => editor.chain().focus().setHorizontalRule().run() },
  ] : [];
  const block = (label: string, keys: string, applyBlock: (chain: ChainedCommands) => boolean) => ({
    label, keys, applyBlock, run: () => editor && applyBlock(editor.chain().focus()),
  });
  const blocks = [
    ...([1,2,3] as const).map(level => block(t('Heading ','Tiêu đề ')+level, 'h'+level+' heading tieu de',
      chain => chain.setHeading({level}).run())),
    block(t('Task list','Danh sách đánh dấu'), 'check task viec', chain => chain.toggleTaskList().run()),
    block(t('Bulleted list','Danh sách gạch đầu dòng'), 'list bullet gach', chain => chain.toggleBulletList().run()),
    block(t('Numbered list','Danh sách đánh số'), 'number list so', chain => chain.toggleOrderedList().run()),
    block(t('Quote','Trích dẫn'), 'quote trich', chain => chain.toggleBlockquote().run()),
    block(t('Code block','Khối mã'), 'code ma', chain => chain.toggleCodeBlock().run()),
  ];
  const listType = editor?.isActive('taskItem') ? 'taskItem' : 'listItem';
  const indent = (out: boolean) => out ? editor?.chain().focus().liftListItem(listType).run()
    : editor?.chain().focus().sinkListItem(listType).run();
  const menu = (event: MouseEvent<HTMLElement>) => {
    if (!editor) return;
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
          children: insertions,
        },
        {label:t('Blocks','Kiểu đoạn'), children: blocks},
        {label:t('Indent list','Tăng thụt lề'),run:()=>indent(false), disabled:!editor.can().sinkListItem(listType)},
        {label:t('Outdent list','Giảm thụt lề'),run:()=>indent(true), disabled:!editor.can().liftListItem(listType)},
        {label:t('Checklist','Danh sách việc'),run:()=>editor.chain().focus().toggleTaskList().run()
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
      const template=api.templates.find(t=>t.id===anchor.dataset.noteId);
      anchor.title = template ? t('Template note / ', 'Mẫu ghi chú / ')+template.name : note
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
      {editor.isEditable && <SlashMenu editor={editor} chooseTable={chooseTable} blocks={blocks} insertions={insertions} tools={tools} />}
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
      {preview && (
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
          <button autoFocus aria-label={t('Close preview', 'Đóng ảnh')} onClick={() => setPreview('')}>
            <img alt="" src={preview} />
          </button>
        </div>
      )}
      {entry && (
            <form className="entry-row"
              onSubmit={(e) => {
                e.preventDefault();
                if (entry.kind === 'caption')
                  editor.chain().focus().updateAttributes('noteImage', { caption: entry.value }).run();
                else {
                  if (!/^https?:\/\/[^\s]+$/i.test(entry.value))
                    return setEntryError(true);
                  const chain = editor.chain().focus().extendMarkRange('link');
                  if (entry.replace || (editor.state.selection.empty && !editor.isActive('link')))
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
                  aria-invalid={entryError}
                  aria-describedby={entryError ? 'url-error' : undefined}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && (e.nativeEvent.isComposing || e.keyCode === 229)) e.preventDefault();
                  }}
                  onChange={(e) => { setEntryError(false); setEntry({ ...entry, value: e.target.value }); }}
                />
              </label>
              <button type="submit">{t('Save', 'Lưu')}</button>
              <button type="button" onClick={() => { setEntry(null); setEntryError(false); editor.commands.focus(); }}>
                {t('Cancel', 'Hủy')}
              </button>
              {entryError && <small id="url-error" role="alert">{t('Use http or https.', 'Dùng http hoặc https.')}</small>}
            </form>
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
  return { controls, backlinks, menu, colors, insertions, indent, listType };

}


type SlashAction = {
  label:string; keys:string; disabled?:boolean; run:()=>unknown;
  section?:string; note?:boolean; target?:boolean;
  applyBlock?:(chain:ChainedCommands)=>boolean;
};
const recentKey = 'notes.slash.recent';
function recentKeys():string[] {
  try {
    const value=JSON.parse(localStorage.getItem(recentKey) ?? '[]');
    return Array.isArray(value) ? value.slice(0,5) : [];
  } catch { return []; }
}
function score(c:SlashAction,term:string) {
  const words=normalizeSearch(c.keys+' '+c.label).split(/\s+/);
  if (words.includes(term)) return 0;
  if (words.some(w=>w.startsWith(term))) return 1;
  if (words.join(' ').includes(term)) return 2;
  if (term.length>=3 && words.some(word=>{
    let i=0;
    for(const letter of word) if(term[i]===letter) i++;
    return i===term.length;
  })) return 3;
  return Infinity;
}
function SlashMenu({ editor, blocks, insertions, tools, chooseTable }: {
  chooseTable:()=>void;
  editor:Editor; blocks:SlashAction[]; insertions:SlashAction[]; tools:WritingTools;
}) {
  const [query,setQuery]=useState<(Point & { from:number; to:number; raw:string; start:boolean })>();
  const [index,setIndex]=useState(0);
  const [choices,setChoices]=useState<SlashAction[]>();
  const list=useRef<HTMLDivElement>(null);
  const busy=useRef(false);
  const matchesFor = (q:NonNullable<typeof query>) => {
    const term=normalizeSearch(q.raw)
      .replace(/^trang thai\b/,'trangthai').replace(/^bat dau\b/,'batdau')
      .replace(/^phan so\b/,'phanso').replace(/^ma tran\b/,'matran');
    const [first]=term.split(/\s+/);
    const arg=q.raw.trimStart().split(/\s+/).slice(/^(trang thai|bat dau|phan so|ma tran)\b/.test(normalizeSearch(q.raw)) ? 2 : 1).join(' ');
    const date=()=>creationTime(new Date().toISOString()).split(' ');
    const content=t('Insert','Chèn');
    const actions:SlashAction[]=[
      ...(q.start ? blocks.map(c=>({...c,section:t('Blocks','Kiểu đoạn')})) : []),
      ...insertions.filter(c=>!c.disabled).map(c=>({...c,section:content})),
      ...[
        ['frac phanso',t('Fraction','Phân số'),0],['sqrt can',t('Square root','Căn bậc hai'),3],
        ['matrix matran',t('Matrix','Ma trận'),10]
      ].map(([keys,label,snippet])=>({keys:String(keys),label:String(label),section:t('Math','Toán học'),
        run:()=>openMath(editor,{source:'',snippet:Number(snippet)})})),
      {keys:'date ngay',label:t('Today','Ngày hôm nay'),section:content,run:()=>editor.commands.insertContent(date()[1])},
      {keys:'time gio',label:t('Current time','Giờ hiện tại'),section:content,run:()=>editor.commands.insertContent(date()[0])},
    ];
    if(tools.noteActions) for(const [keys,label] of [
      ['tag the',t('Add tag','Gắn thẻ')],['status trangthai',t('Change state','Đổi trạng thái')],
      ['next tiep',t('Next state','Bước tiếp theo')],['due han',t('Set deadline','Đặt hạn')+' · /due 3d'],
      ['start batdau',t('Start timer','Bắt đầu đếm')],['stop dung',t('Stop timer','Dừng đếm')],
      ['milestone moc',t('Add milestone','Ghi mốc')]
    ]) actions.push({keys,label,section:t('Current note','Ghi chú hiện tại'),note:true,run:()=>{}});
    if(!term) {
      const recent=recentKeys().flatMap(key=>actions.filter(c=>c.keys===key));
      return [...recent.map(c=>({...c,section:t('Recent','Gần đây')})),...actions.filter(c=>!recent.includes(c))];
    }
    const exact=actions.find(c=>c.keys.split(' ').includes(first));
    if(exact) {
      const key=exact.keys.split(' ')[0];
      if(key==='math') return [exact];
      if(key==='table') {
        const grid={...exact,label:t('Choose table size','Chọn kích thước bảng'),run:chooseTable};
        if(!arg) return [exact,grid];
        const dims=/^([1-9]\d?)\s*[x×]\s*([1-9]\d?)$/i.exec(arg);
        if(!dims) return [];
        const rows=Number(dims[1]),cols=Number(dims[2]);
        return [{...exact,label:exact.label+' · '+rows+' × '+cols,
          run:()=>editor.chain().focus().insertTable({rows,cols,withHeaderRow:true}).run()},grid];
      }
      if(exact.note && (arg || q.raw.endsWith(' '))) return targets(exact,arg);
    }
    return actions.filter(c=>Number.isFinite(score(c,term))).sort((a,b)=>score(a,term)-score(b,term));
  };
  function targets(action:SlashAction,arg:string):SlashAction[] {
    return (tools.noteActions?.(action.keys.split(' ')[0],arg)??[]).map(item=>({
      ...item, keys:action.keys, section:action.label, note:true, target:true,
    }));
  }
  const matches=query ? choices ?? matchesFor(query) : [];
  const select=async(item:SlashAction)=>{
    if(!query || editor.view.composing || busy.current) return;
    const {from,to,raw}=query;
    const {doc}=editor.state;
    if(doc.textBetween(from,to)!=='/'+raw) return;
    const name=item.keys.split(' ')[0];
    if(item.note && !item.target) {
      const values=targets(item,'');
      if(!values.length) {
        if(name==='due') editor.commands.insertContentAt({from,to},'/due ');
        else tools.warn(t('No matching tag','Không có thẻ phù hợp'));
        return;
      }
      if(values.length>1 || name==='tag' || name==='status') { setChoices(values);setIndex(0);return; }
      item=values[0];
    }
    busy.current=true;
    setQuery(undefined);
    try {
      if(item.note) {
        if(!await item.run() || editor.isDestroyed || editor.state.doc!==doc) return;
        editor.chain().focus().deleteRange({from,to}).run();
      } else if(item.applyBlock) {
        // Validate first, then replace the trigger and change the block in one transaction.
        if(!item.applyBlock(editor.can().chain().deleteRange({from,to}))) return;
        item.applyBlock(editor.chain().focus().deleteRange({from,to}));
      } else {
        // Preserve the literal command until the picker or insertion replaces its selection.
        editor.commands.setTextSelection({from,to});
        if(name==='math') openMath(editor,{source:raw.replace(/^\S+\s*/,'')});
        else if(await item.run()===false) return;
      }
      try { localStorage.setItem(recentKey,JSON.stringify([item.keys,...recentKeys().filter(k=>k!==item.keys)].slice(0,5))); } catch { /* optional */ }
    } catch(e) { tools.warn(String(e)); }
    finally { busy.current=false; }
  };
  const live=useRef({matches,index,select,query});
  live.current={matches,index,select,query};
  useEffect(() => {
    list.current?.querySelector('.current')?.scrollIntoView({block:'nearest'});
  }, [index, choices]);
  useEffect(()=>{
    const dom=editor.view.dom;
    const close=()=>{setQuery(undefined);setChoices(undefined)};
    const update=()=>{
      if(editor.isDestroyed || editor.view.composing || busy.current) return close();
      const {empty,$from,from}=editor.state.selection;
      if(!empty || !$from.parent.isTextblock || $from.parent.type.spec.code || editor.isActive('code') || editor.isActive('link')) return close();
      const prefix=$from.parent.textBetween(0,$from.parentOffset,'\n','\ufffc');
      const m=/(?:^|\s)\/([^\n\ufffc]*)$/u.exec(prefix);
      if(!m || (!/^(math|toan)\s/i.test(m[1]) && /[\\/:]/.test(m[1]))) return close();
      const raw=m[1];
      setChoices(undefined);
      setQuery({...anchor(editor,320),from:from-raw.length-1,to:from,raw,start:prefix.length===raw.length+1});
      setIndex(0);
    };
    const key=(e:KeyboardEvent)=>{
      const {matches,index,select,query}=live.current;
      if(!query || !matches.length || e.isComposing || e.keyCode===229 || editor.view.composing) return;
      if(!['Escape','Enter','Tab','ArrowDown','ArrowUp'].includes(e.key)) return;
      e.stopImmediatePropagation(); e.preventDefault();
      const item=matches[index] ?? matches[0];
      if(e.key==='Escape') close();
      else if(e.key==='Enter') void select(item);
      else if(e.key==='Tab') {
        const {from,to,raw}=query;
        const rest=raw.includes(' ')?raw.slice(raw.indexOf(' ')):'';
        editor.commands.insertContentAt({from,to},'/'+item.keys.split(' ')[0]+rest);
      } else setIndex((index+(e.key==='ArrowDown'?1:-1)+matches.length)%matches.length);
    };
    const parent=dom.closest('.editor-page-scroll');
    editor.on('update',update).on('selectionUpdate',update).on('blur',close);
    const composed=()=>requestAnimationFrame(update);
    dom.addEventListener('compositionstart',close);
    dom.addEventListener('compositionend',composed);
    dom.addEventListener('keydown',key,true);
    parent?.addEventListener('scroll',close);
    return ()=>{
      editor.off('update',update).off('selectionUpdate',update).off('blur',close);
      dom.removeEventListener('compositionstart',close);
      dom.removeEventListener('compositionend',composed);
      dom.removeEventListener('keydown',key,true);
      parent?.removeEventListener('scroll',close);
    };
  },[editor]);
  if(!query || !matches.length) return null;
  return <div className="writing-popover suggestions slash" role="listbox" aria-label={t('Insert','Chèn')}
    ref={list} style={{left:query.left,top:query.top}} onMouseDown={e=>e.preventDefault()}>
    {matches.map((c,i)=><div key={c.keys+i}>
      {(!query.raw || choices) && matches[i-1]?.section!==c.section && <div className="section-title">{c.section}</div>}
      <button role="option" aria-selected={i===index} className={i===index?'current':''}
        style={{width:'100%'}} onClick={()=>void select(c)}><span>{c.label}</span><kbd>/{c.keys.split(' ')[0]}</kbd></button>
    </div>)}
  </div>;
}
