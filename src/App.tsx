import { modernThemeDefaults, ThemeProvider } from '@pleiades/theme';
import { Button, IconButton, Input, ToggleButton } from '@pleiades/ui';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowDownToLine, ArrowUpFromLine, Check, CheckCheck,
  CircleAlert, FileText, Folder, FolderInput, FolderPlus, HardDrive, Keyboard,
  Leaf, Maximize2, Minimize2, Moon, MoreHorizontal, PanelLeft, Pin, PinOff,
  Minus, Plus, RotateCcw, Search, Settings2, SquarePen, Sun, Trash2, X,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { RichEditor } from './components/RichEditor';
import { WindowControls, WindowDragRegion, WindowFrame } from './components/WindowFrame';
import { ColumnResizer } from './components/ColumnResizer';
import { DEFAULT_COLUMN_WIDTHS, fitColumnWidths, normalizeColumnWidths, type ColumnWidths } from './lib/column-layout';
import { normalizeZoom, useAppZoom } from './lib/use-app-zoom';
import { docToMarkdown, docToPlainText } from './lib/export';
import { MAX_FOLDERS, MAX_NOTES, MAX_SNAPSHOT_BYTES, mergeBackup, newNote, noteGroup, validateWorkspace, visibleNotes } from './lib/model';
import { SaveQueue } from './lib/save-queue';
import { installSmoothScroll } from './lib/smooth-scroll';
import { exportFile, loadWorkspace, native, PREFERENCES_KEY, saveBrowserSnapshot, saveWorkspace } from './lib/storage';
import { initialWorkspace } from './seed';
import type { Note, SaveStatus, View, Workspace } from './types';

type Modal = { type: 'folder'; id?: string } | { type: 'move'; noteId: string } | { type: 'delete'; noteId: string } | { type: 'settings' } | null;
type Toast = { message: string; actionLabel?: string; action?: () => void };

function getPreferences(): { theme: 'dark' | 'light'; folders: boolean; zoom: number; columnWidths: ColumnWidths } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFERENCES_KEY) || '{}');
    return { theme: p.theme === 'light' ? 'light' : 'dark', folders: p.folders === true, zoom: normalizeZoom(p.zoom), columnWidths: normalizeColumnWidths(p.columnWidths) };
  } catch { return { theme: 'dark', folders: false, zoom: 1, columnWidths: { ...DEFAULT_COLUMN_WIDTHS } }; }
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.querySelector<HTMLElement>('input, select, button:not(.dialog-close)')?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeRef.current(); }
      if (event.key !== 'Tab') return;
      const elements = Array.from(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, select, a[href], [tabindex="0"]') || []);
      const first = elements[0]; const last = elements[elements.length - 1];
      // Native window controls stay usable while a dialog is open. Restore
      // modal focus when Tab resumes after minimize or a failed close.
      if (!ref.current?.contains(document.activeElement)) {
        event.preventDefault(); (event.shiftKey ? last : first)?.focus();
      } else if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', keydown, true);
    return () => { document.removeEventListener('keydown', keydown, true); previous?.focus(); };
  }, []);
  return <div className="dialog-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
    <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" ref={ref}>
      <IconButton className="dialog-close" label="Đóng hộp thoại" onClick={onClose}><X size={19} /></IconButton>
      <h2 id="dialog-title">{title}</h2>{children}
    </div>
  </div>;
}

export default function App() {
  const [preferences] = useState(getPreferences);
  const [theme, setTheme] = useState(preferences.theme);
  const overrides = useMemo(() => ({ appearance: { mode: theme } }), [theme]);

  return <ThemeProvider defaults={modernThemeDefaults} overrides={overrides}>
    <NotesWorkspace preferences={preferences} theme={theme} setTheme={setTheme} />
  </ThemeProvider>;
}

type Preferences = ReturnType<typeof getPreferences>;

