import { openMath } from '../lib/math-nodes';
import { Sigma, Workflow } from 'lucide-react';
import { insertDiagram } from '../lib/extra-nodes';
import { useWritingTools, type WritingTools } from './WritingTools';
import { TitleInput } from './TitleInput';
import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Editor, JSONContent } from '@tiptap/core';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import Placeholder from '@tiptap/extension-placeholder';
import { currentLanguage, t } from '../lib/i18n';
import { richContentExtensions } from '../lib/schema';
import { installSmoothScroll } from '../lib/smooth-scroll';
import { SmoothCaret } from './SmoothCaret';
import {
  Bold, Check, ChevronDown, Code2, Heading1, Heading2, Italic,
  List, ListOrdered, ListTodo, Minus, MoreHorizontal, Quote, Redo2, Table2, Type, Underline, Undo2,
} from 'lucide-react';
import './editor.css';

const MathDialog = lazy(() => import('./MathDialog'));

export interface RichEditorProps {
  noteId: string;
  content: JSONContent;
  title?: string;
  onTitleChange?: (title: string) => void;
  meta?: ReactNode;
  tags?: ReactNode;
  toolbarEnd?: ReactNode;
  editable?: boolean;
  onChange: (content: ()=>JSONContent) => void;
  tools: WritingTools;
  onReady?: (editor: Editor | null) => void;
}

