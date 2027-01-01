import { SchedulePicker } from './Planner';
import { FindBar, FindMarks, type FindRequest } from './FindBar';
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
  Baseline, Highlighter, Strikethrough, Eraser, Heading3, Bold, Check, ChevronDown, Code2, Heading1, Heading2, Italic,
  List, ListOrdered, ListTodo, Minus, MoreHorizontal, Quote, Redo2, Table2, Type, Underline, Undo2,
} from 'lucide-react';
import type { MathRequest } from '../lib/math-nodes';
import './editor.css';

const MathDialog = lazy(() => import('./MathDialog'));

export interface RichEditorProps {
  find?: FindRequest;
  closeFind: () => void;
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
  find, closeFind, noteId, content, title, onTitleChange, meta, tags, toolbarEnd, editable = true, onChange, onReady, tools,
}: RichEditorProps) {
  const changeRef = useRef(onChange);
  const readyRef = useRef(onReady);
  changeRef.current = onChange;
  readyRef.current = onReady;
  const [math, setMath] = useState<MathRequest>();
  const [menu, setMenu] = useState<'format' | 'table' | null>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const formatTrigger = useRef<HTMLButtonElement>(null);
  const tableTrigger = useRef<HTMLButtonElement>(null);
  const pageScrollRef = useRef<HTMLDivElement>(null);

  const [extensions] = useState(() => [
    ...richContentExtensions(), FindMarks,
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

  const writing = useWritingTools(editor,tools,noteId,()=>setMenu('table'));
  const selection = useEditorState({
    editor,
    selector: ({ editor: instance }) => ({
      strike: instance?.isActive('strike') ?? false,
      bold: instance?.isActive('bold') ?? false,
      italic: instance?.isActive('italic') ?? false,
      underline: instance?.isActive('underline') ?? false,
      bullet: instance?.isActive('bulletList') ?? false,
      ordered: instance?.isActive('orderedList') ?? false,
      task: instance?.isActive('taskList') ?? false,
      plan: instance?.getAttributes('taskItem').plan as string | undefined,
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
      const clip=popover.closest('.rich-editor')!.getBoundingClientRect();
      const left=Math.max(12,clip.left+4);
      const right=Math.min(window.innerWidth-12,clip.right-4);
      popover.style.maxWidth=Math.max(0,(right-left)/scaleX)+'px';
      // Zoom is uniform. Reuse the width scale so rounding offsetHeight does
      // not make the height cap oscillate between ResizeObserver callbacks.
      popover.style.maxHeight = `${Math.max(0, (Math.min(window.innerHeight-12,clip.bottom-4) - bounds.top) / scaleX)}px`;
      bounds = popover.getBoundingClientRect();
      const shift = Math.max(left - bounds.left, Math.min(0, right - bounds.right));
      popover.style.setProperty('--editor-menu-shift', `${shift / scaleX}px`);
    };
    const fitMenu = () => {
      if (frame === null) frame = requestAnimationFrame(fitMenuNow);
    };
    const dismiss = (event: Event) => {
      const target = event.target as Node;
      if (!menuRef.current?.contains(target) && !formatTrigger.current?.contains(target) &&
          !tableTrigger.current?.contains(target)) setMenu(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setMenu(null);
      (menu === 'format' ? formatTrigger : tableTrigger).current?.focus();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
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
    document.removeEventListener('focusin', dismiss);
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
    const show = (event: Event) => {
      setMenu(null);
      setMath((event as CustomEvent<MathRequest>).detail ?? {});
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
    { label: t('Heading 3', 'Tiêu đề 3'), icon: <Heading3 size={17} />, active: selection?.heading === 3, command: (instance: Editor) => instance.chain().focus().toggleHeading({ level: 3 }).run(), shortcut: 'Ctrl Alt 3' },
    { label: t('Horizontal divider', 'Đường phân cách'), icon: <Minus size={17} />, active: false, command: (instance: Editor) => instance.chain().focus().setHorizontalRule().run(), shortcut: '' },
  ];

  const toolbar = (
      <div className="editor-toolbar" ref={toolbarRef} role="toolbar" onKeyDown={e=>{
        if (e.nativeEvent.isComposing || !['ArrowLeft','ArrowRight','Home','End'].includes(e.key) ||
          (e.target as Element).closest('[role=menu]')) return;
        e.preventDefault();
        const buttons=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled')).filter(b=>b.offsetWidth);
        const i=buttons.indexOf(e.target as HTMLButtonElement);
        buttons[e.key==='Home'?0:e.key==='End'?buttons.length-1:(i+(e.key==='ArrowLeft'?-1:1)+buttons.length)%buttons.length]?.focus();
      }} aria-label={t('Note formatting', 'Định dạng ghi chú')}>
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
              <span>{selection?.heading ? 'H'+selection.heading : 'Aa'}</span><ChevronDown size={12} />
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
                <div className="editor-popover-divider" />
                <button role="menuitemcheckbox" aria-checked={!!selection?.strike} onClick={() => run(e => e.chain().focus().toggleStrike().run())}>
                  <Strikethrough size={16}/><span>{t('Strikethrough','Gạch ngang')}</span>{selection?.strike && <Check size={14}/>}
                </button>
                {(['ink','highlight'] as const).map((type,i)=>{
                  const label=i?t('Highlight','Màu nền'):t('Text color','Màu chữ');
                  return <button key={type} role="menuitem" aria-haspopup="menu" onClick={e=>{
                    setMenu(null);
                    tools.menu(e,label,writing.colors(type));
                  }}>{i?<Highlighter size={16}/>:<Baseline size={16}/>}<span>{label}</span><ChevronDown size={14}/></button>;
                })}
                <button role="menuitem" onClick={()=>run(e=>e.chain().focus().unsetAllMarks().clearNodes().run())}>
                  <Eraser size={16}/><span>{t('Clear formatting','Xóa định dạng')}</span>
                </button>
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
          <ToolButton label={t('Strikethrough','Gạch ngang')} active={selection?.strike} disabled={disabled} onClick={()=>run(e=>e.chain().focus().toggleStrike().run())}><Strikethrough size={17}/></ToolButton>
          {(['ink','highlight'] as const).map((type,i)=>{
            const label=i?t('Highlight','Màu nền'):t('Text color','Màu chữ');
            return <button type="button" key={type} className="editor-tool" disabled={disabled} title={label} aria-label={label}
              onMouseDown={e=>e.preventDefault()} onClick={e=>{setMenu(null);tools.menu(e,label,writing.colors(type))}}>
              {i?<Highlighter size={16}/>:<Baseline size={16}/>}</button>;
          })}
          </span>
        </div>
        <div className="editor-tools-group">
          <ToolButton label={t('Task list', 'Danh sách đánh dấu')} active={selection?.task} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleTaskList().run())}><ListTodo size={19} /></ToolButton>
          <span className="editor-list-secondary">
          <ToolButton label={t('Bulleted list', 'Danh sách gạch đầu dòng')} active={selection?.bullet} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleBulletList().run())}><List size={18} /></ToolButton>
          <ToolButton label={t('Numbered list', 'Danh sách đánh số')} active={selection?.ordered} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleOrderedList().run())}><ListOrdered size={18} /></ToolButton>
          </span>
          <span className="editor-insert-secondary"><ToolButton label={t('Quote', 'Trích dẫn')} active={selection?.quote} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleBlockquote().run())}><Quote size={17} /></ToolButton>
          <ToolButton label={t('Code block', 'Khối mã')} active={selection?.code} disabled={disabled} onClick={() => run((e) => e.chain().focus().toggleCodeBlock().run())}><Code2 size={18} /></ToolButton>
          </span>
        </div>
        <div className="editor-tools-group insertion-tools">
          <div className="editor-menu-anchor">
            <button
              type="button" ref={tableTrigger} aria-label={t('Table', 'Bảng')} title={t('Table (/table)', 'Bảng (/bang)')}
              className={`editor-tool${selection?.table || menu === 'table' ? ' is-active' : ''}`}
              aria-haspopup="menu" aria-expanded={menu === 'table'} disabled={disabled}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setMenu(menu === 'table' ? null : 'table')}
            ><Table2 size={18} /></button>
            {menu === 'table' && (
              <div className="editor-popover editor-table-popover" ref={menuRef} role="menu" aria-label={t('Table actions', 'Thao tác bảng')} onKeyDown={navigateMenu}>
                <div className="editor-popover-heading">{t('TABLE', 'BẢNG')}</div>
                {!selection?.table ? (
                  <><TableGrid insert={(rows,cols)=>run(e=>e.chain().focus().insertTable({rows,cols,withHeaderRow:true}).run())}/>
                  <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run())}>
                  <Table2 size={16} /><span>{t('Insert 3 × 3 table', 'Chèn bảng 3 × 3')}</span>
                  </button></>
                ) : (
                  <>
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().addRowAfter().run())}>{t('Add row below', 'Thêm hàng bên dưới')}</button>
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().addColumnAfter().run())}>{t('Add column to the right', 'Thêm cột bên phải')}</button>
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().toggleHeaderRow().run())}>{t('Toggle header row', 'Bật / tắt hàng tiêu đề')}</button>
                    <div className="editor-popover-divider" />
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().deleteRow().run())}>{t('Delete row', 'Xóa hàng')}</button>
                    <button type="button" role="menuitem" onClick={() => run((e) => e.chain().focus().deleteColumn().run())}>{t('Delete column', 'Xóa cột')}</button>
                    <button role="menuitem" disabled={!editor?.can().mergeCells()} onClick={()=>run(e=>e.chain().focus().mergeCells().run())}>{t('Merge cells','Gộp ô')}</button>
                    <button role="menuitem" disabled={!editor?.can().splitCell()} onClick={()=>run(e=>e.chain().focus().splitCell().run())}>{t('Split cell','Tách ô')}</button>
                    <button type="button" role="menuitem" className="editor-danger-action" onClick={() => run((e) => e.chain().focus().deleteTable().run())}>{t('Delete table', 'Xóa bảng')}</button>
                  </>
                )}
              </div>
            )}
          </div>
          {writing.insertions.filter(item=>item.keys !== 'table bang').map(({keys,icon:Icon,label,disabled:blocked,run:insert,shortcut})=>
            <button type="button" key={keys} className="editor-tool" title={label+' ('+(shortcut ?? '/'+keys.split(' ')[0])+')'}
              aria-label={label} disabled={disabled || blocked} onMouseDown={e=>e.preventDefault()}
              onClick={()=>{setMenu(null);void insert()}}><Icon size={17}/></button>)}
        </div>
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
      {editor && find?.id===noteId && <FindBar editor={editor} initial={find} close={closeFind}/>}
      {editor && editable && tools.noteActions && selection?.task && <div className="editor-plan">
        <ListTodo size={16}/>{t('Checklist item','Dòng checklist')}
        <SchedulePicker plan={selection.plan ?? ''} choose={plan=>{
          const { $from } = editor.state.selection;
          for(let depth=$from.depth;depth>0;depth--) {
            if($from.node(depth).type.name!=='taskItem') continue;
            const pos=$from.before(depth);
            const tr=editor.state.tr.setNodeAttribute(pos,'plan',plan);
            if(!plan) tr.setNodeAttribute(pos,'finished',null);
            editor.view.dispatch(tr);
            editor.commands.focus();
            break;
          }
        }}/>
      </div>}
      {writing.controls}
      {editor && math && <Suspense fallback={null}>
        <MathDialog editor={editor} request={math} onClose={() => setMath(undefined)} />
      </Suspense>}
      <div className="editor-page-scroll" ref={pageScrollRef}>
        <div className="editor-page">
          {title !== undefined && (
            <TitleInput title={title} editable={editable} onChange={onTitleChange}
              scrollRef={pageScrollRef} enter={() => {
                if (!editor || editor.isDestroyed) return;
                editor.commands.focus('start');
                editor.view.focus();
              }} />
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

function TableGrid({insert}:{insert:(rows:number,cols:number)=>void}) {
  const [[rows,cols],size]=useState([3,3]);
  return <div className="table-grid" onKeyDown={e=>{
    const delta=({ArrowUp:-8,ArrowDown:8,ArrowLeft:-1,ArrowRight:1} as Record<string,number>)[e.key];
    if (!delta) return;
    const buttons=Array.from(e.currentTarget.querySelectorAll('button'));
    const next=buttons[buttons.indexOf(e.target as HTMLButtonElement)+delta];
    if (next) { e.preventDefault(); e.stopPropagation(); next.focus(); }
  }}>
    {Array.from({length:48},(_,i)=>{
      const r=Math.floor(i/8)+1,c=i%8+1;
      return <button key={i} type="button" role="menuitem" aria-label={r+' × '+c}
        data-fill={r<=rows && c<=cols} onMouseEnter={()=>size([r,c])} onFocus={()=>size([r,c])}
        onClick={()=>insert(r,c)}/>;
    })}
    <small>{rows} × {cols}</small>
  </div>;
}