function NotesWorkspace({ preferences, theme, setTheme }: {
  preferences: Preferences;
  theme: Preferences['theme'];
  setTheme: (theme: Preferences['theme']) => void;
}) {
  const [foldersOpen, setFoldersOpen] = useState(preferences.folders);
  const [columnWidths, setColumnWidths] = useState(preferences.columnWidths);
  const [shell, setShell] = useState<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({ width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }));
  const [focus, setFocus] = useState(false);
  const [toolbarPortal, setToolbarPortal] = useState<HTMLDivElement | null>(null);
  const [notesScroller, setNotesScroller] = useState<HTMLDivElement | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const workspaceRef = useRef<Workspace | null>(null);
  const [loadingError, setLoadingError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState('');
  const [selectedId, setSelectedId] = useState('welcome');
  const [view, setView] = useState<View>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<'updated' | 'title'>('updated');
  const [menu, setMenu] = useState<'note' | 'sort' | 'browse' | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [folderName, setFolderName] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const { zoom, ready: zoomReady, zoomIn, zoomOut, resetZoom, canZoomIn, canZoomOut } = useAppZoom(preferences.zoom, message => setToast({ message }));
  const [dataPath, setDataPath] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<SaveQueue<Workspace> | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  if (!queueRef.current) queueRef.current = new SaveQueue(saveWorkspace, (status, error) => {
    setSaveStatus(status); setSaveError(error || '');
  });

  // Measure logical layout pixels, including WebKit page zoom. Stored widths
  // remain the user's preference when a small window temporarily clamps them.
  useLayoutEffect(() => {
    if (!shell) return;
    const measure = () => {
      const width = shell.clientWidth; const height = shell.clientHeight;
      setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(shell);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [shell]);
  const layout = fitColumnWidths(viewport.width, columnWidths, { foldersOpen, focus });
  const showFolders = layout.foldersVisible;
  const showNotes = layout.notesVisible;
  const editorWidth = viewport.width - layout.folderWidth - layout.notesWidth;

  useEffect(() => {
    let cancelled = false;
    setLoadingError('');
    void loadWorkspace().then(data => {
      if (cancelled) return;
      const next = data ?? initialWorkspace();
      next.notes = next.notes.map(note => ({ ...note, plainText: docToPlainText(note.content) }));
      workspaceRef.current = next; setWorkspace(next);
      if (!data) queueRef.current!.schedule(next);
    }).catch(error => { if (!cancelled) setLoadingError(String(error instanceof Error ? error.message : error)); });
    return () => { cancelled = true; };
  }, [loadAttempt]);

  useEffect(() => {
    try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify({ theme, folders: foldersOpen, zoom: zoomReady ? zoom : preferences.zoom, columnWidths })); } catch { /* Appearance is optional. */ }
  }, [theme, foldersOpen, zoom, zoomReady, preferences.zoom, columnWidths]);

  useEffect(() => notesScroller ? installSmoothScroll(notesScroller) : undefined, [notesScroller]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), toast.action ? 6500 : 4500);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!workspaceRef.current || !queueRef.current?.hasPending) return;
      if (!native) {
        try { saveBrowserSnapshot(workspaceRef.current); }
        catch { event.preventDefault(); }
      } else event.preventDefault();
    };
    window.addEventListener('beforeunload', beforeUnload);
    let cleanUp: (() => void) | undefined;
    let disposed = false;
    let closing = false;
    if (native) {
      void getCurrentWindow().onCloseRequested(async event => {
        if (closing && !queueRef.current!.hasPending) return;
        closing = false;
        event.preventDefault();
        try { await queueRef.current!.flush(); closing = true; await getCurrentWindow().close(); }
        catch { closing = false; setToast({ message: 'Chưa lưu được ghi chú. Hãy thử lưu lại trước khi đóng.' }); }
      }).then(unlisten => { if (disposed) unlisten(); else cleanUp = unlisten; }).catch(() => {
        setToast({ message: 'Không thể bật bảo vệ khi đóng cửa sổ. Hãy chờ trạng thái Đã lưu trước khi thoát.' });
      });
    }
    return () => { disposed = true; cleanUp?.(); window.removeEventListener('beforeunload', beforeUnload); };
  }, []);

  const commit = useCallback((transform: (current: Workspace) => Workspace) => {
    if (!workspaceRef.current) return;
    const next = transform(workspaceRef.current);
    workspaceRef.current = next; setWorkspace(next); queueRef.current!.schedule(next);
  }, []);

  const updateNote = useCallback((id: string, patch: Partial<Note>) => {
    commit(current => ({ ...current, notes: current.notes.map(note => note.id === id ? { ...note, ...patch, updatedAt: new Date().toISOString() } : note) }));
  }, [commit]);

  const changeView = (next: View) => { setView(next); setQuery(''); setSelectedId(''); setMenu(null); };
  const notes = useMemo(() => workspace ? visibleNotes(workspace, view, query, sort) : [], [workspace, view, query, sort]);
  // Keep the document mounted while editing a search result, even if an edit
  // removes the search term. Explicit query/view changes reset the selection.
  const selected = workspace?.notes.find(n => n.id === selectedId &&
    (view === 'trash' ? !!n.deletedAt : !n.deletedAt) &&
    (view !== 'pinned' || n.pinned) &&
    (!view.startsWith('folder:') || n.folderId === view.slice(7))) ?? notes[0];
  useEffect(() => { if (selected && selectedId !== selected.id) setSelectedId(selected.id); }, [selected, selectedId]);

  const createNote = useCallback(() => {
    const current = workspaceRef.current;
    if (!current) return;
    if (current.notes.length >= MAX_NOTES) { setToast({ message: 'Đã đạt giới hạn 20.000 ghi chú. Hãy xuất bản sao lưu và dọn bớt thùng rác.' }); return; }
    const folderId = view.startsWith('folder:') ? view.slice(7) : current.folders[0].id;
    const note = newNote(folderId);
    commit(data => ({ ...data, notes: [note, ...data.notes] }));
    setSelectedId(note.id); setQuery(''); setMenu(null);
    if (!view.startsWith('folder:')) setView('all');
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('.editor-title')?.focus());
  }, [commit, view]);

  const backup = useCallback(async () => {
    const current = workspaceRef.current;
    if (!current) return;
    try {
      const name = `moc-notes-${new Date().toISOString().slice(0, 10)}`;
      if (await exportFile(name, JSON.stringify(current), 'json')) setToast({ message: 'Đã xuất bản sao lưu, bao gồm cả ghi chú trong thùng rác.' });
    } catch (error) { setToast({ message: `Không xuất được bản sao lưu: ${String(error)}` }); }
  }, []);

  const exportNote = useCallback(async () => {
    if (!selected) return;
    setMenu(null);
    try {
      if (await exportFile(selected.title || 'Ghi chú mới', docToMarkdown(selected.title, selected.content), 'markdown')) setToast({ message: 'Đã xuất ghi chú thành Markdown.' });
    } catch (error) { setToast({ message: `Không xuất được ghi chú: ${String(error)}` }); }
  }, [selected]);

  useEffect(() => {
    const hotkeys = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || modal) return;
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) { if (event.key === 'Escape') { setMenu(null); setFocus(false); } return; }
      if (event.key.toLowerCase() === 'n' && !event.shiftKey && !event.altKey) { event.preventDefault(); createNote(); }
      if (event.key.toLowerCase() === 'f' && event.shiftKey) { event.preventDefault(); setFocus(false); requestAnimationFrame(() => searchRef.current?.focus()); }
      if (event.key.toLowerCase() === 's') { event.preventDefault(); void queueRef.current!.flush().catch(() => {}); }
      if (event.key.toLowerCase() === 'e' && event.shiftKey) { event.preventDefault(); void exportNote(); }
      if (event.key === '\\') { event.preventDefault(); setFoldersOpen(open => !open); }
    };
    document.addEventListener('keydown', hotkeys);
    return () => document.removeEventListener('keydown', hotkeys);
  }, [createNote, exportNote, modal]);

  useEffect(() => {
    if (!menu) return;
    const dismiss = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('[data-menu-anchor]')) setMenu(null); };
    const timer = setTimeout(() => menuRef.current?.querySelector<HTMLElement>('button')?.focus(), 0);
    document.addEventListener('pointerdown', dismiss);
    return () => { clearTimeout(timer); document.removeEventListener('pointerdown', dismiss); };
  }, [menu]);

  useLayoutEffect(() => {
    const element = menuRef.current;
    if (!menu || !element || !shell) return;
    element.style.setProperty('--menu-shift', '0px');
    const rect = element.getBoundingClientRect();
    const frame = shell.getBoundingClientRect();
    const scale = rect.width / element.offsetWidth || 1;
    const inset = 8 * scale;
    const shift = Math.max(frame.left + inset - rect.left, Math.min(0, frame.right - inset - rect.right));
    element.style.setProperty('--menu-shift', `${shift / scale}px`);
    element.style.maxHeight = `${Math.max(80, (frame.bottom - inset - rect.top) / scale)}px`;
  }, [menu, shell, viewport, layout.folderWidth, layout.notesWidth, zoom]);

  const trashNote = (note: Note) => {
    updateNote(note.id, { deletedAt: new Date().toISOString() }); setMenu(null);
    setToast({ message: 'Đã chuyển ghi chú vào thùng rác.', actionLabel: 'Hoàn tác', action: () => { updateNote(note.id, { deletedAt: null }); setSelectedId(note.id); setToast(null); } });
  };

  const restoreNote = (note: Note) => {
    updateNote(note.id, { deletedAt: null }); setView('all'); setSelectedId(note.id); setQuery('');
    setToast({ message: 'Đã khôi phục ghi chú.' });
  };

  const importBackup = async (file: File) => {
    setImportBusy(true);
    try {
      if (file.size > MAX_SNAPSHOT_BYTES) throw new Error('Bản sao lưu lớn hơn giới hạn nhập 64 MiB.');
      const imported = validateWorkspace(JSON.parse(await file.text()));
      imported.notes = imported.notes.map(note => ({ ...note, plainText: docToPlainText(note.content) }));
      commit(current => {
        const next = validateWorkspace(mergeBackup(current, imported));
        if (new TextEncoder().encode(JSON.stringify(next)).length > MAX_SNAPSHOT_BYTES) throw new Error('Tổng dữ liệu sau khi nhập vượt giới hạn 64 MiB.');
        return next;
      });
      await queueRef.current!.flush();
      setView('all'); setQuery(''); setModal(null);
      setToast({ message: `Đã nhập ${imported.notes.length} ghi chú thành các bản sao mới.` });
    } catch (error) { setToast({ message: `Không nhập được: ${error instanceof Error ? error.message : String(error)}` }); }
    finally { setImportBusy(false); if (fileRef.current) fileRef.current.value = ''; }
  };

  const openSettings = () => {
    setMenu(null);
    setModal({ type: 'settings' });
    if (native) void invoke<string>('data_location').then(setDataPath).catch(() => setDataPath('Không đọc được vị trí dữ liệu.'));
  };

  const notification = toast && <div className="toast" role="status"><Check size={17} /><span>{toast.message}</span>{toast.action && <button className="toast-action" onClick={toast.action}>{toast.actionLabel}</button>}<button className="toast-close" aria-label="Đóng thông báo" onClick={() => setToast(null)}><X size={15} /></button></div>;
  const onWindowError = (message: string) => setToast({ message });

  if (!workspace) return <WindowFrame onError={onWindowError} fallbackTitlebar><div className="startup-screen"><div className="startup-mark"><Leaf size={36} /></div><h1>Mộc Notes</h1>
    {loadingError ? <><p>Không mở được dữ liệu ghi chú.</p><pre>{loadingError}</pre><p>Dữ liệu hiện có được giữ nguyên. Hãy kiểm tra quyền truy cập hoặc dung lượng ổ đĩa rồi thử lại.</p><Button variant="primary" onClick={() => setLoadAttempt(n => n + 1)}>Thử lại</Button></> : <p className="muted">Đang mở góc nhỏ của bạn…</p>}
  </div>{notification}</WindowFrame>;

  const liveCount = workspace.notes.filter(n => !n.deletedAt).length;
  const pinnedCount = workspace.notes.filter(n => !n.deletedAt && n.pinned).length;
  const trashCount = workspace.notes.filter(n => n.deletedAt).length;
  const folder = view.startsWith('folder:') ? workspace.folders.find(f => f.id === view.slice(7)) : null;
  const viewName = view === 'all' ? 'Tất cả ghi chú' : view === 'pinned' ? 'Đã ghim' : view === 'trash' ? 'Thùng rác' : folder?.name || 'Ghi chú';
  const groups = new Map<string, Note[]>();
  for (const note of notes) {
    const group = sort === 'title' ? note.pinned && view !== 'trash' ? 'Đã ghim' : 'Theo tên' : noteGroup(note, view);
    groups.set(group, [...(groups.get(group) || []), note]);
  }
  const folderOfSelected = workspace.folders.find(f => f.id === selected?.folderId);
  const settingsButton = <IconButton label="Cài đặt và sao lưu" onClick={openSettings}><Settings2 size={18} /></IconButton>;
  const listHeading = <div className="list-heading">
    <h1 title={viewName}>{viewName}</h1>
    <p>{notes.length}<span> ghi chú{query ? ' phù hợp' : ''}</span></p>
  </div>;
  const newNoteButton = <IconButton label="Ghi chú mới (Ctrl+N)" className="new-note-icon" onClick={createNote}><SquarePen size={21} /></IconButton>;
  const saveLabel = saveStatus === 'saved' ? 'Đã lưu' : saveStatus === 'saving' ? 'Đang lưu…' : 'Chưa lưu';

  return <WindowFrame onError={onWindowError}><div ref={setShell} className={`app-shell${showFolders ? ' with-folders' : ''}${!showNotes ? ' focus-mode' : ''}`}
    style={{ '--viewport-height': `${viewport.height}px`, '--viewport-width': `${viewport.width}px` } as CSSProperties}>
    {showFolders && <aside id="folder-panel" className="folder-panel" aria-label="Thư mục" style={{ width: layout.folderWidth, flexBasis: layout.folderWidth }}>
      <WindowDragRegion as="header" className="folder-topbar" aria-label="Thanh công cụ thư mục">
        <WindowControls /><div className="topbar-spacer" />
        {settingsButton}
        <IconButton label="Ẩn thư mục" onClick={() => setFoldersOpen(false)}><PanelLeft size={20} /></IconButton>
      </WindowDragRegion>
      <div className="panel-surface folder-surface">
      <nav className="folder-navigation">
        <button className="nav-item" aria-current={view === 'all' ? 'page' : undefined} onClick={() => changeView('all')}><FileText size={18} /><span>Tất cả ghi chú</span><small>{liveCount}</small></button>
        <button className="nav-item" aria-current={view === 'pinned' ? 'page' : undefined} onClick={() => changeView('pinned')}><Pin size={17} /><span>Đã ghim</span><small>{pinnedCount}</small></button>
      </nav>
      <div className="folder-section-label label-with-action"><span>Thư mục</span><IconButton label="Thêm thư mục" onClick={() => { setFolderName(''); setModal({ type: 'folder' }); }}><Plus size={15} /></IconButton></div>
      <nav className="folder-navigation folder-items">
        {workspace.folders.map(f => <div className="folder-row" key={f.id}>
          <button className="nav-item" aria-current={view === `folder:${f.id}` ? 'page' : undefined} onClick={() => changeView(`folder:${f.id}`)}><Folder size={17} /><span>{f.name}</span><small>{workspace.notes.filter(n => !n.deletedAt && n.folderId === f.id).length}</small></button>
          <button className="folder-rename" title={`Đổi tên ${f.name}`} aria-label={`Đổi tên thư mục ${f.name}`} onClick={() => { setFolderName(f.name); setModal({ type: 'folder', id: f.id }); }}><MoreHorizontal size={15} /></button>
        </div>)}
      </nav>
      <button className="nav-item trash-nav" aria-current={view === 'trash' ? 'page' : undefined} onClick={() => changeView('trash')}><Trash2 size={17} /><span>Thùng rác</span><small>{trashCount}</small></button>
      </div>
      <ColumnResizer label="Độ rộng cột thư mục" controls="folder-panel" value={layout.folderWidth} min={layout.folderMin} max={layout.folderMax}
        onChange={folderWidth => setColumnWidths(widths => ({ ...widths, folderWidth }))} onReset={() => setColumnWidths(widths => ({ ...widths, folderWidth: DEFAULT_COLUMN_WIDTHS.folderWidth }))} />
    </aside>}

    {showNotes && <section id="notes-panel" className="notes-panel" aria-label="Danh sách ghi chú" style={{ width: layout.notesWidth, flexBasis: layout.notesWidth }}>
      <WindowDragRegion as="header" className={`list-topbar${!showFolders ? ' has-window-controls' : ''}`} aria-label="Thanh công cụ ghi chú">
        {showFolders ? <>{listHeading}{newNoteButton}</> : <><WindowControls /><div className="topbar-spacer" />{settingsButton}
          <div className="menu-anchor" data-menu-anchor>
            <IconButton label={viewport.width >= 640 ? 'Hiện thư mục' : 'Chọn thư mục'} onClick={() => viewport.width >= 640 ? setFoldersOpen(true) : setMenu(menu === 'browse' ? null : 'browse')}><PanelLeft size={20} /></IconButton>
            {menu === 'browse' && <div className="dropdown browse-dropdown" ref={menuRef} role="menu" aria-label="Chọn thư mục" onKeyDown={menuKeys}>
              <button role="menuitem" onClick={() => changeView('all')}><FileText size={16} />Tất cả ghi chú</button>
              <button role="menuitem" onClick={() => changeView('pinned')}><Pin size={16} />Đã ghim</button>
              <hr />{workspace.folders.map(f => <button role="menuitem" key={f.id} onClick={() => changeView(`folder:${f.id}`)}><Folder size={16} /><span>{f.name}</span></button>)}
              <hr /><button role="menuitem" onClick={() => changeView('trash')}><Trash2 size={16} />Thùng rác</button>
            </div>}
          </div></>}
      </WindowDragRegion>
      <div className="panel-surface notes-surface">
      {!showFolders && <div className="list-body-heading">{listHeading}{newNoteButton}</div>}
      <div className="list-search-row">
      <label className="search-field"><Search size={17} /><input ref={searchRef} value={query} onChange={event => { setQuery(event.target.value); setSelectedId(''); }} placeholder="Tìm kiếm" aria-label="Tìm ghi chú" />{query ? <button onClick={() => { setQuery(''); setSelectedId(''); searchRef.current?.focus(); }} aria-label="Xoá tìm kiếm"><X size={14} /></button> : <kbd title="Ctrl+Shift+F">⌕</kbd>}</label>
        <div className="menu-anchor" data-menu-anchor><IconButton label="Sắp xếp và chọn danh sách" onClick={() => setMenu(menu === 'sort' ? null : 'sort')}><MoreHorizontal size={22} /></IconButton>
          {menu === 'sort' && <div className="dropdown list-dropdown" ref={menuRef} role="menu" onKeyDown={menuKeys}>
            <div className="menu-heading">SẮP XẾP THEO</div>
            <button role="menuitemradio" aria-checked={sort === 'updated'} onClick={() => { setSort('updated'); setMenu(null); }}><span>Ngày chỉnh sửa</span>{sort === 'updated' && <Check size={16} />}</button>
            <button role="menuitemradio" aria-checked={sort === 'title'} onClick={() => { setSort('title'); setMenu(null); }}><span>Tên ghi chú</span>{sort === 'title' && <Check size={16} />}</button>
            <hr /><button role="menuitem" onClick={() => changeView('all')}><FileText size={16} />Tất cả ghi chú</button>
            <button role="menuitem" onClick={() => changeView('pinned')}><Pin size={16} />Đã ghim</button>
            <button role="menuitem" onClick={() => changeView('trash')}><Trash2 size={16} />Thùng rác</button>
            <hr /><button role="menuitem" onClick={() => { setMenu(null); setFolderName(''); setModal({ type: 'folder' }); }}><FolderPlus size={16} />Thêm thư mục</button>
          </div>}
        </div>
      </div>
      <div className="notes-scroll" ref={setNotesScroller}>
        {notes.length ? Array.from(groups, ([group, items]) => <section className="note-group" key={group}><h2>{group === 'Đã ghim' && <Pin size={12} />}{group}</h2>
          {items.map(note => <button className={`note-card ${selected?.id === note.id ? 'selected' : ''}`} key={note.id} aria-pressed={selected?.id === note.id} onClick={() => { setSelectedId(note.id); setMenu(null); }}>
            <div className="note-card-title"><span>{note.title.trim() || 'Ghi chú mới'}</span>{note.pinned && <Pin size={11} className="card-pin" aria-hidden="true" />}</div>
            <div className="note-card-preview"><span className="note-card-time">{new Date(note.updatedAt).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' })}</span><span>{note.plainText.replace(/\s+/g, ' ').trim() || 'Chưa có nội dung'}</span></div>
            {!view.startsWith('folder:') && <div className="note-card-folder"><Folder size={11} /><span>{workspace.folders.find(f => f.id === note.folderId)?.name}</span></div>}
          </button>)}
        </section>) : <div className="empty-list">{query ? <Search size={28} /> : view === 'trash' ? <Trash2 size={28} /> : <FileText size={28} />}<h3>{query ? 'Chưa tìm thấy ghi chú' : view === 'trash' ? 'Thùng rác đang trống' : 'Một trang mới đang chờ'}</h3><p>{query ? 'Thử một từ khác hoặc xoá tìm kiếm.' : view === 'trash' ? 'Những ghi chú đã xoá sẽ ở đây.' : 'Viết ra ý tưởng đầu tiên của bạn.'}</p>{view !== 'trash' && !query && <button className="text-button" onClick={createNote}>Tạo ghi chú <Plus size={14} /></button>}</div>}
      </div>
      </div>
      <ColumnResizer label="Độ rộng danh sách ghi chú" controls="notes-panel" value={layout.notesWidth} min={layout.notesMin} max={layout.notesMax}
        onChange={notesWidth => setColumnWidths(widths => ({ ...widths, notesWidth }))} onReset={() => setColumnWidths(widths => ({ ...widths, notesWidth: DEFAULT_COLUMN_WIDTHS.notesWidth }))} />
    </section>}

    <main className={`editor-panel${editorWidth < 420 ? ' is-narrow' : ''}`}>
      <WindowDragRegion as="header" className="document-topbar" aria-label="Thanh công cụ soạn thảo">
        <div className="document-navigation">
          {!showNotes && <WindowControls />}
          <IconButton label={focus ? 'Thoát chế độ tập trung' : 'Chế độ tập trung'} onClick={() => setFocus(!focus)}>{focus ? <Minimize2 size={19} /> : <Maximize2 size={19} />}</IconButton>
          {!showNotes && <>{newNoteButton}{settingsButton}</>}
        </div>
        <div className="document-formatting-slot" ref={setToolbarPortal} />
        <div className="document-actions">
          <span className={`save-state ${saveStatus}`} aria-live="polite" title={saveLabel}>{saveStatus === 'saved' ? <CheckCheck size={14} /> : saveStatus === 'error' ? <CircleAlert size={15} /> : <span className="saving-dot" />}<span className="sr-only">{saveLabel}</span></span>
          {selected && !selected.deletedAt && <IconButton label={selected.pinned ? 'Bỏ ghim ghi chú' : 'Ghim ghi chú'} aria-pressed={selected.pinned} onClick={() => updateNote(selected.id, { pinned: !selected.pinned })}><Pin size={18} /></IconButton>}
          <IconButton className="document-export" label="Xuất Markdown (Ctrl+Shift+E)" disabled={!selected} onClick={() => void exportNote()}><ArrowDownToLine size={19} /></IconButton>
          <div className="menu-anchor" data-menu-anchor><IconButton label="Thao tác ghi chú" disabled={!selected} onClick={() => setMenu(menu === 'note' ? null : 'note')}><MoreHorizontal size={21} /></IconButton>
            {menu === 'note' && selected && <div className="dropdown note-dropdown" ref={menuRef} role="menu" onKeyDown={menuKeys}>
              {selected.deletedAt ? <><button role="menuitem" onClick={() => { restoreNote(selected); setMenu(null); }}><RotateCcw size={16} />Khôi phục ghi chú</button><button role="menuitem" className="danger" onClick={() => { setModal({ type: 'delete', noteId: selected.id }); setMenu(null); }}><Trash2 size={16} />Xoá vĩnh viễn…</button></> : <>
                <button role="menuitem" onClick={() => { updateNote(selected.id, { pinned: !selected.pinned }); setMenu(null); }}>{selected.pinned ? <PinOff size={16} /> : <Pin size={16} />}{selected.pinned ? 'Bỏ ghim' : 'Ghim ghi chú'}</button>
                <button role="menuitem" onClick={() => { setModal({ type: 'move', noteId: selected.id }); setMenu(null); }}><FolderInput size={16} />Chuyển thư mục…</button>
                <button role="menuitem" onClick={() => void exportNote()}><ArrowDownToLine size={16} />Xuất Markdown</button>
                <hr /><button role="menuitem" className="danger" onClick={() => trashNote(selected)}><Trash2 size={16} />Chuyển vào thùng rác</button>
              </>}
            </div>}
          </div>
        </div>
      </WindowDragRegion>

      {saveStatus === 'error' && <div className="error-banner" role="alert"><CircleAlert size={17} /><span>Chưa lưu được: {saveError}. Hãy giữ cửa sổ này mở.</span><button onClick={() => void queueRef.current!.flush().catch(() => {})}>Thử lưu lại</button><button onClick={() => void backup()}>Xuất bản sao</button></div>}
      {selected ? <>
        {selected.deletedAt && <div className="trash-banner"><Trash2 size={15} /><span>Ghi chú này đang ở trong thùng rác.</span><button onClick={() => restoreNote(selected)}>Khôi phục</button><button className="danger" onClick={() => setModal({ type: 'delete', noteId: selected.id })}>Xoá vĩnh viễn</button></div>}
        <RichEditor toolbarPortal={toolbarPortal} key={selected.id} noteId={selected.id} content={selected.content} title={selected.title} editable={!selected.deletedAt}
          onTitleChange={title => updateNote(selected.id, { title })}
          onChange={(content, plainText) => updateNote(selected.id, { content, plainText })}
          meta={<><span className="editor-location"><Folder size={13} />{folderOfSelected?.name}</span><span>·</span>{new Date(selected.updatedAt).toLocaleDateString('vi-VN', { day: 'numeric', month: 'long', year: 'numeric' })}<span>·</span>{new Date(selected.updatedAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</>} />

      </> : <div className="empty-editor"><div className="empty-editor-icon"><SquarePen size={38} strokeWidth={1.2} /></div><h2>Cho ý tưởng một chỗ ở.</h2><p>Chọn một ghi chú để đọc lại,<br />hoặc bắt đầu với một trang mới.</p><Button variant="primary" onClick={createNote}><Plus size={17} />Ghi chú mới<kbd>Ctrl N</kbd></Button></div>}
    </main>

    <input type="file" ref={fileRef} accept=".json,application/json" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void importBackup(file); }} />

    {modal?.type === 'folder' && <Dialog title={modal.id ? 'Đổi tên thư mục' : 'Một thư mục mới'} onClose={() => setModal(null)}><form onSubmit={event => {
      event.preventDefault(); const name = folderName.trim(); if (!name) return;
      if (!modal.id && workspace.folders.length >= MAX_FOLDERS) { setToast({ message: 'Đã đạt giới hạn 1.000 thư mục của bản này.' }); return; }
      if (workspace.folders.some(f => f.id !== modal.id && f.name.toLocaleLowerCase('vi') === name.toLocaleLowerCase('vi'))) { setToast({ message: 'Đã có thư mục mang tên này.' }); return; }
      const id = modal.id ?? crypto.randomUUID();
      commit(current => ({ ...current, folders: modal.id ? current.folders.map(f => f.id === id ? { ...f, name } : f) : [...current.folders, { id, name }] }));
      setModal(null); setFoldersOpen(true); changeView(`folder:${id}`);
    }}><label className="input-label" htmlFor="folder-name">Tên thư mục</label><Input className="dialog-input" id="folder-name" placeholder="Ví dụ: Những điều muốn làm" value={folderName} onChange={e => setFolderName(e.target.value)} maxLength={120} required /><div className="dialog-actions"><Button variant="secondary" onClick={() => setModal(null)}>Huỷ</Button><Button variant="primary" type="submit" disabled={!folderName.trim()}>{modal.id ? 'Lưu tên' : 'Tạo thư mục'}</Button></div></form></Dialog>}

    {modal?.type === 'move' && <Dialog title="Chuyển đến thư mục" onClose={() => setModal(null)}><p className="dialog-description">Chọn một chỗ mới cho ghi chú này.</p><div className="move-options">{workspace.folders.map(f => <button key={f.id} onClick={() => { updateNote(modal.noteId, { folderId: f.id }); setModal(null); changeView(`folder:${f.id}`); setSelectedId(modal.noteId); setToast({ message: `Đã chuyển vào ${f.name}.` }); }}><Folder size={18} /><span>{f.name}</span>{workspace.notes.find(n => n.id === modal.noteId)?.folderId === f.id && <Check size={17} />}</button>)}</div></Dialog>}

    {modal?.type === 'delete' && <Dialog title="Xoá vĩnh viễn ghi chú?" onClose={() => setModal(null)}><p className="dialog-description">“{workspace.notes.find(n => n.id === modal.noteId)?.title || 'Ghi chú mới'}” sẽ bị xoá khỏi ứng dụng. Ông chỉ có thể lấy lại từ bản sao lưu đã xuất trước đó.</p><div className="dialog-actions"><Button variant="secondary" onClick={() => setModal(null)}>Giữ lại</Button><Button variant="danger" onClick={() => { commit(current => ({ ...current, notes: current.notes.filter(n => n.id !== modal.noteId) })); setModal(null); setToast({ message: 'Đã xoá vĩnh viễn ghi chú.' }); }}>Xoá vĩnh viễn</Button></div></Dialog>}

    {modal?.type === 'settings' && <Dialog title="Cài đặt" onClose={() => setModal(null)}>
      <p className="dialog-description">Không gian ghi chú của bạn <span className="version-badge">0.1.7</span></p>
      <div className="setting-row"><div><strong>Giao diện</strong><p>Chọn ánh sáng cho góc viết.</p></div><div className="theme-switch" role="group" aria-label="Giao diện">
        <ToggleButton variant="ghost" pressed={theme === 'light'} aria-label="Giao diện sáng" onClick={() => setTheme('light')}><Sun size={16} />Sáng</ToggleButton>
        <ToggleButton variant="ghost" pressed={theme === 'dark'} aria-label="Giao diện tối" onClick={() => setTheme('dark')}><Moon size={16} />Tối</ToggleButton>
      </div></div>
      <div className="setting-row zoom-setting"><div><strong>Thu phóng ứng dụng</strong><p>Áp dụng cho cả ba cột.</p></div><div className="zoom-controls" role="group" aria-label="Thu phóng ứng dụng">
        <IconButton label="Thu nhỏ giao diện (Ctrl+-)" disabled={!canZoomOut} onClick={zoomOut}><Minus size={16} /></IconButton>
        <button className="zoom-value" aria-label="Đặt lại thu phóng (Ctrl+0)" title="Đặt lại 100% (Ctrl+0)" onClick={resetZoom}>{Math.round(zoom * 100)}%</button>
        <IconButton label="Phóng to giao diện (Ctrl++)" disabled={!canZoomIn} onClick={zoomIn}><Plus size={16} /></IconButton>
      </div></div>
      <div className="setting-row column-setting"><div><strong>Độ rộng các cột</strong><p>Kéo đường chia cột. Nhấp đúp để đặt lại.</p></div><Button variant="secondary" onClick={() => setColumnWidths({ ...DEFAULT_COLUMN_WIDTHS })}>Đặt lại</Button></div>
      <div className="settings-section"><h3><HardDrive size={16} />Ghi chú của bạn</h3><p>{native ? 'Ghi chú lưu cục bộ trên máy. Không cần tài khoản hay kết nối mạng.' : 'Đây là bản dùng thử: dữ liệu lưu riêng trong trình duyệt này. Hãy xuất JSON để chuyển sang ứng dụng desktop.'}</p>{dataPath && <code className="data-path">{dataPath}</code>}
        <div className="backup-actions"><Button variant="secondary" onClick={() => void backup()}><ArrowDownToLine size={16} />Xuất bản sao lưu</Button><Button variant="secondary" disabled={importBusy} onClick={() => fileRef.current?.click()}><ArrowUpFromLine size={16} />{importBusy ? 'Đang nhập…' : 'Nhập bản sao lưu'}</Button></div><p className="fine-print">Nhập JSON sẽ thêm các bản sao mới và giữ nguyên ghi chú hiện có. Nội dung được lưu dưới dạng không mã hoá.</p>
      </div>
      <div className="settings-section"><h3><Keyboard size={16} />Một vài lối tắt</h3><dl className="shortcuts"><div><dt>Ghi chú mới</dt><dd><kbd>Ctrl</kbd><kbd>N</kbd></dd></div><div><dt>Tìm ghi chú</dt><dd><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>F</kbd></dd></div><div><dt>Xuất Markdown</dt><dd><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>E</kbd></dd></div><div><dt>Lưu ngay</dt><dd><kbd>Ctrl</kbd><kbd>S</kbd></dd></div></dl></div>
    </Dialog>}

    {notification}
  </div></WindowFrame>;
}

function menuKeys(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  items[next]?.focus();
}