interface ToolButtonProps {
  label: string;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

function ToolButton({ label, children, active = false, disabled, onClick }: ToolButtonProps) {
  return (
    <button
      type="button"
      className={`editor-tool${active ? ' is-active' : ''}`}
      aria-label={label}
      title={label}
      aria-pressed={active}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

/**
 * Key this component by note.id when switching notes. A note gets its own undo
 * history; normal content updates never call setContent or disturb an IME session.
 */
export function RichEditor({
  noteId, content, title, onTitleChange, meta, tags, toolbarEnd, editable = true, onChange, onReady, tools,
}: RichEditorProps) {
  const changeRef = useRef(onChange);
  const readyRef = useRef(onReady);
  changeRef.current = onChange;
  readyRef.current = onReady;
  const [math, setMath] = useState(false);
  const [menu, setMenu] = useState<'format' | 'table' | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const formatTrigger = useRef<HTMLButtonElement>(null);
  const tableTrigger = useRef<HTMLButtonElement>(null);
  const pageScrollRef = useRef<HTMLDivElement>(null);

  const [extensions] = useState(() => [
    ...richContentExtensions(),
    Placeholder.configure({ placeholder: () => t('A new idea starts here…', 'Một ý tưởng mới bắt đầu từ đây…') }),
  ]);
  const editor = useEditor({
    extensions,
    content,
    editable,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: () => ({
        class: 'moc-document',
        'aria-label': t('Note content', 'Nội dung ghi chú'),
        role: 'textbox',
        'aria-multiline': 'true',
        spellcheck: 'true',
      }),
    },
    onUpdate: ({ editor: instance }) => {
      const doc=instance.state.doc;
      changeRef.current(()=>doc.toJSON());
    },
  }, [noteId]);

  // Refresh translated view attributes and placeholder decorations without
  // recreating Tiptap, dispatching a transaction or clearing undo history.
  const language = currentLanguage();
  useEffect(() => {
    if (editor && !editor.isDestroyed) editor.view.updateState(editor.state);
  }, [editor, language]);

  const writing = useWritingTools(editor,tools,noteId);
  const selection = useEditorState({
    editor,
    selector: ({ editor: instance }) => ({
      bold: instance?.isActive('bold') ?? false,
      italic: instance?.isActive('italic') ?? false,
      underline: instance?.isActive('underline') ?? false,
      bullet: instance?.isActive('bulletList') ?? false,
      ordered: instance?.isActive('orderedList') ?? false,
      task: instance?.isActive('taskList') ?? false,
      quote: instance?.isActive('blockquote') ?? false,
      code: instance?.isActive('codeBlock') ?? false,
      table: instance?.isActive('table') ?? false,
      heading: instance?.getAttributes('heading').level as number | undefined,
      canUndo: instance?.can().undo() ?? false,
      canRedo: instance?.can().redo() ?? false,
    }),
  });

  useEffect(() => {
    if (!editor) return;
    editor.setEditable(editable, false);
  }, [editor, editable]);

  useEffect(() => {
    readyRef.current?.(editor);
    return () => readyRef.current?.(null);
  }, [editor]);

  useEffect(() => {
    const scroller = pageScrollRef.current;
    if (scroller) return installSmoothScroll(scroller);
  }, []);

  useEffect(() => {
    if (!menu) return;
    let frame: number | null = null;
    const fitMenuNow = () => {
      frame = null;
      const popover = menuRef.current;
      if (!popover) return;
      popover.style.setProperty('--editor-menu-shift', '0px');
      let bounds = popover.getBoundingClientRect();
      // CSS zoom (the browser preview) scales DOM rects but not the local
      // dimensions used by styles. Native page zoom has a scale close to one.
      const scaleX = popover.offsetWidth ? bounds.width / popover.offsetWidth : 1;
      if (scaleX <= 0) return;
      popover.style.maxWidth = `${Math.max(0, (window.innerWidth - 24) / scaleX)}px`;
      // Zoom is uniform. Reuse the width scale so rounding offsetHeight does
      // not make the height cap oscillate between ResizeObserver callbacks.
      popover.style.maxHeight = `${Math.max(0, (window.innerHeight - bounds.top - 12) / scaleX)}px`;
      bounds = popover.getBoundingClientRect();
      const shift = Math.max(12 - bounds.left, Math.min(0, window.innerWidth - 12 - bounds.right));
      popover.style.setProperty('--editor-menu-shift', `${shift / scaleX}px`);
    };
    const fitMenu = () => {
      if (frame === null) frame = requestAnimationFrame(fitMenuNow);
    };
    const dismiss = (event: PointerEvent) => {
      if (!toolbarRef.current?.contains(event.target as Node)) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMenu(null);
      (menu === 'format' ? formatTrigger : tableTrigger).current?.focus();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', fitMenu);
    window.addEventListener('pleiades:app-zoom', fitMenu);
    const resize = new ResizeObserver(fitMenu);
    if (toolbarRef.current) resize.observe(toolbarRef.current);
    if (menuRef.current) resize.observe(menuRef.current);
    fitMenuNow();
    menuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('resize', fitMenu);
      window.removeEventListener('pleiades:app-zoom', fitMenu);
      resize.disconnect();
      if (frame !== null) cancelAnimationFrame(frame);
    };
  }, [menu]);

  useEffect(() => {
    if (!editor) return;
    const dom = editor.view.dom;
    const show = () => {
      setMenu(null);
      setMath(true);
    };
    dom.addEventListener('notes:math', show);
    return () => dom.removeEventListener('notes:math', show);
  }, [editor]);

  const run = (action: (instance: Editor) => void) => {
    if (!editor || !editable) return;
    action(editor);
    setMenu(null);
  };
  const disabled = !editor || !editable;
  const formatOptions = [
    { label: t('Text', 'Văn bản'), icon: <Type size={17} />, active: !selection?.heading && !selection?.code, command: (instance: Editor) => instance.chain().focus().setParagraph().run(), shortcut: 'Ctrl Alt 0' },
    { label: t('Heading 1', 'Tiêu đề lớn'), icon: <Heading1 size={17} />, active: selection?.heading === 1, command: (instance: Editor) => instance.chain().focus().toggleHeading({ level: 1 }).run(), shortcut: 'Ctrl Alt 1' },
    { label: t('Heading 2', 'Tiêu đề nhỏ'), icon: <Heading2 size={17} />, active: selection?.heading === 2, command: (instance: Editor) => instance.chain().focus().toggleHeading({ level: 2 }).run(), shortcut: 'Ctrl Alt 2' },
    { label: t('Horizontal divider', 'Đường phân cách'), icon: <Minus size={17} />, active: false, command: (instance: Editor) => instance.chain().focus().setHorizontalRule().run(), shortcut: '' },
  ];

  const toolbar = (
      <div className="editor-toolbar" ref={toolbarRef} role="toolbar" aria-label={t('Note formatting', 'Định dạng ghi chú')}>
        <div className="editor-tools-group editor-typography-tools">
          <div className="editor-menu-anchor">
            <button
              ref={formatTrigger}
              className={`editor-tool editor-format-trigger${menu === 'format' ? ' is-active' : ''}`}
              type="button" aria-label={t('Text style', 'Kiểu văn bản')} title={t('Text style', 'Kiểu văn bản')}
              aria-haspopup="menu" aria-expanded={menu === 'format'} disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setMenu(menu === 'format' ? null : 'format')}
            >
              <span>Aa</span><ChevronDown size={12} />
            </button>
            {menu === 'format' && (
              <div className="editor-popover" ref={menuRef} role="menu" aria-label={t('Text style', 'Kiểu văn bản')} onKeyDown={navigateMenu}>
                <div className="editor-popover-heading">{t('TEXT STYLE', 'KIỂU VĂN BẢN')}</div>
                {formatOptions.map((option) => (
                  <button type="button" key={option.label} role="menuitemradio" aria-checked={option.active}
                    onMouseDown={(event) => event.preventDefault()} onClick={() => run(option.command)}>
                    {option.icon}<span>{option.label}</span>
                    {option.active ? <Check size={14} className="menu-check" /> : option.shortcut && <kbd>{option.shortcut}</kbd>}
                  </button>
                ))}
                <div className="editor-compact-options">
                  <div className="editor-popover-divider" />
                  <div className="editor-popover-heading">{t('FORMATTING', 'ĐỊNH DẠNG')}</div>
                  <button type="button" role="menuitemcheckbox" aria-checked={selection?.bold ?? false} onMouseDown={event => event.preventDefault()} onClick={() => run(e => e.chain().focus().toggleBold().run())}><Bold size={17} /><span>{t('Bold', 'In đậm')}</span>{selection?.bold && <Check size={14} className="menu-check" />}</button>
                  <button type="button" role="menuitemcheckbox" aria-checked={selection?.italic ?? false} onMouseDown={event => event.preventDefault()} onClick={() => run(e => e.chain().focus().toggleItalic().run())}><Italic size={17} /><span>{t('Italic', 'In nghiêng')}</span>{selection?.italic && <Check size={14} className="menu-check" />}</button>
                  <button type="button" role="menuitemcheckbox" aria-checked={selection?.underline ?? false} onMouseDown={event => event.preventDefault()} onClick={() => run(e => e.chain().focus().toggleUnderline().run())}><Underline size={17} /><span>{t('Underline', 'Gạch chân')}</span>{selection?.underline && <Check size={14} className="menu-check" />}</button>
                  <div className="editor-popover-divider" />
                  <button type="button" role="menuitemcheckbox" aria-checked={selection?.bullet ?? false} onClick={() => run(e => e.chain().focus().toggleBulletList().run())}><List size={17} /><span>{t('Bulleted list', 'Danh sách gạch đầu dòng')}</span>{selection?.bullet && <Check size={14} className="menu-check" />}</button>
                  <button type="button" role="menuitemcheckbox" aria-checked={selection?.ordered ?? false} onClick={() => run(e => e.chain().focus().toggleOrderedList().run())}><ListOrdered size={17} /><span>{t('Numbered list', 'Danh sách đánh số')}</span>{selection?.ordered && <Check size={14} className="menu-check" />}</button>
                  <button type="button" role="menuitemcheckbox" aria-checked={selection?.quote ?? false} onClick={() => run(e => e.chain().focus().toggleBlockquote().run())}><Quote size={17} /><span>{t('Quote', 'Trích dẫn')}</span>{selection?.quote && <Check size={14} className="menu-check" />}</button>
                  <button type="button" role="menuitemcheckbox" aria-checked={selection?.code ?? false} onClick={() => run(e => e.chain().focus().toggleCodeBlock().run())}><Code2 size={17} /><span>{t('Code block', 'Khối mã')}</span>{selection?.code && <Check size={14} className="menu-check" />}</button>
                  <div className="editor-popover-divider" />
                  <button type="button" role="menuitem" disabled={!selection?.canUndo} onClick={() => run(e => e.chain().focus().undo().run())}><Undo2 size={17} /><span>{t('Undo', 'Hoàn tác')}</span><kbd>Ctrl Z</kbd></button>
                  <button type="button" role="menuitem" disabled={!selection?.canRedo} onClick={() => run(e => e.chain().focus().redo().run())}><Redo2 size={17} /><span>{t('Redo', 'Làm lại')}</span><kbd>Ctrl Shift Z</kbd></button>
                </div>
              </div>
            )}
          </div>
          <span className="editor-type-inline"><span className="editor-group-divider" />
          <ToolButton label={t('Bold (Ctrl+B)', 'In đậm (Ctrl+B)')} active={selection?.bold} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleBold().run())}><Bold size={17} /></ToolButton>
          <ToolButton label={t('Italic (Ctrl+I)', 'In nghiêng (Ctrl+I)')} active={selection?.italic} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleItalic().run())}><Italic size={17} /></ToolButton>
          <ToolButton label={t('Underline (Ctrl+U)', 'Gạch chân (Ctrl+U)')} active={selection?.underline} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleUnderline().run())}><Underline size={17} /></ToolButton>
          </span>
        </div>
        <div className="editor-tools-group">
          <ToolButton label={t('Task list', 'Danh sách đánh dấu')} active={selection?.task} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleTaskList().run())}><ListTodo size={19} /></ToolButton>
          <span className="editor-list-secondary">
          <ToolButton label={t('Bulleted list', 'Danh sách gạch đầu dòng')} active={selection?.bullet} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleBulletList().run())}><List size={18} /></ToolButton>
          <ToolButton label={t('Numbered list', 'Danh sách đánh số')} active={selection?.ordered} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleOrderedList().run())}><ListOrdered size={18} /></ToolButton>
          </span>
        </div>
        <div className="editor-tools-group">
          <div className="editor-menu-anchor">
            <button
              type="button" ref={tableTrigger} aria-label={t('Table', 'Bảng')} title={t('Table', 'Bảng')}
              className={`editor-tool${selection?.table || menu === 'table' ? ' is-active' : ''}`}
              aria-haspopup="menu" aria-expanded={menu === 'table'} disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setMenu(menu === 'table' ? null : 'table')}
            ><Table2 size={18} /></button>
            {menu === 'table' && (
              <div className="editor-popover editor-table-popover" ref={menuRef} role="menu" aria-label={t('Table actions', 'Thao tác bảng')} onKeyDown={navigateMenu}>
                <div className="editor-popover-heading">{t('TABLE', 'BẢNG')}</div>
                {!selection?.table ? (
                  <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}>
                  <Table2 size={16} /><span>{t('Insert 3 × 3 table', 'Chèn bảng 3 × 3')}</span>
                  </button>
                ) : (
                  <>
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().addRowAfter().run())}>{t('Add row below', 'Thêm hàng bên dưới')}</button>
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().addColumnAfter().run())}>{t('Add column to the right', 'Thêm cột bên phải')}</button>
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().toggleHeaderRow().run())}>{t('Toggle header row', 'Bật / tắt hàng tiêu đề')}</button>
                    <div className="editor-popover-divider" />
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().deleteRow().run())}>{t('Delete row', 'Xóa hàng')}</button>
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().deleteColumn().run())}>{t('Delete column', 'Xóa cột')}</button>
                    <button type="button" role="menuitem" className="editor-danger-action" onClick={() => run((e) => e.chain().focus().deleteTable().run())}>{t('Delete table', 'Xóa bảng')}</button>
                  </>
                )}
              </div>
            )}
          </div>
          <span className="editor-insert-secondary"><ToolButton label={t('Quote', 'Trích dẫn')} active={selection?.quote} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleBlockquote().run())}><Quote size={17} /></ToolButton>
          <ToolButton label={t('Code block', 'Khối mã')} active={selection?.code} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleCodeBlock().run())}><Code2 size={18} /></ToolButton>
          </span>
        </div>
        <span className="math-command"><ToolButton label={t('Math', 'Toán học')} disabled={disabled} onClick={() => run(openMath)}><Sigma size={17} /></ToolButton></span>
        <span className="diagram-command"><ToolButton label={t('Insert diagram','Chèn sơ đồ')} disabled={disabled} onClick={()=>run(insertDiagram)}><Workflow size={17}/></ToolButton></span>
        <div className="editor-tools-group editor-history-tools">
          <ToolButton label={t('Undo (Ctrl+Z)', 'Hoàn tác (Ctrl+Z)')} disabled={disabled || !selection?.canUndo} onClick={() => run((e) => e.chain().focus().undo().run())}><Undo2 size={17} /></ToolButton>
          <ToolButton label={t('Redo (Ctrl+Shift+Z)', 'Làm lại (Ctrl+Shift+Z)')} disabled={disabled || !selection?.canRedo} onClick={() => run((e) => e.chain().focus().redo().run())}><Redo2 size={17} /></ToolButton>
        </div>
        {editor && <button className="editor-tool editor-more" type="button" aria-haspopup="menu"
          aria-label={t('Editing menu', 'Menu chỉnh sửa')} onMouseDown={event => event.preventDefault()}
          onClick={event => { setMenu(null); writing.menu(event); }}><MoreHorizontal size={17} /></button>}
        {toolbarEnd}
      </div>
  );

  return (
    <section className={`rich-editor${!editable ? ' is-readonly' : ''}`} aria-label={t('Note editor', 'Trình soạn thảo ghi chú')}>
      {toolbar}
      {writing.controls}
      {editor && math && <Suspense fallback={null}>
        <MathDialog editor={editor} onClose={() => setMath(false)} />
      </Suspense>}
      <div className="editor-page-scroll" ref={pageScrollRef}>
        <div className="editor-page">
          {title !== undefined && (
            <TitleInput title={title} editable={editable} onChange={onTitleChange}
              scrollRef={pageScrollRef} enter={() => editor?.chain().focus('start').run()} />
          )}
          {(meta || tags) && <div className="editor-meta">{meta}{tags}</div>}
          {writing.backlinks}
          <EditorContent editor={editor} className="editor-document-host"
            onContextMenu={event => {
              if (!editor || editor.view.composing || event.shiftKey) {
                event.stopPropagation();
                return;
              }
              setMenu(null);
              writing.menu(event);
            }} />
        </div>
        <SmoothCaret editor={editor} scrollRef={pageScrollRef} enabled={editable} />
      </div>
    </section>
  );
}

function navigateMenu(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'))
    .filter(item => item.getClientRects().length > 0);
  const current = items.indexOf(document.activeElement as HTMLButtonElement);
  let next = current;
  if (event.key === 'ArrowDown') next = (current + 1) % items.length;
  if (event.key === 'ArrowUp') next = (current - 1 + items.length) % items.length;
  if (event.key === 'Home') next = 0;
  if (event.key === 'End') next = items.length - 1;
  items[next]?.focus();
}
