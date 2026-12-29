import { version as appVersion } from '../package.json';
import { portableBackup, restoreImages, imageData, imageKeys } from './lib/images';
import { tagPalette as palette, tagTone as tone, tagColorName as colorName, tagColor } from './lib/palette';
import { AdvancedSearch, NoteSearch } from './components/NoteSearch';
import { useNoteSelection } from './lib/use-note-selection';
import { changeLanguage, currentLanguage, t } from './lib/i18n';
import { linksTo, linkTargets } from './lib/rich-nodes';
import { ActionMenu, type Action, type Popup } from './components/ActionMenu';
import { AccentPicker, accentColor } from './components/AccentPicker';
import { pleiadesThemeDefaults, ThemeProvider } from '@pleiades/theme';
import { Button, IconButton, Input, ToggleButton } from '@pleiades/ui';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  List, ArrowLeftRight, Columns3, PanelRight, Tag as TagIcon, Tags, Pencil, ChevronDown, Copy, Link, FolderInput, PinOff,
  ArrowDownToLine, ArrowUpFromLine, Check, CheckCheck,
  CircleAlert, FileText, Folder, FolderPlus, HardDrive, Keyboard,
  Maximize2, Minimize2, Moon, MoreHorizontal, PanelLeft, Pin,
  Minus, Plus, Search, Settings2, SquarePen, Sun, Trash2, X,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { RichEditor } from './components/RichEditor';
import { WindowControls, WindowDragRegion, WindowFrame } from './components/WindowFrame';
import { describeLayout, layoutOptions, PanelPicker } from './components/PanelPicker';
import { ColumnResizer } from './components/ColumnResizer';
import { FOLDERS_BREAKPOINT, LIST_BREAKPOINT, automaticWidths, DEFAULT_COLUMN_WIDTHS, fitColumnWidths, normalizeColumnWidths, panelPositions, readPanelOrder, type ColumnWidths, type PanelOrder } from './lib/column-layout';
import { normalizeZoom, useAppZoom } from '@pleiades/desktop';
import { docToMarkdown, docToPlainText } from './lib/export';
import { conflictsWithFolder, copyContent, deleteFolder, folderDestinations, emptyWorkspace, removeLegacyRoot, type ChooseHome, MAX_FOLDERS, MAX_NOTES, MAX_SNAPSHOT_BYTES, mergeBackup, newNote, isBlankNote, noteGroup, validateWorkspace, inScope, type Filters, type SortOrder, creationTime, toggleId, updateTags, visibleNotes } from './lib/model';
import { SaveQueue } from './lib/save-queue';
import { installSmoothScroll } from './lib/smooth-scroll';
import type { Relocation } from './lib/vault';
import { type BackupInfo, exportFile, loadWorkspace, native, persist, PREFERENCES_KEY, saveBrowserSnapshot, saveWorkspace } from './lib/storage';
import { validFolderName } from './lib/folder-path';
import type { Note, SaveStatus, Tag, View, Workspace } from './types';

type Visit = { id: string; view: View; filters: Filters; query: string; sort: SortOrder; list: number; page: number };
type Modal = {type:'search'} | { type: 'deleteFolder'; id: string } | { type:'tag'; draft: Tag; targets?: Set<string>; replace?: string } | {type:'removeTag'; tag:Tag} | { type: 'recover' | 'settings' } | { type: 'folder'; id?: string; write?: boolean }
  | { type: 'export' | 'move' | 'delete'; ids: Set<string> } | null;
type Toast = { message: string; kind?: 'error' | 'warning' | 'success'; actionLabel?: string; action?: () => void };

function getPreferences(): { accent: string; theme: 'dark' | 'light'; folders: boolean; zoom: number; panelOrder: PanelOrder; columnWidths: ColumnWidths } {
  try {
    const p = JSON.parse(localStorage.getItem(PREFERENCES_KEY) || '{}');
    return { accent: accentColor(p.accent, 'light') ? p.accent : 'pleiades', theme: p.theme === 'light' || p.theme === 'dark' ? p.theme : matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', folders: p.folders !== false, zoom: normalizeZoom(p.zoom), panelOrder: readPanelOrder(p.panelOrder), columnWidths: normalizeColumnWidths(p.columnWidths) };
  } catch { return { accent: 'pleiades', theme: 'dark', folders: true, zoom: 1, panelOrder: 'folder-list-editor', columnWidths: { ...DEFAULT_COLUMN_WIDTHS } }; }
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    ref.current?.querySelector<HTMLElement>('input, select, button:not(.dialog-close)')?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (ref.current?.closest('[inert]') || event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closeRef.current(); }
      // WebKitGTK reports Shift+Tab as key "Unidentified" with code "Tab".
      if (event.key !== 'Tab' && event.code !== 'Tab') return;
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
      <IconButton className="dialog-close" label={t('Close dialog', 'Đóng hộp thoại')} onClick={onClose}><X size={19} /></IconButton>
      <h2 id="dialog-title">{title}</h2>{children}
    </div>
  </div>;
}

function DeleteFolderDialog({ workspace, id, onCancel, onConfirm }: {
  workspace: Workspace;
  id: string;
  onCancel: () => void;
  onConfirm: (destination: string, trash: boolean | 'permanent', replacement?: string) => void;
}) {
  const folder = workspace.folders.find(item => item.id === id);
  const destinations = folderDestinations(workspace, id);
  const [destination, setDestination] = useState(destinations[0]?.id ?? '');
  const [name, setName] = useState('');
  const [trash, setTrash] = useState<boolean | 'permanent'>(false);
  const permanent = trash === 'permanent';
  if (!folder) return null;
  const members = workspace.notes.filter(note => note.folderId === id);
  const active = members.filter(note => !note.deletedAt).length;
  const inTrash = members.length - active;
  const needsFolder = (permanent ? inTrash : members.length) > 0;
  const replacing = needsFolder && !destinations.length;
  const valid = !replacing || (validFolderName(name.trim()) && !conflictsWithFolder(workspace.folders, name.trim()));
  const restoreOnly = trash || !active;
  const removed = new Set(members.filter(n => !n.deletedAt).map(n => n.id));
  const affected = permanent ? workspace.notes.filter(n => !removed.has(n.id))
    .reduce((sum,n) => sum + linkTargets(n.content).filter(target => removed.has(target)).length, 0) : 0;
  return <Dialog title={t('Delete folder', 'Xoá thư mục') + ' “' + folder.name + '”?'} onClose={onCancel}>
    <div className="delete-folder">
      {active > 0 && <fieldset>
        <legend>{t(active === 1 ? 'What should happen to this note?' : `What should happen to these ${active} notes?`,
          `Xử lý ${active} ghi chú trong thư mục này thế nào?`)}</legend>
        <label><input type="radio" name="folder-action" checked={!trash} onChange={() => setTrash(false)} />
          <FolderInput size={17} />{t('Move to another folder', 'Chuyển sang thư mục khác')}</label>
        <label><input type="radio" name="folder-action" checked={trash === true} onChange={() => setTrash(true)} />
          <Trash2 size={17} />{t('Move to Trash', 'Chuyển vào thùng rác')}</label>
        <label><input type="radio" name="folder-action" checked={permanent} onChange={() => setTrash('permanent')} />
          <Trash2 size={17}/>{t('Delete permanently', 'Xoá vĩnh viễn')}</label>
      </fieldset>}
      {permanent && <p role="alert" className="danger">{t(`Permanently delete ${active} notes. ${affected} links will break. This cannot be undone.`,
        `Xoá vĩnh viễn ${active} ghi chú. ${affected} liên kết sẽ bị đứt. Không thể hoàn tác.`)}</p>}
      {needsFolder && !replacing && <label className="folder-destination">
        {restoreOnly ? t('Restore notes to', 'Khi khôi phục, đưa ghi chú vào') : t('Destination folder', 'Thư mục đích')}
        <select value={destination} onChange={event => setDestination(event.target.value)}>
          {destinations.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select>
      </label>}
      {replacing && <label className="folder-destination">
        {t('New folder for these notes and future restores', 'Thư mục mới để chuyển hoặc khôi phục ghi chú')}
        <Input value={name} maxLength={120} onChange={e => setName(e.target.value)} required />
        {name && !valid && <small>{t('Enter a valid, different name.', 'Nhập tên hợp lệ khác tên cũ.')}</small>}
      </label>}
      {!members.length && <p>{t('This folder is empty.', 'Thư mục này trống.')}</p>}
      {inTrash > 0 && <p>{t(inTrash === 1 ? 'One note already in Trash will stay there.' : `${inTrash} notes already in Trash will stay there.`,
        `${inTrash} ghi chú đã xoá vẫn ở trong thùng rác.`)}</p>}
      {native && <p>{permanent || !active
        ? t('Only empty directories are removed. Backups and shared images are kept.', 'Chỉ gỡ thư mục rỗng trên đĩa. Giữ bản sao lưu và ảnh dùng chung.')
        : t('Notes keeps empty folders on disk.', 'Ứng dụng giữ lại thư mục trống trên ổ đĩa.')}</p>}
      <div className="dialog-actions">
        <Button variant="secondary" onClick={onCancel}>{t('Cancel', 'Huỷ')}</Button>
        <Button variant="danger" disabled={!valid} onClick={() => onConfirm(destination, trash, replacing ? name.trim() : undefined)}>{permanent ? t('Delete permanently', 'Xoá vĩnh viễn') : t('Delete folder', 'Xoá thư mục')}</Button>
      </div>
    </div>
  </Dialog>;
}

export default function App() {
  const [preferences] = useState(getPreferences);
  const [theme, setTheme] = useState(preferences.theme);
  const [accent, setAccent] = useState(preferences.accent);
  const overrides = useMemo(() => {
    const color = accentColor(accent, theme);
    return { appearance: { mode: theme, workspaceGap: 8, workspaceInset: 8, panelRadius: 8, ...(color && { accent: color }) } };
  }, [theme, accent]);

  return <ThemeProvider defaults={pleiadesThemeDefaults} overrides={overrides}>
    <NotesWorkspace preferences={preferences} theme={theme} setTheme={setTheme} accent={accent} setAccent={setAccent} />
  </ThemeProvider>;
}

type Preferences = ReturnType<typeof getPreferences>;

function NotesWorkspace({ preferences, theme, setTheme, accent, setAccent }: {
  accent: string;
  setAccent: (accent: string) => void;
  preferences: Preferences;
  theme: Preferences['theme'];
  setTheme: (theme: Preferences['theme']) => void;
}) {
  const [language, setLanguage] = useState(currentLanguage);
  useEffect(() => {
    if (native) void invoke('set_language', { language }).catch(error => console.error(error));
  }, [language]);
  const [tagsOpen,setTagsOpen] = useState(true);
  const [foldersOpen, setFoldersOpen] = useState(preferences.folders);
  const [panelOrder, setPanelOrder] = useState(preferences.panelOrder);
  const [columnWidths, setColumnWidths] = useState(preferences.columnWidths);
  const [shell, setShell] = useState<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({ width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }));
  const [focus, setFocus] = useState(false);
  const [popup, setPopup] = useState<Popup | null>(null);
  const closePopup = useCallback(() => setPopup(null), []);
  const [outside, setOutside] = useState(false);
  const [offset, setOffset] = useState(0);
  const [notesScroller, setNotesScroller] = useState<HTMLDivElement | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const workspaceRef = useRef<Workspace | null>(null);
  const [loadingError, setLoadingError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>('saved');
  const [saveError, setSaveError] = useState('');
  const [selectedId, setSelectedId] = useState('');
  const [view, setView] = useState<View>('all');
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOrder>('created');
  const [filters, setFilters] = useState<Filters>({tags:[]});
  const [today, setToday] = useState(() => new Date());
  const history = useRef<{back:Visit[]; forward:Visit[]}>({back:[], forward:[]});
  const [reveal, setReveal] = useState<{id:string; list?:number; page?:number}>();
  useEffect(() => {
    let timer: number;
    const refresh = () => {
      const now = new Date();
      setToday(now);
      clearTimeout(timer);
      timer = window.setTimeout(refresh, new Date(now.getFullYear(),now.getMonth(),now.getDate()+1).getTime() - now.getTime() + 50);
    };
    refresh();
    window.addEventListener('focus',refresh);
    return () => {clearTimeout(timer); window.removeEventListener('focus',refresh);};
  }, []);
  const [menu, setMenu] = useState<'sort' | 'browse' | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [folderName, setFolderName] = useState('');
  const [toast, setToast] = useState<Toast | null>(null);
  const { zoom, ready: zoomReady, zoomIn, zoomOut, resetZoom, canZoomIn, canZoomOut } = useAppZoom({
    initialZoom: preferences.zoom,
    onError: message => setToast({ message: t(message, 'Không thể đổi mức thu phóng.') }),
  });
  const [vault, setVault] = useState<{ active: string | null; suggested: string; populated?: boolean; backup?: BackupInfo | null }>();
  const [relocation, setRelocation] = useState<(Relocation & { choose: (path: string | null) => void }) | null>(null);
  const [home, setHome] = useState<{ folders: Workspace['folders']; answer: (name?:string) => void }>();
  const chooseHome: ChooseHome = folders => new Promise((resolve,reject) => setHome({
    folders, answer: name => {
      setHome(undefined);
      if (name) resolve(name);
      else reject(Error(t('Cancelled.', 'Đã huỷ.')));
    },
  }));
  const homeDialog = home && <Dialog title={t('Choose a folder for root notes', 'Chọn nơi khôi phục ghi chú ở cấp gốc')} onClose={() => home.answer()}>
    <p>{t('Choose an existing folder or enter a new name.', 'Chọn thư mục có sẵn hoặc nhập tên mới.')}</p>
    <div className="move-options">{home.folders.map(f => <button key={f.id} onClick={() => home.answer(f.name)}>{f.name}</button>)}</div>
    <form onSubmit={e => {
      e.preventDefault();
      const name = String(new FormData(e.currentTarget).get('name')).trim();
      if (validFolderName(name)) home.answer(name);
      else setToast({message:t('Invalid folder name.', 'Tên thư mục không hợp lệ.')});
    }}>
      <Input name="name" aria-label={t('Folder name','Tên thư mục')} required maxLength={120} />
      <Button type="submit">{t('Continue', 'Tiếp tục')}</Button>
    </form>
  </Dialog>;
  const [restoreMessage, setRestoreMessage] = useState('');
  const [step, setStep] = useState(1);
  const [choosing, setChoosing] = useState(false);
  const [importBusy, setImportBusy] = useState(false);
  const writing = useRef(false);
  const [operationBusy, setOperationBusy] = useState(false);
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
    // Breakpoints refer to the window, including the floating Core border.
    // Use layout pixels so native and CSS zoom keep the same thresholds.
    const frame = shell.closest<HTMLElement>('.window-frame') ?? shell;
    const measure = () => {
      const width = frame.offsetWidth;
      const height = shell.clientHeight;
      setViewport(previous => previous.width === width && previous.height === height ? previous : { width, height });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(shell);
    observer.observe(frame);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [shell]);
  const narrow = viewport.width < LIST_BREAKPOINT;
  const browseFolders = viewport.width < FOLDERS_BREAKPOINT;
  const [listRequested, setListRequested] = useState(false);
  const listOnly = narrow && listRequested && !focus;
  useEffect(() => { if (!narrow) setListRequested(false); }, [narrow]);
  const automatic = automaticWidths(viewport.width);
  const layout = fitColumnWidths(viewport.width, columnWidths, { foldersOpen, focus });
  // Off-screen panels retain their fitted widths so closing a clamped column
  // starts at the same position it had while visible.
  const expanded = fitColumnWidths(viewport.width, columnWidths, { foldersOpen: true, focus: false });
  const listLayout = focus ? fitColumnWidths(viewport.width, columnWidths, { foldersOpen, focus: false }) : layout;
  const showFolders = layout.foldersVisible;
  const showNotes = layout.notesVisible || listOnly;
  const panels = panelPositions(panelOrder, showFolders, showNotes);

  const appearance = JSON.stringify({ language, theme, accent, folders: foldersOpen,
    zoom: zoomReady ? zoom : preferences.zoom, panelOrder, columnWidths });
  useEffect(() => {
    let cancelled = false;
    setLoadingError('');
    const load = async () => {
      if (native) {
        const status = await invoke<NonNullable<typeof vault>>('vault_status');
        if (cancelled) return;
        setVault(status);
        if (!status.active) return;
      }
      const data = await loadWorkspace(backup => {
        if (!cancelled) setVault(previous => previous && { ...previous, backup });
      }, item => new Promise((resolve, reject) => {
        if (cancelled) return reject(Error('Cancelled'));
        setRelocation({ ...item, choose: path => {
          setRelocation(null);
          if (path === null) reject(Error(t('Opening cancelled.', 'Đã huỷ mở thư viện.')));
          else resolve(path);
        } });
      }), chooseHome, appearance);
      if (cancelled) return;
      if (!data) {
        setVault({active:null, suggested:t('In this browser', 'Trong trình duyệt này')});
        return;
      }
      const next = data;
      next.notes = next.notes.map(note => ({ ...note, plainText: docToPlainText(note.content) }));
      workspaceRef.current = next; setWorkspace(next);
    };
    void load().catch(error => { if (!cancelled) setLoadingError(String(error instanceof Error ? error.message : error)); });
    return () => { cancelled = true; };
  }, [loadAttempt]);

  useEffect(() => {
    if (!workspaceRef.current) return;
    try { localStorage.setItem(PREFERENCES_KEY, appearance); } catch { /* Appearance is optional. */ }
    if (native) void invoke('save_preferences', { preferences: appearance }).catch(error => setToast({kind:'error', message:String(error)}));
  }, [appearance, !!workspace]);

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
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, []);

  const beforeClose = useCallback(async () => {
    if (writing.current) return false;
    try {
      await queueRef.current!.flush();
      return !queueRef.current!.hasPending;
    } catch {
      setToast({ message: t('Your changes could not be saved. Try saving again before closing.', 'Chưa lưu được ghi chú. Hãy thử lưu lại trước khi đóng.') });
      return false;
    }
  }, []);

  const commit = useCallback((transform: (current: Workspace) => Workspace) => {
    if (!workspaceRef.current || writing.current) return;
    const next = transform(workspaceRef.current);
    workspaceRef.current = next; setWorkspace(next); queueRef.current!.schedule(next);
  }, []);

  // Flush editor changes first. A rejected import/deletion never becomes
  // the visible state or the queue's next automatic retry.
  const transact = async (
    change: (snapshot: Workspace) => Workspace | Promise<Workspace>,
    success: (next: Workspace) => void,
    removeFolderId?: string,
    failure = t('Operation failed. ', 'Thao tác thất bại. '),
  ) => {
    if (writing.current || !workspaceRef.current) return;
    writing.current = true;
    setOperationBusy(true);
    setToast(null);
    try {
      await queueRef.current!.flush();
      const next = await change(workspaceRef.current);
      const removed = await persist(next, removeFolderId);
      workspaceRef.current = next;
      setWorkspace(next);
      success(next);
      if (!removed) setToast({ kind: 'warning', message: t(
        'Notes updated. The directory was kept on disk because it is not empty or could not be safely removed.',
        'Đã cập nhật ghi chú. Thư mục vẫn còn trên đĩa vì chưa trống hoặc không thể gỡ an toàn.') });
    } catch (error) {
      setToast({kind:'error',message: failure + (error instanceof Error ? error.message : String(error))});
    } finally {
      writing.current = false;
      setOperationBusy(false);
    }
  };

  const updateNote = useCallback((id: string, patch: Partial<Note>) => {
    commit(current => ({ ...current, notes: current.notes.map(note => note.id === id ? { ...note, ...patch, updatedAt: new Date().toISOString() } : note) }));
  }, [commit]);

  const folderNames = useMemo(()=>new Map(workspace?.folders.map(f=>[f.id,f.name])),[workspace?.folders]);
  const notes = useMemo(() => workspace ? visibleNotes(workspace, view, query, sort, filters) : [], [workspace, view, query, sort, filters, language, today]);
  const windowed = notes.length > 150;
  const height = 66;
  const rowHeight = useCallback((note: Note) => height + (note.tagIds?.length ? 23 : 0), [height]);
  const { positions, headings } = useMemo(() => {
    const positions = [0];
    const headings = new Map<number, string>();
    let last = '';
    const now = today;
    for (const [i, note] of notes.entries()) {
      const group = sort === 'title' ? note.pinned && view !== 'trash' ? t('Pinned', 'Đã ghim') : t('By title', 'Theo tên') : noteGroup(note, view, now, sort);
      if (group !== last) headings.set(i, group);
      positions.push(positions[i] + rowHeight(note) + (group !== last ? 32 : 0));
      last = group;
    }
    return { positions, headings };
  }, [notes, rowHeight, sort, view, language, today]);
  // Keep the document mounted while editing a search result, even if an edit
  // removes the search term. Explicit query/view changes reset the selection.
  const selected = workspace?.notes.find(n => n.id === selectedId && inScope(n,view,filters)) ?? notes[0];
  useEffect(() => { if (selected && selectedId !== selected.id) setSelectedId(selected.id); }, [selected, selectedId]);

  useLayoutEffect(() => {
    setOffset(0);
    if (notesScroller) notesScroller.scrollTop = 0;
  }, [query, view, sort, filters, notesScroller]);
  useLayoutEffect(() => {
    if (!reveal) return;
    const i = notes.findIndex(n=>n.id===reveal.id);
    if (notesScroller && i >= 0) {
      const row = notesScroller.querySelectorAll<HTMLElement>('.note-row')[i];
      const top = windowed ? positions[i] : (row?.getBoundingClientRect().top ?? 0) -
        notesScroller.getBoundingClientRect().top + notesScroller.scrollTop;
      const y = reveal.list ?? Math.max(0, top - notesScroller.clientHeight/3);
      notesScroller.scrollTop = y;
      setOffset(notesScroller.scrollTop);
    }
    const page = shell?.querySelector<HTMLElement>('.editor-page-scroll');
    if (page) page.scrollTop = reveal.page ?? 0;
    setReveal(undefined);
  }, [reveal, notes, positions, notesScroller, windowed, shell]);

  const loaded = !!workspace;
  useEffect(() => {
    if (!native || !loaded || choosing) return;
    let active = true;
    let busy = false;
    const check = async () => {
      if (busy || document.hidden) return;
      busy = true;
      try { const changed = await invoke<boolean>('external_changes'); if (active) setOutside(changed); }
      catch { if (active) setOutside(true); }
      finally { busy = false; }
    };
    const timer = setInterval(check, 15000);
    window.addEventListener('focus', check);
    return () => { active = false; clearInterval(timer); window.removeEventListener('focus', check); };
  }, [loaded, choosing]);

  const selection = useNoteSelection(notes, selected, setSelectedId);
  const { multiple, targets, ids } = selection;
  const clearSelection = selection.clear;
  const changeView = (next: View, options: Filters = {tags:[]}, term = '') => {
    setListRequested(narrow); clearSelection(); setView(next); setFilters(options);
    setQuery(term); setSelectedId(''); setMenu(null);
  };
  const toggleTag = (id: string) => {
    const tags = toggleId(filters.tags, id);
    changeView(view === 'untagged' || !filters.tags.length ? 'all' : view, {...filters,tags}, query);
  };
  const visit = (): Visit => ({
    id:selected?.id ?? '',view,filters,query,sort,list:notesScroller?.scrollTop ?? 0,
    page:shell?.querySelector<HTMLElement>('.editor-page-scroll')?.scrollTop ?? 0,
  });
  const navigate = (id: string, saved?: Visit) => {
    const target = workspaceRef.current?.notes.find(n=>n.id===id);
    if (!target) {
      setToast({kind:'warning',message:t('Linked note is unavailable.','Ghi chú liên kết không còn khả dụng.')});
      return;
    }
    if (!saved && selected?.id !== id) {
      const stack = history.current;
      stack.back.push(visit());
      if (stack.back.length > 100) stack.back.shift();
      stack.forward = [];
    }
    if (saved && saved.filters.tags.every(id=>workspaceRef.current?.tags?.some(tag=>tag.id===id)) &&
        inScope(target,saved.view,saved.filters)) {
      changeView(saved.view,saved.filters,saved.query);
      setSort(saved.sort);
    } else changeView(target.deletedAt ? 'trash' : `folder:${target.folderId}`);
    setSelectedId(id); setListRequested(false); setReveal({id,list:saved?.list,page:saved?.page});
  };
  const travel = (direction:'back'|'forward') => {
    const stack = history.current;
    let dest: Visit | undefined;
    while ((dest = stack[direction].pop())) {
      if (!workspace?.notes.some(n=>n.id===dest!.id)) continue;
      stack[direction === 'back' ? 'forward':'back'].push(visit());
      navigate(dest.id,dest);
      break;
    }
  };
  useEffect(() => { if (!showNotes) clearSelection(); }, [showNotes, clearSelection]);

  const startWriting = useCallback(() => {
    setListRequested(false);
    clearSelection();
    setMenu(null);
    setQuery('');
    requestAnimationFrame(() => document.querySelector<HTMLElement>('.editor-title')?.focus());
  }, [clearSelection]);

  const createInFolder = useCallback((target?: string, copies?: Note[]) => {
    const current = workspaceRef.current;
    if (!current) return;
    if (current.notes.length + (copies?.length ?? 1) > MAX_NOTES) { setToast({ message: t('You have reached 20,000 notes. Export a backup and clear some items from Trash.', 'Đã đạt giới hạn 20.000 ghi chú. Hãy xuất bản sao lưu và dọn bớt thùng rác.') }); return; }
    const folderId = target ?? (view.startsWith('folder:') ? view.slice(7) : '');
    if (!copies && (!folderId || !current.folders.some(f => f.id === folderId) || view === 'trash')) return;
    const added = copies ? copies.map(copy => ({
      ...newNote(copy.folderId),
      title: (copy.title || t('New note', 'Ghi chú mới')).slice(0, 983) + t(' (copy)', ' (bản sao)'),
      content: copy.content, plainText: copy.plainText, tagIds: copy.tagIds,
    })) : [newNote(folderId)];
    if (copies) {
      const mapping = new Map(copies.map((copy,i) => [copy.id, added[i].id]));
      added.forEach((note,i) => { note.content = copyContent(copies[i], mapping); });
    }
    if (!copies && !target && filters.tags.length) added[0].tagIds = [...filters.tags];
    const next = { ...current, notes: [...added, ...current.notes] };
    if (copies && new TextEncoder().encode(JSON.stringify(next)).length > MAX_SNAPSHOT_BYTES) {
      setToast({ message: t('Duplicating these notes would exceed 64 MiB.', 'Nhân bản các ghi chú này sẽ vượt giới hạn 64 MiB.') });
      return;
    }
    commit(() => next);
    setSelectedId(added[0].id);
    setFilters({tags:target ? [] : filters.tags});
    if (target) setView(`folder:${target}`);
    else if (!view.startsWith('folder:') && !view.startsWith('tag:') && view !== 'untagged') setView('all');
    startWriting();
  }, [commit, view, filters, startWriting]);
  const createNote = useCallback(() => {
    if (view === 'trash') return;
    if (!workspaceRef.current?.folders.length) {
      setMenu(null); setFolderName(''); setModal({type:'folder', write:true});
      return;
    }
    if (!view.startsWith('folder:') || filters.tags.length) {
      setFocus(false); setFoldersOpen(true); setMenu(browseFolders ? 'browse' : null);
      setToast({message:t('Open a folder to create a note.', 'Mở một thư mục để tạo ghi chú.')});
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-folder-target]')?.focus());
      return;
    }
    if (selected && !selected.deletedAt && isBlankNote(selected)) startWriting();
    else createInFolder();
  }, [selected, createInFolder, startWriting, view, filters.tags.length, browseFolders]);

  const backup = useCallback(async () => {
    const current = workspaceRef.current;
    if (!current) return;
    try {
      const name = `Notes-${new Date().toISOString().slice(0, 10)}`;
      if (await exportFile(name, await portableBackup(current), 'json')) setToast({kind:'success', message: t('Backup exported, including notes in Trash.', 'Đã xuất bản sao lưu, bao gồm cả ghi chú trong thùng rác.') });
    } catch (error) { setToast({ message: `${t('Could not export backup', 'Không xuất được bản sao lưu')}: ${String(error)}` }); }
  }, []);

  const exportNote = useCallback(async (items: Note[], kind: 'json' | 'text' | 'markdown') => {
    if (!workspace) return;
    setModal(null);
    const folders = new Set(items.map(item => item.folderId));
    const tags = workspace.tags?.filter(tag => items.some(n=>n.tagIds?.includes(tag.id)));
    try {
      const subset:Workspace = {version:1, tags, folders:workspace.folders.filter(f=>folders.has(f.id)), notes:items};
      let content = kind === 'json'
        ? await portableBackup(subset)
        : items.map(note => kind === 'text' ? [note.title, docToPlainText(note.content)].join('\n\n')
          : docToMarkdown(note.title, note.content)).join('\n\n---\n\n');
      const name = items.length > 1 ? 'Notes-selection' : items[0].title || t('New note', 'Ghi chú mới');
      if (kind === 'markdown') {
        for(const key of imageKeys(subset)) content=content.replaceAll('](.notes/assets/'+key+' ', ']('+await imageData(key)+' ');
      }
      if (await exportFile(name, content, kind)) setToast({kind:'success', message: items.length > 1
        ? t('Notes exported.', 'Đã xuất các ghi chú.') : t('Note exported.', 'Đã xuất ghi chú.') });
    } catch (error) { setToast({ message: `${t('Could not export note', 'Không xuất được ghi chú')}: ${String(error)}` }); }
  }, [workspace]);

  useEffect(() => {
    const hotkeys = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (writing.current || modal || popup || !workspaceRef.current) {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'p') event.preventDefault();
        return;
      }
      if (event.altKey && !event.ctrlKey && !event.metaKey && ['ArrowLeft','ArrowRight'].includes(event.key)) {
        event.preventDefault();
        travel(event.key === 'ArrowLeft' ? 'back' : 'forward');
        return;
      }
      const mod = event.ctrlKey || event.metaKey;
      if (!mod) { if (event.key === 'Escape') { setMenu(null); clearSelection(); setFocus(false); setListRequested(false); } return; }
      if (event.key.toLowerCase() === 'n' && !event.shiftKey && !event.altKey) { event.preventDefault(); createNote(); }
      if (event.key.toLowerCase() === 'p' && !event.altKey) {
        event.preventDefault(); setFocus(false); setMenu(null);
        if (event.shiftKey) setModal({type:'search'});
        else requestAnimationFrame(() => searchRef.current?.focus());
      }
      if (event.key.toLowerCase() === 's') { event.preventDefault(); void queueRef.current!.flush().catch(() => {}); }
      if (event.key.toLowerCase() === 'e' && event.shiftKey) { event.preventDefault(); if (selected) setModal({ type: 'export', ids }); }
      if (event.key === '\\') { event.preventDefault(); if (browseFolders) setMenu(current => current === 'browse' ? null : 'browse'); else setFoldersOpen(open => !open); }
    };
    document.addEventListener('keydown', hotkeys);
    return () => document.removeEventListener('keydown', hotkeys);
  }, [createNote, selected, modal, popup, ids, clearSelection, browseFolders, travel]);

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
  }, [menu, shell, viewport, layout.folderWidth, layout.notesWidth, zoom, panelOrder]);

  const patchNotes = (keys: Set<string>, patch: Partial<Pick<Note, 'pinned' | 'folderId' | 'deletedAt'>>,
    success: (next: Workspace) => void = () => {}) =>
    transact(current => ({ ...current, notes: current.notes.map(note =>
      keys.has(note.id) ? { ...note, ...patch } : note) }), success);

  const restoreNotes = (keys: Set<string>) => patchNotes(keys, { deletedAt: null }, next => {
    const restored = next.notes.filter(n => keys.has(n.id));
    const target = restored[0];
    if (target) {
      changeView(restored.every(n=>n.folderId===target.folderId) ? `folder:${target.folderId}` : 'all');
      setSelectedId(target.id);
      setListRequested(false);
      setReveal({id:target.id});
    }
    setToast({kind:'success', message: keys.size > 1 ? t('Notes restored.', 'Đã khôi phục các ghi chú.') : t('Note restored.', 'Đã khôi phục ghi chú.') });
  });

  const trashNotes = (keys: Set<string>) => patchNotes(keys, { deletedAt: new Date().toISOString() }, () => {
    clearSelection();
    setToast({
      kind:'success',
      message: keys.size > 1 ? t(`${keys.size} notes moved to Trash.`, `Đã chuyển ${keys.size} ghi chú vào thùng rác.`)
        : t('Note moved to Trash.', 'Đã chuyển ghi chú vào thùng rác.'),
      actionLabel: t('Undo', 'Hoàn tác'),
      action: () => void patchNotes(keys,{deletedAt:null}, () => {
        clearSelection(); setSelectedId([...keys][0]); setToast(null);
      }),
    });
  });

  const importBackup = async (file: File) => {
    setImportBusy(true);
    let count = 0;
    let external = 0;
    await transact(async current => {
      if (file.size > MAX_SNAPSHOT_BYTES) throw new Error(t('Backup exceeds the 64 MiB import limit.', 'Bản sao lưu lớn hơn giới hạn nhập 64 MiB.'));
      const imported = await removeLegacyRoot(JSON.parse(await file.text()), chooseHome, false);
      imported.notes = imported.notes.map(note => ({ ...note, plainText: docToPlainText(note.content) }));
      count = imported.notes.length;
      const included = new Set(imported.notes.map(n=>n.id));
      external = imported.notes.reduce((sum,n)=>sum + linkTargets(n.content).filter(id=>!included.has(id)).length,0);
      const next = validateWorkspace(mergeBackup(current, imported));
      if (new TextEncoder().encode(JSON.stringify(next)).length > MAX_SNAPSHOT_BYTES) throw new Error(t('Importing this backup would exceed 64 MiB.', 'Tổng dữ liệu sau khi nhập vượt giới hạn 64 MiB.'));
      await restoreImages(imported);
      return next;
    }, () => {
      changeView('all'); setModal(null);
      setToast({kind:external ? 'warning' : 'success', message:
        t(`Imported ${count} ${count === 1 ? 'note' : 'notes'} as copies.`, `Đã nhập ${count} ghi chú thành các bản sao mới.`) +
        (external ? t(` ${external} links outside the backup are unresolved.`, ` ${external} liên kết ngoài bản sao chưa có đích.`) : '') });
    }, undefined, t('Could not import backup: ', 'Không nhập được: '));
    setImportBusy(false);
    if (fileRef.current) fileRef.current.value = '';
  };

  const openSettings = () => {
    setMenu(null);
    setModal({ type: 'settings' });
  };

  const notification = toast && <div className="toast" data-kind={toast.kind} role={toast.kind === 'error' ? 'alert' : 'status'}>{toast.kind === 'success' ? <Check size={17} /> : <CircleAlert size={17} />}<span>{toast.message}</span>{toast.action && <button className="toast-action" onClick={toast.action}>{toast.actionLabel}</button>}<button className="toast-close" aria-label={t('Dismiss notification', 'Đóng thông báo')} onClick={() => setToast(null)}><X size={15} /></button></div>;
  const onWindowError = (message: string) => setToast({kind:'error', message });

  const languagePicker = <div className="theme-switch" role="group" aria-label={t('Language', 'Ngôn ngữ')}>
    {(['en', 'vi'] as const).map(code => <ToggleButton key={code} variant="ghost" lang={code} pressed={language === code}
      onClick={() => { changeLanguage(code); setLanguage(code); }}>{code === 'en' ? 'English' : 'Tiếng Việt'}</ToggleButton>)}
  </div>;

  const chooseVault = async (suggested: boolean, reload = false, existing = true) => {
    if (choosing || importBusy) return;
    setChoosing(true);
    try {
      await queueRef.current!.flush();
      if (!native) saveBrowserSnapshot(emptyWorkspace());
      if (!native || reload || await invoke<boolean>('choose_vault', { suggested, existing })) {
        if (workspace) window.location.reload();
        else {
          setLoadingError('');
          setVault(undefined);
          setLoadAttempt(n => n + 1);
        }
      }
    } catch (error) {
      setToast({ message: String(error) });
    } finally { setChoosing(false); }
  };

  const restoreCopy = async () => {
    setChoosing(true);
    setRestoreMessage('');
    try {
      const path = await invoke<string | null>('restore_backup');
      if (path) setRestoreMessage(t(
        `Restored to ${path}. Open its vault folder to inspect the copy. Your current library is unchanged.`,
        `Đã khôi phục tại ${path}. Mở thư mục vault bên trong để kiểm tra. Thư viện hiện tại vẫn nguyên vẹn.`,
      ));
    } catch (error) { setRestoreMessage(String(error)); }
    finally { setChoosing(false); }
  };

  const safetyCopy = vault?.backup && <details>
    <summary>{t('Snapshot before upgrade', 'Bản sao trước nâng cấp')} · {(vault.backup.bytes / 1048576).toFixed(2)} MiB</summary>
    <code className="data-path">{vault.backup.path}</code>
    <p>{t('Choose a destination to create a separate copy. Later edits are not included.', 'Chọn nơi tạo bản riêng. Bản này không chứa các thay đổi sau khi sao lưu.')}</p>
    <Button disabled={choosing || importBusy} onClick={() => void restoreCopy()}>{t('Restore a copy…', 'Khôi phục bản sao…')}</Button>
    {restoreMessage && <p role="status" className="data-path">{restoreMessage}</p>}
  </details>;

  const themePicker = <>
      <div className="setting-row"><div><strong>{t('Appearance', 'Giao diện')}</strong><p>{t('Choose a light or dark theme.', 'Chọn ánh sáng cho góc viết.')}</p></div><div className="theme-switch" role="group" aria-label={t('Appearance', 'Giao diện')}>
        <ToggleButton variant="ghost" pressed={theme === 'light'} aria-label={t('Light theme', 'Giao diện sáng')} onClick={() => setTheme('light')}><Sun size={16} />{t('Light', 'Sáng')}</ToggleButton>
        <ToggleButton variant="ghost" pressed={theme === 'dark'} aria-label={t('Dark theme', 'Giao diện tối')} onClick={() => setTheme('dark')}><Moon size={16} />{t('Dark', 'Tối')}</ToggleButton>
      </div></div>
      <AccentPicker value={accent} onChange={setAccent} theme={theme} />
  </>;
  const logo = <img className="notes-logo" width="72" height="72" src="/icon.svg" alt="" />;
  if (!workspace) return <WindowFrame onError={onWindowError} beforeClose={beforeClose} fallbackTitlebar>
    <div className="startup-screen">
      {loadingError ? <section className="setup-panel">
        {logo}<h1>{t('Could not open your notes.', 'Không mở được dữ liệu ghi chú.')}</h1>
        <pre role="alert">{loadingError}</pre>
        {safetyCopy}
        <div className="dialog-actions">
          <Button disabled={choosing} onClick={() => setLoadAttempt(n => n + 1)}>{t('Retry', 'Thử lại')}</Button>
          {native && <Button disabled={choosing} onClick={() => void chooseVault(false)}>{t('Choose another folder…', 'Chọn thư mục khác…')}</Button>}
        </div>
      </section> : vault && !vault.active ? <section className="setup-panel" aria-labelledby="setup-title">
        <div className="setup-progress" aria-label={t('Step ', 'Bước ') + step + '/3'}>{[1,2,3].map(n => <span key={n} data-active={n<=step} />)}</div>
        {step === 1 ? <>
          {logo}<h1 id="setup-title">{t('Welcome to Notes', 'Chào mừng đến với Notes')}</h1>
          <p>{t('Write offline and keep your notes in Markdown folders on this device.', 'Viết ngoại tuyến và lưu ghi chú dưới dạng Markdown trong thư mục trên máy.')}</p>
          {languagePicker}
        </> : step === 2 ? <>
          <h1 id="setup-title">{t('Make Notes yours', 'Cá nhân hoá Notes')}</h1>
          <div className="setup-preview"><FileText size={21}/><strong>{t('My notes', 'Ghi chú của tôi')}</strong><Check size={18}/></div>
          <div className="setup-options">{themePicker}</div>
        </> : <>
          <HardDrive size={34} />
          <h1 id="setup-title">{t('Choose your notes folder', 'Chọn thư mục ghi chú')}</h1>
          <code className="data-path">{native ? vault.suggested : t('In this browser','Trong trình duyệt này')}</code>
          {native && <p>{vault.populated ?
            t('This folder contains data. Open the existing library or choose an empty folder.', 'Thư mục này đã có dữ liệu. Hãy mở kho đó hoặc chọn thư mục trống.') :
            t('Only Markdown files inside subfolders appear in Notes. Opening an older library creates a verified backup before upgrading it.', 'Notes chỉ hiển thị tệp Markdown trong thư mục con. Khi mở kho cũ, Notes sẽ sao lưu và kiểm tra bản sao rồi mới nâng cấp.')}</p>}
          {native && <div className="setup-alternatives">
            <Button disabled={choosing} onClick={() => void chooseVault(false, false, false)}>{t('Choose another folder…', 'Chọn thư mục khác…')}</Button>
            <Button disabled={choosing} onClick={() => void chooseVault(false)}>{t('Open existing library…', 'Mở kho đã có…')}</Button>
          </div>}
        </>}
        <div className="dialog-actions">
          {step > 1 && <Button disabled={choosing} variant="secondary" onClick={() => setStep(step - 1)}>{t('Back', 'Quay lại')}</Button>}
          {step < 3 ? <Button variant="primary" onClick={() => setStep(step + 1)}>{t('Continue', 'Tiếp tục')}</Button> :
            <Button disabled={choosing} variant="primary" onClick={() => void chooseVault(true, false, !!vault.populated)}>
              {vault.populated ? t('Open this library','Mở kho này') : native ? t('Use default folder', 'Dùng thư mục mặc định') : t('Start writing','Bắt đầu viết')}
            </Button>}
        </div>
      </section> : <>{logo}<p className="muted">{t('Opening notes…', 'Đang mở ghi chú…')}</p></>}
    </div>{notification}{homeDialog}
    {relocation && <Dialog title={t('Moved a Markdown file?', 'Đã di chuyển tệp Markdown?')} onClose={() => relocation.choose(null)}>
      <p className="data-path">{relocation.previous}</p>
      <p>{t('Choose the identical file to preserve links, tags and dates. Only choose a new file if the old note was deleted.',
        'Chọn tệp có cùng nội dung để giữ liên kết, thẻ và ngày tạo. Chỉ chọn tệp mới nếu ghi chú cũ đã bị xoá.')}</p>
      <div className="move-options">{relocation.choices.map(path =>
        <button key={path} onClick={() => relocation.choose(path)}><FileText size={16}/>{path}</button>)}</div>
      <div className="dialog-actions">
        <Button onClick={() => relocation.choose(null)}>{t('Cancel','Huỷ')}</Button>
        <Button variant="secondary" onClick={() => relocation.choose('')}>{t('Treat as new files', 'Coi là tệp mới')}</Button>
      </div>
    </Dialog>}
  </WindowFrame>;

  const openActions = (event: React.MouseEvent<HTMLElement>, label: string, items: Action[]) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu(null);
    const trigger = event.type === 'contextmenu'
      ? (event.target as Element).closest<HTMLElement>('button, [contenteditable]') ?? event.currentTarget
      : event.currentTarget;
    const bounds = trigger.getBoundingClientRect();
    const pointer = event.type === 'contextmenu' && (event.clientX || event.clientY);
    setPopup({ label, items, trigger, x: pointer ? event.clientX : bounds.left, y: pointer ? event.clientY : bounds.bottom });
  };
  const addFolder = () => { setFolderName(''); setModal({ type: 'folder' }); };
  const chooseLayout = (order: PanelOrder) => {
    setPanelOrder(order);
    setFoldersOpen(true);
    setFocus(false);
  };
  const commonActions: Action[] = [
    { label: t('New note', 'Ghi chú mới'), disabled: view === 'trash', run: createNote },
    { label: t('Add folder', 'Thêm thư mục'), run: addFolder },
    { label: t('Advanced search','Tìm kiếm nâng cao'), shortcut:'Ctrl Shift P', run:()=>setModal({type:'search'}) },
    { label: t('Search notes', 'Tìm ghi chú'), shortcut:'Ctrl P', run: () => { setFocus(false); searchRef.current?.focus(); } },
    { label: focus ? t('Exit focus mode', 'Thoát chế độ tập trung') : t('Focus mode', 'Chế độ tập trung'), run: () => setFocus(!focus) },
    { label: t('Panel layout', 'Bố cục các cột'), icon: Columns3, children: layoutOptions.map(order => ({
      label: describeLayout(order), checked: order === panelOrder, run: () => chooseLayout(order),
    })) },
    { label: t('Settings and backups', 'Cài đặt và sao lưu'), run: openSettings },
  ];
  const listActions: Action[] = [
    { label: t('Sort by date created','Sắp xếp theo ngày tạo'), run: () => setSort('created') },
    { label: t('Sort by date modified', 'Sắp xếp theo ngày chỉnh sửa'), run: () => setSort('updated') },
    { label: t('Sort by title', 'Sắp xếp theo tên'), run: () => setSort('title') },
    ...commonActions,
  ];
  const folderActions = (folder: Workspace['folders'][number]): Action[] => [
    { label: t('Open folder', 'Mở thư mục'), run: () => changeView(`folder:${folder.id}`) },
    { label: t('New note here', 'Ghi chú mới ở đây'), disabled: view === 'trash', run: () => createInFolder(folder.id) },
    {
      label: t('Rename folder', 'Đổi tên thư mục'), run: () => { setFolderName(folder.name); setModal({ type: 'folder', id: folder.id }); },
    },
    { label: t('Add folder', 'Thêm thư mục'), run: addFolder },
    {
      label: t('Delete folder', 'Xoá thư mục'), icon: Trash2, danger: true, group: true,
      run: () => setModal({ type: 'deleteFolder', id: folder.id }),
    },
  ];
  const tags = workspace.tags ?? [];
  const tagsById = new Map(tags.map(tag => [tag.id, tag]));
  const editTag = (tag?: Tag, targets?: Set<string>, replace?: string) => {
    setModal({ type: 'tag', draft: tag ?? { id: '', name: '', ...tagColor(tags.length % palette.length) }, targets, replace });
  };

  // Removing an assignment never deletes the tag, or changes unrelated notes.
  const changeTags = (keys: Set<string>, remove?: string, add?: string) => {
    void transact(data => ({ ...data, notes: updateTags(data.notes, keys, remove, add) }), () => {});
  };
  const manageTag = (tag: Tag): Action[] => [
    { label: t('Rename or recolor', 'Đổi tên hoặc màu'), icon: Pencil, run: () => editTag(tag) },
    { label: t('Delete tag', 'Xoá thẻ'), icon: Trash2, danger: true, run: () => setModal({ type: 'removeTag', tag }) },
  ];
  const tagActions = (tag: Tag): Action[] => [
    ...(!selected?.deletedAt && selected ? [
      { label: t('Assign to selection', 'Gắn vào ghi chú đã chọn'), icon: Tags,
        disabled: targets.every(n => n.tagIds?.includes(tag.id)), run: () => changeTags(ids, undefined, tag.id) },
      { label: t('Remove from selection', 'Gỡ khỏi ghi chú đã chọn'), icon: X,
        disabled: !targets.some(n => n.tagIds?.includes(tag.id)), run: () => changeTags(ids, tag.id) },
    ] : []),
    ...manageTag(tag),
  ];
  const replacements = (tag: Tag, note: Note, includeAssigned = false): Action[] => {
    const keys = new Set([note.id]);
    return [
      ...tags.filter(other => other.id !== tag.id && (includeAssigned || !note.tagIds?.includes(other.id))).map(other => ({
        label: other.name, color: tone(other.shade ?? other.color), checked: note.tagIds?.includes(other.id),
        run: () => changeTags(keys, tag.id, other.id),
      })),
      { label: t('New tag…', 'Thẻ mới…'), group: true, icon: Plus, run: () => editTag(undefined, keys, tag.id) },
    ];
  };
  const attachedTagActions = (tag: Tag, note: Note): Action[] => {
    const keys = new Set([note.id]);
    return [
      { label: t('Show tagged notes', 'Xem ghi chú cùng thẻ'), icon: Tags, run: () => changeView('all',{tags:[tag.id]}) },
      { label: t('Replace tag', 'Đổi sang thẻ khác'), icon: ArrowLeftRight, children: replacements(tag, note, true) },
      { label: t('Remove from note', 'Gỡ khỏi ghi chú'), icon: X, run: () => changeTags(keys, tag.id) },
      ...manageTag(tag),
    ];
  };
  const assignTags = (keys: Set<string>): Action[] => {
    const items = workspace.notes.filter(note => keys.has(note.id));
    return [
      ...tags.map(tag => {
        const checked = items.every(note => note.tagIds?.includes(tag.id));
        return { label: tag.name, color: tone(tag.shade ?? tag.color), checked,
          run: () => checked ? changeTags(keys, tag.id) : changeTags(keys, undefined, tag.id) };
      }),
      { label: t('New tag…', 'Thẻ mới…'), icon: Plus, group: true, run: () => editTag(undefined, keys) },
      ...(tags.length ? [{
        label: t('Manage tags', 'Quản lý thẻ'), icon: Pencil,
        children: tags.map(tag => ({ label: tag.name, color: tone(tag.shade ?? tag.color), children: manageTag(tag) })),
      }] : []),
    ];
  };
  const tagButton = (tag: Tag, note: Note, onCard = false) => (
    <button key={tag.id} className={onCard ? 'card-tag' : undefined} title={tag.name} style={{ '--tag-color': tone(tag.shade ?? tag.color) } as CSSProperties}
      disabled={onCard && !!note.deletedAt} aria-haspopup={note.deletedAt ? undefined : 'menu'}
      onClick={e => note.deletedAt
        ? changeView('all',{tags:[tag.id]})
        : openActions(e, t('Replace tag', 'Đổi sang thẻ khác') + ' · ' + tag.name, replacements(tag, note))}
      onContextMenu={e => openActions(e, tag.name, note.deletedAt ? manageTag(tag) : attachedTagActions(tag, note))}>
      {tag.name}
    </button>
  );
  const cardTags = (note: Note) => {
    const assigned = note.tagIds ?? [];
    const limit = listLayout.notesWidth < 265 ? 1 : 2;
    const keys = new Set([note.id]);
    const label = t('Tags for', 'Thẻ của') + ' ' + (note.title || t('New note', 'Ghi chú mới'));
    const open = (e: React.MouseEvent<HTMLElement>) => openActions(e, label, assignTags(keys));
    return <>
      {!!assigned.length && <div className="card-tags">
        {assigned.slice(0, limit).map(id => tagButton(tagsById.get(id)!, note, true))}
        {assigned.length > limit && <button className="tag-overflow" title={assigned.slice(limit).map(id => tagsById.get(id)?.name).join(', ')}
          aria-label={t('All assigned tags', 'Tất cả thẻ đã gắn')}
          onClick={event => openActions(event, label, assigned.map(id => {
            const tag = tagsById.get(id)!;
            return { label: tag.name, color: tone(tag.shade ?? tag.color), children: note.deletedAt ? undefined : attachedTagActions(tag, note), disabled: !!note.deletedAt };
          }))}>+{assigned.length-limit}</button>}
      </div>}
      {!note.deletedAt && <button aria-label={label} className="card-add-tag" title={t('Assign or create a tag', 'Gắn hoặc tạo thẻ')}
        aria-haspopup="menu" onClick={open} onContextMenu={open}><TagIcon size={13}/><Plus size={10}/></button>}
    </>;
  };
  const rename = (id:string) => {
    clearSelection(); setSelectedId(id); setListRequested(false); setReveal({id});
    requestAnimationFrame(()=>{
      const field = document.querySelector<HTMLElement>('.editor-title');
      if (field) { field.focus(); window.getSelection()?.selectAllChildren(field); }
    });
  };
  const allPinned = targets.every(note => note.pinned);
  const countLabel = t(`${ids.size} selected`, `Đã chọn ${ids.size}`);
  const moveNotes = (keys:Set<string>, first:string, folder:Workspace['folders'][number]) => {
    void patchNotes(keys, { folderId: folder.id }, () => {
    setModal(null); changeView(`folder:${folder.id}`); setSelectedId(first);
    setToast({kind:'success', message: t('Moved to', 'Đã chuyển vào')+' '+folder.name+'.' });
    });
  };
  const noteActions = (note: Note, context: boolean): Action[] => {
    const group = multiple && ids.has(note.id);
    const items = group ? targets : [note];
    const keys = group ? ids : new Set([note.id]);
    const saveCopy = { icon:ArrowDownToLine, group:true, label: group ? t('Export selected notes…', 'Xuất các ghi chú đã chọn…') : t('Export note…', 'Xuất ghi chú…'),
      children: context ? [
        {label:'Markdown (.md)',run:()=>exportNote(items,'markdown')},
        {label:t('Plain text (.txt)','Văn bản thuần (.txt)'),run:()=>exportNote(items,'text')},
        {label:'JSON (.json)',run:()=>exportNote(items,'json')},
      ] : undefined,
      run: () => setModal({ type: 'export', ids: keys }) };
    if (note.deletedAt) return [
      { label: group ? t('Restore notes', 'Khôi phục các ghi chú') : t('Restore note', 'Khôi phục ghi chú'), run: () => restoreNotes(keys) },
      saveCopy,
      { label: t('Delete permanently…', 'Xoá vĩnh viễn…'), danger: true, run: () => setModal({ type: 'delete', ids: keys }) },
    ];
    const actions: Action[] = [];
    if (!group) actions.push({ icon:FileText, label: t('Open note', 'Mở ghi chú'), run: () => { clearSelection(); setSelectedId(note.id); setListRequested(false); setReveal({id:note.id}); } });
    if (items.some(n => !n.pinned)) actions.push({
      icon:Pin, label: group ? t('Pin notes', 'Ghim các ghi chú') : t('Pin note', 'Ghim ghi chú'), run: () => patchNotes(keys, { pinned: true }),
    });
    if (items.some(n => n.pinned)) actions.push({ icon:PinOff, label: t('Unpin', 'Bỏ ghim'), run: () => patchNotes(keys, { pinned: false }) });
    return [
      ...actions,
      { icon:Tags, label:t('Assign tags','Gắn thẻ'), children:assignTags(keys) },
      { icon:FolderInput, label: t('Move to folder…', 'Chuyển thư mục…'), children:context ? workspace.folders.map(f=>({
        label:f.name,icon:Folder,checked:items.every(n=>n.folderId===f.id),
        run:()=>moveNotes(keys,items[0].id,f),
      })):undefined, run: () => setModal({ type: 'move', ids: keys }) },
      ...(!group ? [
        {icon:Pencil, group:true, label:t('Rename','Đổi tên'), shortcut:'F2', run:()=>rename(note.id)},
        {icon:Link, label:t('Copy note link','Sao chép liên kết'), run:async()=>{
          try { await navigator.clipboard.writeText('#note-'+encodeURIComponent(note.id)); }
          catch { onWindowError(t('Clipboard unavailable','Không truy cập được khay nhớ tạm')); }
        }},
      ] : []),
      { icon:Copy, label: t('Duplicate', 'Nhân bản'), run: () => createInFolder(group ? undefined : note.folderId, items) },
      saveCopy,
      { icon:Trash2, label: t('Move to Trash', 'Chuyển vào thùng rác'), danger: true, run: () => trashNotes(keys) },
    ];
  };
  const showNoteMenu = (event: React.MouseEvent<HTMLElement>, note: Note) => {
    const group = multiple && ids.has(note.id);
    if (!group) clearSelection();
    openActions(event, group ? countLabel : note.title || t('New note', 'Ghi chú mới'), noteActions(note,event.type==='contextmenu'));
  };
  const modalNotes = modal && 'ids' in modal ? workspace.notes.filter(n => modal.ids.has(n.id)) : [];
  const exporting = modal?.type === 'export' && modalNotes.length ? modalNotes : null;
  const liveCount = workspace.notes.filter(n => !n.deletedAt).length;
  const pinnedCount = workspace.notes.filter(n => !n.deletedAt && n.pinned).length;
  const trashCount = workspace.notes.filter(n => n.deletedAt).length;
  const folder = view.startsWith('folder:') ? workspace.folders.find(f => f.id === view.slice(7)) : null;
  const untagged = t('Uncategorized','Chưa phân loại');
  const tagLabel = view === 'untagged' ? untagged : view === 'all' && filters.tags.map(id=>tagsById.get(id)?.name).join(' + ');
  const viewName = tagLabel || (view === 'all' ? t('All notes', 'Tất cả ghi chú') : view === 'pinned' ? t('Pinned', 'Đã ghim') : view === 'trash' ? t('Trash', 'Thùng rác') : folder?.name || t('Notes', 'Ghi chú'));
  const counts = new Map<string, number>();
  for (const n of workspace.notes) if (!n.deletedAt) counts.set(n.folderId, (counts.get(n.folderId) ?? 0) + 1);
  const start = windowed ? Math.max(0, positions.findIndex(y => y >= offset) - 11) : 0;
  const shown = windowed ? notes.slice(start, start + Math.max(40, Math.ceil(window.innerHeight / height) + 24)) : notes;
  const tagCounts = new Map<string,number>();
  let noTags = 0;
  for(const n of workspace.notes) {
    if(n.deletedAt) continue;
    if(!n.tagIds?.length) {noTags++; continue;}
    if(filters.tags.length && !filters.tags.every(id=>n.tagIds?.includes(id))) continue;
    for (const id of n.tagIds) tagCounts.set(id,(tagCounts.get(id)??0)+1);
  }
  const folderOfSelected = workspace.folders.find(f => f.id === selected?.folderId);
  const focusButton = <IconButton className="note-focus-button" label={focus ? t('Exit focus mode', 'Thoát chế độ tập trung') : t('Focus mode', 'Chế độ tập trung')} onClick={() => setFocus(!focus)}>{focus ? <Minimize2 size={17} /> : <Maximize2 size={17} />}</IconButton>;
  const settingsButton = <IconButton className="settings-button" label={t('Settings and backups', 'Cài đặt và sao lưu')} onClick={openSettings}><Settings2 size={18} /></IconButton>;
  const listHeading = <div className="list-heading">
    <h1 title={viewName}>{viewName}</h1>
    <p>{notes.length}<span>{t(query ? (notes.length === 1 ? ' match' : ' matches') : (notes.length === 1 ? ' note' : ' notes'), query ? ' ghi chú phù hợp' : ' ghi chú')}</span></p>
  </div>;
  const newNoteButton = <IconButton label={t('New note (Ctrl+N)', 'Ghi chú mới (Ctrl+N)')} className="new-note-icon" disabled={view === 'trash'} onClick={createNote}><SquarePen size={18} /></IconButton>;
  const saveLabel = saveStatus === 'saved' ? t('Saved', 'Đã lưu') : saveStatus === 'saving' ? t('Saving…', 'Đang lưu…') : t('Unsaved', 'Chưa lưu');

  const folderButton = !focus && <div className="menu-anchor" data-menu-anchor>
            <IconButton
              label={browseFolders ? t('Browse folders', 'Chọn thư mục') : showFolders ? t('Hide folders', 'Ẩn thư mục') : t('Show folders', 'Hiện thư mục')}
              aria-expanded={browseFolders ? menu === 'browse' : showFolders}
              aria-controls={!browseFolders ? 'folder-panel' : undefined}
              onClick={() => !browseFolders ? setFoldersOpen(!showFolders) : setMenu(menu === 'browse' ? null : 'browse')}
            >{panels.folderRight ? <PanelRight size={20}/> : <PanelLeft size={20}/>}</IconButton>
            {menu === 'browse' && <div className="dropdown browse-dropdown" ref={menuRef} role="menu" aria-label={t('Browse folders', 'Chọn thư mục')} onKeyDown={menuKeys}>
              <button role="menuitem" onClick={() => changeView('all')}><FileText size={16} />{t('All notes', 'Tất cả ghi chú')}</button>
              <button role="menuitem" onClick={() => changeView('pinned')}><Pin size={16} />{t('Pinned', 'Đã ghim')}</button>
              <button role="menuitem" onClick={() => { setMenu(null); addFolder(); }}><FolderPlus size={16} />{t('Add folder', 'Thêm thư mục')}</button>
              <hr />{workspace.folders.map(f => <button data-folder-target role="menuitem" key={f.id} onClick={() => changeView(`folder:${f.id}`)}><Folder size={16} /><span>{f.name}</span></button>)}
              <hr /><button role="menuitem" onClick={()=>changeView(view==='untagged'?'all':'untagged')}><Tags size={16}/>{untagged}</button>
              {tags.map(tag=><button key={tag.id} role="menuitemcheckbox" aria-checked={filters.tags.includes(tag.id)} onClick={()=>toggleTag(tag.id)}>
                <i className="tag-dot" style={{background:tone(tag.shade ?? tag.color)}}/>{tag.name}</button>)}
              <button role="menuitem" onClick={()=>{setMenu(null);editTag();}}><Plus size={16}/>{t('Add tag','Thêm thẻ')}</button>
              <hr /><button role="menuitem" onClick={() => changeView('trash')}><Trash2 size={16} />{t('Trash', 'Thùng rác')}</button>
            </div>}
          </div>;
  const noteButtons = <div className="note-actions">
          <span className={`save-state ${saveStatus}`} aria-live="polite" title={saveLabel}>{saveStatus === 'saved' ? <CheckCheck size={14} /> : saveStatus === 'error' ? <CircleAlert size={15} /> : <span className="saving-dot" />}<span className="sr-only">{saveLabel}</span></span>
          {selected && !selected.deletedAt && <IconButton
            label={multiple
              ? (allPinned ? t('Unpin selected notes', 'Bỏ ghim các ghi chú đã chọn') : t('Pin selected notes', 'Ghim các ghi chú đã chọn'))
              : (allPinned ? t('Unpin note', 'Bỏ ghim ghi chú') : t('Pin note', 'Ghim ghi chú'))}
            aria-pressed={allPinned} onClick={() => patchNotes(ids, { pinned: !allPinned })}><Pin size={18} /></IconButton>}
          <IconButton label={t('Note actions', 'Thao tác ghi chú')} aria-haspopup="menu" disabled={!selected}
            onClick={event => selected && showNoteMenu(event, selected)}><MoreHorizontal size={21} /></IconButton>
  </div>;

  return <WindowFrame onError={onWindowError} beforeClose={beforeClose}><div ref={setShell} inert={operationBusy} aria-busy={operationBusy}
    data-gear={panels.gearRight ? 'right' : 'left'}
    onContextMenu={event => {
      if (modal || (event.target as Element).closest('input, textarea, [contenteditable], [role="menu"], .p-window-controls')) return;
      const target = event.target as Element;
      if (target.closest('.notes-panel')) return openActions(event, t('Note list', 'Danh sách ghi chú'), listActions);
      const editor = target.closest('.editor-panel');
      if (editor && selected) return showNoteMenu(event, selected);
      openActions(event, 'Notes', commonActions);
    }} className={`app-shell${showFolders ? ' with-folders' : ''}${!showNotes ? ' focus-mode' : ''}`}
    style={{ '--viewport-height': `${viewport.height}px`, '--viewport-width': `${viewport.width}px` } as CSSProperties}>
      <WindowDragRegion as="header" className="document-topbar" aria-label={t('Workspace toolbar', 'Thanh công cụ soạn thảo')}>
        <div className="document-navigation">
          <WindowControls side="left" />
          {folderButton}
          {narrow && !focus && <IconButton label={listOnly ? t('Back to note', 'Trở về ghi chú') : t('Show note list', 'Hiện danh sách ghi chú')}
            aria-controls="notes-panel" aria-expanded={listOnly} onClick={() => setListRequested(!listOnly)}><List size={18} /></IconButton>}
          {(!showNotes || multiple) && newNoteButton}
          <div className="topbar-spacer" />
        </div>
        <NoteSearch filters={filters} sort={sort} workspace={workspace} view={view} field={searchRef} query={query}
          apply={(term,id) => { setListRequested(narrow && !id && !!term); clearSelection(); setQuery(term); setSelectedId(id ?? ''); if (id) setReveal({id}); }} />
        <div className="document-actions">
          {!showNotes && settingsButton}
          <span className="app-brand">Notes</span>
          <WindowControls side="right" />
        </div>
      </WindowDragRegion>

    <aside inert={!showFolders} id="folder-panel" className="folder-panel" {...panels.attributes('folder')} aria-label={t('Folders', 'Thư mục')} style={{ order: panels.order('folder'), '--column-width': `${expanded.folderWidth || columnWidths.folderWidth || automatic.folderWidth}px` } as CSSProperties}>
      <div className="panel-surface folder-surface">
      <nav className="folder-navigation">
        <button className="nav-item" onContextMenu={event => openActions(event, t('All notes', 'Tất cả ghi chú'), [{ label: t('Open list', 'Mở danh sách'), run: () => changeView('all') }, ...commonActions])} aria-current={view === 'all' && !filters.tags.length ? 'page' : undefined} onClick={() => changeView('all')}><FileText size={18} /><span>{t('All notes', 'Tất cả ghi chú')}</span><small>{liveCount}</small></button>
        <button className="nav-item" onContextMenu={event => openActions(event, t('Pinned', 'Đã ghim'), [{ label: t('Open list', 'Mở danh sách'), run: () => changeView('pinned') }, ...commonActions])} aria-current={view === 'pinned' ? 'page' : undefined} onClick={() => changeView('pinned')}><Pin size={17} /><span>{t('Pinned', 'Đã ghim')}</span><small>{pinnedCount}</small></button>
      </nav>
      <div className="folder-section-label label-with-action"><span>{t('Folders', 'Thư mục')}</span><IconButton label={t('Add folder', 'Thêm thư mục')} onClick={() => { setFolderName(''); setModal({ type: 'folder' }); }}><Plus size={15} /></IconButton></div>
      <nav className="folder-navigation folder-items">
        {workspace.folders.map(f => <div className="folder-row" key={f.id} onContextMenu={event => openActions(event, f.name, folderActions(f))}>
          <button data-folder-target className="nav-item" aria-current={view === `folder:${f.id}` ? 'page' : undefined} onClick={() => changeView(`folder:${f.id}`)}><Folder size={17} /><span title={f.name}>{f.name}</span><small>{counts.get(f.id) ?? 0}</small></button>
          <button className="folder-rename" aria-haspopup="menu" aria-label={`${t('Folder actions for', 'Thao tác thư mục')} ${f.name}`} onClick={event => openActions(event, f.name, folderActions(f))}><MoreHorizontal size={15} /></button>
        </div>)}
      </nav>
      <div className="folder-section-label label-with-action">
        <button className="tag-toggle" aria-expanded={tagsOpen} onClick={()=>setTagsOpen(!tagsOpen)}>
          <ChevronDown size={14}/>{t('Tags','Thẻ')}</button>
        <IconButton label={t('Add tag','Thêm thẻ')} onClick={()=>editTag()}><Plus size={15}/></IconButton>
      </div>
      {tagsOpen && <nav className="folder-navigation folder-items tag-list">
        <button className="nav-item" aria-current={view==='untagged'?'page':undefined} onClick={()=>changeView(view==='untagged'?'all':'untagged')}>
          <Tags size={16}/><span>{untagged}</span><small>{noTags}</small></button>
        {tags.map(tag=><div key={tag.id} className="folder-row" onContextMenu={e=>openActions(e,tag.name,tagActions(tag))}>
          <button className="nav-item" aria-pressed={filters.tags.includes(tag.id)}
            onClick={()=>toggleTag(tag.id)}><i className="tag-dot" style={{background:tone(tag.shade ?? tag.color)}}/>
            <span title={tag.name}>{tag.name}</span><small>{tagCounts.get(tag.id)??0}</small></button>
          <button className="folder-rename" aria-label={t('Tag actions','Thao tác thẻ')+' '+tag.name}
            onClick={e=>openActions(e,tag.name,tagActions(tag))}><MoreHorizontal size={15}/></button>
        </div>)}
      </nav>}
      <button className="nav-item trash-nav" onContextMenu={event => openActions(event, t('Trash', 'Thùng rác'), [{ label: t('Open list', 'Mở danh sách'), run: () => changeView('trash') }, ...commonActions])} aria-current={view === 'trash' ? 'page' : undefined} onClick={() => changeView('trash')}><Trash2 size={17} /><span>{t('Trash', 'Thùng rác')}</span><small>{trashCount}</small></button>
      </div>
      <ColumnResizer right={panels.folderRight} label={t('Folder column width', 'Độ rộng cột thư mục')} controls="folder-panel" value={layout.folderWidth} min={layout.folderMin} max={layout.folderMax}
        onChange={folderWidth => setColumnWidths(widths => ({ ...widths, folderWidth }))} onReset={() => setColumnWidths(widths => ({ ...widths, folderWidth: undefined }))} />
    </aside>

    <section inert={!showNotes} id="notes-panel" className="notes-panel" {...panels.attributes('list')} aria-label={t('Note list', 'Danh sách ghi chú')} style={{ order: panels.order('list'), '--column-width': listOnly ? '100%' : `${listLayout.notesWidth || columnWidths.notesWidth || automatic.notesWidth}px` } as CSSProperties}>
      <div className="panel-surface notes-surface">
      <div className="list-body-heading">{multiple && selected ? <>
        <button className="selection-actions" aria-haspopup="menu" onClick={event => showNoteMenu(event, selected)}>
          <CheckCheck size={16} /><span aria-live="polite">{countLabel}</span><MoreHorizontal size={16} />
        </button>
        <IconButton label={t('Clear selection', 'Bỏ chọn')} onClick={clearSelection}><X size={16} /></IconButton>
      </> : <>{listHeading}
        <div className="menu-anchor" data-menu-anchor><IconButton label={t('Sort and choose list', 'Sắp xếp và chọn danh sách')} onClick={() => setMenu(menu === 'sort' ? null : 'sort')}><MoreHorizontal size={22} /></IconButton>
          {menu === 'sort' && <div className="dropdown list-dropdown" ref={menuRef} role="menu" onKeyDown={menuKeys}>
            <div className="menu-heading">{t('SORT BY', 'SẮP XẾP THEO')}</div>
            {view !== 'trash' && <button role="menuitemradio" aria-checked={sort === 'created'} onClick={()=>{setSort('created');setMenu(null);}}><span>{t('Date created','Ngày tạo')}</span>{sort === 'created' && <Check size={16}/>}</button>}
            <button role="menuitemradio" aria-checked={sort === 'updated' || (view==='trash' && sort==='created')} onClick={() => { setSort('updated'); setMenu(null); }}><span>{view==='trash'?t('Date deleted','Ngày xoá'):t('Date modified', 'Ngày chỉnh sửa')}</span>{(sort === 'updated' || (view==='trash' && sort==='created')) && <Check size={16} />}</button>
            <button role="menuitemradio" aria-checked={sort === 'title'} onClick={() => { setSort('title'); setMenu(null); }}><span>{t('Title', 'Tên ghi chú')}</span>{sort === 'title' && <Check size={16} />}</button>
            <hr /><button role="menuitem" onClick={() => changeView('all')}><FileText size={16} />{t('All notes', 'Tất cả ghi chú')}</button>
            <button role="menuitem" onClick={() => changeView('pinned')}><Pin size={16} />{t('Pinned', 'Đã ghim')}</button>
            <button role="menuitem" onClick={() => changeView('trash')}><Trash2 size={16} />{t('Trash', 'Thùng rác')}</button>
            <hr /><button role="menuitem" onClick={() => { setMenu(null); setFolderName(''); setModal({ type: 'folder' }); }}><FolderPlus size={16} />{t('Add folder', 'Thêm thư mục')}</button>
            {folder && <button role="menuitem" className="danger"
              onClick={() => { setMenu(null); setModal({ type: 'deleteFolder', id: folder.id }); }}>
              <Trash2 size={16} />{t('Delete folder', 'Xoá thư mục')}</button>}
          </div>}
        </div>
        {newNoteButton}
      </>}</div>
      {(filters.tags.length > 0 || Object.keys(filters).length > 1) && <div className="filter-strip">
        {filters.tags.map(id=><button key={id} onClick={()=>changeView(view,{...filters,tags:toggleId(filters.tags,id)},query)}>
          <span>{tagsById.get(id)?.name}</span><X size={12}/></button>)}
        {Object.keys(filters).length > 1 && <button onClick={()=>setModal({type:'search'})}>{t('Filters','Bộ lọc')}</button>}
        <button onClick={()=>changeView('all')}>{t('Clear filters','Bỏ lọc')}</button>
      </div>}
      <div className="notes-scroll" data-count={notes.length} onScroll={event => { if (windowed) setOffset(event.currentTarget.scrollTop); }} ref={setNotesScroller} onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a' && !event.nativeEvent.isComposing) {
          event.preventDefault(); selection.selectAll();
        }
      }}>
        {windowed && <div aria-hidden style={{ height: positions[start] }} />}
        {notes.length ? shown.map((note, i) => {
          const group = headings.get(start + i);
          return <section className="note-group" key={note.id}>
          {group && <h2 style={windowed ? {height: 32, marginBlock: 0} : undefined}>{group === t('Pinned', 'Đã ghim') && <Pin size={12} />}{group}</h2>}
          <div className={note.tagIds?.length ? 'note-row tagged' : 'note-row'} style={windowed ? {height:rowHeight(note)} : undefined} onContextMenu={event => showNoteMenu(event, note)}>
          <button className={`note-card ${ids.has(note.id) ? 'selected' : ''}`} aria-pressed={ids.has(note.id)}
            aria-current={selected?.id === note.id ? 'true' : undefined}
            onKeyDown={event => { if (event.key==='F2'&&!note.deletedAt&&!event.nativeEvent.isComposing) { event.preventDefault(); rename(note.id); } }}
            onClick={event => { if (!event.ctrlKey && !event.metaKey && !event.shiftKey) setListRequested(false); selection.select(note, event); setMenu(null); }}>
            <div className="note-card-title">{multiple && ids.has(note.id) && <Check className="selection-check" size={14} />}<span title={note.title.trim()}>{note.title.trim() || t('New note', 'Ghi chú mới')}</span>{note.pinned && <Pin size={14} className="card-pin" aria-hidden="true" />}</div>
            <time className="note-card-time" dateTime={note.createdAt}>{creationTime(note.createdAt)}</time>
            {note.deletedAt && view !== 'trash' && <Trash2 size={14} aria-label={t('Trash','Thùng rác')}/>}
          </button>
          {cardTags(note)}
          <button className="note-more" aria-haspopup="menu" aria-label={`${t('Options for', 'Tuỳ chọn')} ${note.title || t('New note', 'Ghi chú mới')}`}
            onClick={event => showNoteMenu(event, note)}><MoreHorizontal size={15} /></button>
          </div>
        </section>; }) : <div className="empty-list">{query ? <Search size={28} /> : view === 'trash' ? <Trash2 size={28} /> : <FileText size={28} />}<h3>{query ? t('No notes found', 'Chưa tìm thấy ghi chú') : view === 'trash' ? t('Trash is empty', 'Thùng rác đang trống') : t('Start a new page', 'Một trang mới đang chờ')}</h3><p>{query ? t('Try another word or clear your search.', 'Thử một từ khác hoặc xoá tìm kiếm.') : view === 'trash' ? t('Deleted notes will appear here.', 'Những ghi chú đã xoá sẽ ở đây.') : t('Write down your first idea.', 'Viết ra ý tưởng đầu tiên của bạn.')}</p>{view !== 'trash' && !query && (workspace.folders.length > 0 || listOnly) && <button className="text-button" onClick={createNote}>{t('Create note', 'Tạo ghi chú')} <Plus size={14} /></button>}</div>}
        {windowed && <div aria-hidden style={{ height: positions[notes.length] - positions[start + shown.length] }} />}
      </div>
      </div>
      {!narrow && <ColumnResizer right={panels.listRight} label={t('Note list width', 'Độ rộng danh sách ghi chú')} controls="notes-panel" value={layout.notesWidth} min={layout.notesMin} max={layout.notesMax}
        onChange={notesWidth => setColumnWidths(widths => ({ ...widths, notesWidth }))} onReset={() => setColumnWidths(widths => ({ ...widths, notesWidth: undefined }))} />}
    </section>

    <main className="editor-panel" inert={listOnly} {...panels.attributes('editor')} style={{ order: panels.order('editor') }}>
      {outside && saveStatus !== 'error' && <div className="error-banner" role="status">
        {t('Files changed or became unavailable. Save your edits before reloading.', 'Tệp đã thay đổi hoặc không đọc được. Hãy lưu trước khi tải lại.')}
        <button disabled={saveStatus !== 'saved' || choosing} onClick={() => void chooseVault(false, true)}>{t('Reload', 'Tải lại')}</button>
        <button onClick={() => void backup()}>{t('Export a copy', 'Xuất bản sao')}</button>
      </div>}
      {saveStatus === 'error' && <div className="error-banner" role="alert"><CircleAlert size={17} /><span>{t('Could not save. Keep this window open.', 'Chưa lưu được. Hãy giữ cửa sổ này mở.')} {saveError}</span><button onClick={() => void queueRef.current!.flush().catch(() => {})}>{t('Retry save', 'Thử lưu lại')}</button><button onClick={() => void backup()}>{t('Export a copy', 'Xuất bản sao')}</button>{native && <button onClick={() => setModal({ type: 'recover' })}>{t('Resolve save error…', 'Giải quyết lỗi lưu…')}</button>}</div>}
      {selected ? <>
        {selected.deletedAt && <div className="trash-banner"><Trash2 size={15} /><span>{multiple ? countLabel : t('This note is in Trash.', 'Ghi chú này đang ở trong thùng rác.')}</span><button onClick={() => restoreNotes(ids)}>{t('Restore', 'Khôi phục')}</button><button className="danger" onClick={() => setModal({ type: 'delete', ids })}>{t('Delete permanently', 'Xoá vĩnh viễn')}</button></div>}
        <RichEditor toolbarEnd={<>{noteButtons}{focusButton}</>} key={selected.id} noteId={selected.id} content={selected.content} title={selected.title} editable={!selected.deletedAt}
          tags={<div className="note-tags">
            {selected.tagIds?.map(id => tagButton(tagsById.get(id)!, selected))}
            {!selected.deletedAt && <button aria-label={t('Assign tags','Gắn thẻ')}
              onClick={e=>openActions(e,t('Tags','Thẻ'),assignTags(new Set([selected.id])))}><Tags size={14}/> +</button>}
          </div>}
          tools={{notes:workspace.notes,folders:folderNames, warn:onWindowError, menu:openActions,
            open:navigate,
            create:title=>{
              if(workspace.notes.length>=MAX_NOTES) { onWindowError(t('Too many notes','Đã đạt giới hạn ghi chú')); return; }
              const note={...newNote(selected.folderId),title,tagIds:[...filters.tags]};
              commit(data=>({...data,notes:[note,...data.notes]}));
              return note;
            },
            backlinks:workspace.notes.filter(n=>n.id!==selected.id&&!n.deletedAt&&linksTo(n.content,selected.id))}}
          onTitleChange={title => updateNote(selected.id, { title })}
          onChange={(content, plainText) => updateNote(selected.id, { content, plainText })}
          meta={<><span className="editor-location" title={t('Created ','Ngày tạo ')+creationTime(selected.createdAt)+' · '+t('Modified ','Chỉnh sửa ')+creationTime(selected.updatedAt)}><Folder size={15} />{folderOfSelected?.name}</span><span>·</span>{new Date(selected.updatedAt).toLocaleDateString(t('en-US', 'vi-VN'), { day: 'numeric', month: 'long', year: 'numeric' })}<span>·</span>{new Date(selected.updatedAt).toLocaleTimeString(t('en-US', 'vi-VN'), { hour: '2-digit', minute: '2-digit' })}</>} />

      </> : <div className="empty-editor">{noteButtons}{focusButton}{view === 'trash' ? <h2>{t('Trash is empty', 'Thùng rác đang trống')}</h2> :
          !workspace.folders.length ? <>
            <div className="empty-editor-icon"><FolderPlus size={38} strokeWidth={1.3}/></div>
            <h2>{t('Your library is empty', 'Kho ghi chú đang trống')}</h2>
            <p>{t('Create a folder to start writing.', 'Tạo một thư mục để bắt đầu viết.')}</p>
            <Button variant="primary" onClick={addFolder}><FolderPlus size={17}/>{t('Create your first folder', 'Tạo thư mục đầu tiên')}</Button>
          </> : <>
            <div className="empty-editor-icon"><SquarePen size={38} strokeWidth={1.2} /></div>
            <h2>{view.startsWith('folder:') ? t('Start a new page', 'Một trang mới đang chờ') : t('Open a folder to write', 'Mở một thư mục để viết')}</h2>
            <Button variant="primary" onClick={createNote}><Plus size={17} />{t('New note', 'Ghi chú mới')}<kbd>Ctrl N</kbd></Button>
          </>}</div>}
    </main>

    {showNotes && settingsButton}
    <input type="file" ref={fileRef} accept=".json,application/json" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void importBackup(file); }} />

    {popup && <ActionMenu popup={popup} close={closePopup} />}
    {modal?.type === 'recover' && <Dialog title={t('Back up and reopen', 'Sao lưu và mở lại')} onClose={() => setModal(null)}>
      <p>{t('Export pending changes as JSON, then reopen the files on disk. You can import the backup in Settings. Cancel the export to keep editing.', 'Xuất bản sao JSON của toàn bộ thay đổi đang chờ, sau đó mở lại dữ liệu trên đĩa. Bạn có thể nhập bản sao trong Cài đặt. Nếu huỷ xuất, ứng dụng vẫn giữ các thay đổi.')}</p>
      <div className="dialog-actions"><Button onClick={() => setModal(null)}>{t('Cancel', 'Huỷ')}</Button>
        <Button variant="primary" onClick={async () => {
          try {
            if (await exportFile('Notes-recovery', await portableBackup(workspace), 'json')) {
              workspaceRef.current = null;
              window.location.reload();
            }
          } catch (error) { setToast({ message: String(error) }); }
        }}>{t('Back up and reopen', 'Sao lưu và mở lại')}</Button>
      </div>
    </Dialog>}
    {modal?.type === 'search' && <Dialog title={t('Advanced search','Tìm kiếm nâng cao')} onClose={()=>setModal(null)}>
      <AdvancedSearch workspace={workspace} view={view} filters={filters} query={query} apply={(scope,options,text)=>{
        changeView(scope,options,text); setModal(null); setFocus(false);
      }}/>
    </Dialog>}
    {exporting && <Dialog title={exporting.length > 1 ? t(`Export ${exporting.length} notes`, `Xuất ${exporting.length} ghi chú`) : t('Export note', 'Xuất ghi chú')} onClose={() => setModal(null)}>
      <div className="move-options">
        <button onClick={() => void exportNote(exporting, 'markdown')}>Markdown (.md)</button>
        <button onClick={() => void exportNote(exporting, 'text')}>{t('Plain text (.txt)', 'Văn bản thuần (.txt)')}</button>
        <button onClick={() => void exportNote(exporting, 'json')}>{exporting.length > 1 ? t('Selected notes (.json)', 'Các ghi chú đã chọn (.json)') : t('Full note (.json)', 'Ghi chú đầy đủ (.json)')}</button>
      </div>
    </Dialog>}
    {modal?.type==='tag' && <Dialog title={modal.draft.id?t('Edit tag','Sửa thẻ'):t('New tag','Thẻ mới')} onClose={()=>setModal(null)}>
      <form onSubmit={event=>{
        event.preventDefault();
        const name=modal.draft.name.trim();
        if(!name || tags.some(x=>x.id!==modal.draft.id && x.name.toLowerCase()===name.toLowerCase())) {
          onWindowError(t('Choose a unique tag name','Hãy đặt tên thẻ chưa sử dụng')); return;
        }
        const tag={...modal.draft,id:modal.draft.id||crypto.randomUUID(),name};
        void transact(data=>({...data, tags:modal.draft.id?tags.map(x=>x.id===tag.id?tag:x):[...tags,tag],
          notes: modal.targets ? updateTags(data.notes, modal.targets, modal.replace, tag.id) : data.notes}), () => setModal(null));
      }}>
        <Input className="dialog-input" aria-label={t('Tag name','Tên thẻ')} maxLength={64} required value={modal.draft.name}
          onChange={e=>setModal({...modal,draft:{...modal.draft,name:e.target.value}})}/>
        <div className="tag-colors">{palette.map((_,i)=><button key={i} type="button" aria-pressed={i===(modal.draft.shade ?? modal.draft.color)}
          aria-label={colorName(i)} style={{background:tone(i)}} onClick={()=>setModal({...modal,draft:{...modal.draft,...tagColor(i)}})}/>)}</div>
        <div className="dialog-actions"><Button variant="primary" type="submit">{t('Save','Lưu')}</Button></div>
      </form>
    </Dialog>}
    {modal?.type==='removeTag' && <Dialog title={t('Delete tag','Xoá thẻ')+' “'+modal.tag.name+'”'} onClose={()=>setModal(null)}>
      <p>{t('All notes will be kept.','Tất cả ghi chú vẫn được giữ lại.')}</p>
      <div className="dialog-actions"><Button onClick={()=>setModal(null)}>{t('Cancel','Huỷ')}</Button>
        <Button onClick={()=>{
          void transact(data=>({...data,tags:tags.filter(x=>x.id!==modal.tag.id),
            notes:data.notes.map(n=>({...n,tagIds:n.tagIds?.filter(id=>id!==modal.tag.id)}))}), () => {
            if(filters.tags.includes(modal.tag.id)) toggleTag(modal.tag.id);
            setModal(null);
          });
        }}>{t('Delete tag','Xoá thẻ')}</Button></div>
    </Dialog>}
    {modal?.type === 'deleteFolder' && <DeleteFolderDialog workspace={workspace} id={modal.id}
      onCancel={() => setModal(null)}
      onConfirm={(destination, trash, replacement) => {
        const remove = trash === 'permanent' || !workspace.notes.some(n=>n.folderId===modal.id && !n.deletedAt);
        void transact(current => deleteFolder(current, modal.id, destination, trash, undefined, replacement), () => {
        setModal(null);
        clearSelection();
        if (view === `folder:${modal.id}`) changeView('all');
        setToast({kind:'success', message: t('Folder deleted.', 'Đã xoá thư mục.') });
        }, remove ? modal.id : undefined);
      }} />}

    {modal?.type === 'folder' && <Dialog title={modal.id ? t('Rename folder', 'Đổi tên thư mục') : t('New folder', 'Một thư mục mới')} onClose={() => setModal(null)}><form onSubmit={event => {
      event.preventDefault(); const name = folderName.trim();
      if (!validFolderName(name)) { setToast({message:t('Invalid folder name or path.', 'Tên hoặc đường dẫn thư mục không hợp lệ.')}); return; }
      if (!modal.id && workspace.folders.length >= MAX_FOLDERS) { setToast({ message: t('You have reached the limit of 1,000 folders.', 'Đã đạt giới hạn 1.000 thư mục của bản này.') }); return; }
      if (conflictsWithFolder(workspace.folders, name, modal.id)) { setToast({ message: t('A folder with this name or path already exists.', 'Đã có thư mục trùng tên hoặc đường dẫn.') }); return; }
      const id = modal.id ?? crypto.randomUUID();
      const first = modal.write ? newNote(id) : null;
      void transact(current => ({ ...current, notes: first ? [first, ...current.notes] : current.notes, folders: modal.id ? current.folders.map(f => f.id === id ? { ...f, name } : f) : [...current.folders, { id, name }] }), () => {
        setModal(null); setFoldersOpen(true); changeView(`folder:${id}`);
        if (first) { setSelectedId(first.id); startWriting(); }
      });
    }}><label className="input-label" htmlFor="folder-name">{t('Folder name', 'Tên thư mục')}</label><Input className="dialog-input" id="folder-name" placeholder={t('Things to do', 'Ví dụ: Những điều muốn làm')} value={folderName} onChange={e => setFolderName(e.target.value)} maxLength={120} required /><div className="dialog-actions"><Button variant="secondary" onClick={() => setModal(null)}>{t('Cancel', 'Huỷ')}</Button><Button variant="primary" type="submit" disabled={!folderName.trim()}>{modal.id ? t('Save name', 'Lưu tên') : t('Create folder', 'Tạo thư mục')}</Button></div></form></Dialog>}

    {modal?.type === 'move' && <Dialog title={t('Move to folder', 'Chuyển đến thư mục')} onClose={() => setModal(null)}>
      <p className="dialog-description">{modal.ids.size > 1
        ? t(`Move ${modal.ids.size} notes to the same folder.`, `Chuyển ${modal.ids.size} ghi chú vào cùng một thư mục.`)
        : t('Choose a new folder for this note.', 'Chọn một chỗ mới cho ghi chú này.')}</p>
      <div className="move-options">{workspace.folders.map(f => <button key={f.id} onClick={() => {
        moveNotes(modal.ids,modalNotes[0].id,f);
      }}><Folder size={18} /><span>{f.name}</span>{modalNotes.every(n => n.folderId === f.id) && <Check size={17} />}</button>)}</div>
    </Dialog>}

    {modal?.type === 'delete' && <Dialog title={modal.ids.size > 1
      ? t(`Delete ${modal.ids.size} notes permanently?`, `Xoá vĩnh viễn ${modal.ids.size} ghi chú?`)
      : t('Delete this note permanently?', 'Xoá vĩnh viễn ghi chú?')} onClose={() => setModal(null)}>
      <p className="dialog-description">{modal.ids.size > 1
        ? t('You can only recover these notes from a previous backup.', 'Bạn chỉ có thể khôi phục các ghi chú này từ bản sao lưu trước đó.')
        : <>“{modalNotes[0]?.title || t('New note', 'Ghi chú mới')}” {t('will be deleted. You can only recover it from a previous backup.', 'sẽ bị xoá khỏi ứng dụng. Bạn chỉ có thể khôi phục từ bản sao lưu trước đó.')}</>}</p>
      <div className="dialog-actions">
        <Button variant="secondary" onClick={() => setModal(null)}>{t('Cancel', 'Huỷ')}</Button>
        <Button variant="danger" onClick={() => {
          void transact(current => ({ ...current, notes: current.notes.filter(n => !n.deletedAt || !modal.ids.has(n.id)) }), () => {
          clearSelection(); setModal(null);
          setToast({kind:'success', message: modal.ids.size > 1 ? t('Notes permanently deleted.', 'Đã xoá vĩnh viễn các ghi chú.') : t('Note permanently deleted.', 'Đã xoá vĩnh viễn ghi chú.') });
          });
        }}>{t('Delete permanently', 'Xoá vĩnh viễn')}</Button>
      </div>
    </Dialog>}

    {modal?.type === 'settings' && <Dialog title={t('Settings', 'Cài đặt')} onClose={() => { if (!choosing && !importBusy) setModal(null); }}>
      <p className="dialog-description">{t('Your workspace ', 'Không gian ghi chú của bạn ')}<span className="version-badge">{appVersion}</span></p>
      <div className="setting-row"><strong>{t('Language', 'Ngôn ngữ')}</strong>{languagePicker}</div>
      {themePicker}
      <div className="setting-row zoom-setting"><div><strong>{t('App zoom', 'Thu phóng ứng dụng')}</strong><p>{t('Applies to all three columns.', 'Áp dụng cho cả ba cột.')}</p></div><div className="zoom-controls" role="group" aria-label={t('App zoom', 'Thu phóng ứng dụng')}>
        <IconButton label={t('Zoom out (Ctrl+-)', 'Thu nhỏ giao diện (Ctrl+-)')} disabled={!canZoomOut} onClick={zoomOut}><Minus size={16} /></IconButton>
        <button className="zoom-value" aria-label={t('Reset zoom (Ctrl+0)', 'Đặt lại thu phóng (Ctrl+0)')} title={t('Reset to 100% (Ctrl+0)', 'Đặt lại 100% (Ctrl+0)')} onClick={resetZoom}>{Math.round(zoom * 100)}%</button>
        <IconButton label={t('Zoom in (Ctrl++)', 'Phóng to giao diện (Ctrl++)')} disabled={!canZoomIn} onClick={zoomIn}><Plus size={16} /></IconButton>
      </div></div>
      <div className="setting-row column-setting"><div><strong>{t('Column widths', 'Độ rộng các cột')}</strong><p>{t('Drag a divider to resize. Double-click to reset.', 'Kéo đường chia cột. Nhấp đúp để đặt lại.')}</p></div><Button variant="secondary" onClick={() => setColumnWidths({ ...DEFAULT_COLUMN_WIDTHS })}>{t('Reset', 'Đặt lại')}</Button></div>
      <PanelPicker value={panelOrder} onChange={chooseLayout}/>
      <div className="settings-section"><h3><HardDrive size={16} />{t('Your notes', 'Ghi chú của bạn')}</h3><p>{native ? t('Notes stay on this device. No account or internet connection is required.', 'Ghi chú lưu cục bộ trên máy. Không cần tài khoản hay kết nối mạng.') : t('This preview stores notes in your browser. Export a JSON backup to move them to the desktop app.', 'Đây là bản dùng thử: dữ liệu lưu riêng trong trình duyệt này. Hãy xuất JSON để chuyển sang ứng dụng desktop.')}</p>{vault?.active && <>
          <code className="data-path">{vault.active}</code>
          {safetyCopy}
          <div className="backup-actions">
            <Button disabled={choosing || importBusy} onClick={() => void chooseVault(false, true)}>{t('Reload Markdown files', 'Đọc lại tệp Markdown')}</Button>
            <Button disabled={choosing || importBusy} onClick={() => void chooseVault(false)}>{t('Open another folder…', 'Mở thư mục khác…')}</Button>
          </div>
          <p>{t('Switching folders opens another library. Your notes stay in the previous folder.', 'Đổi thư mục sẽ mở thư viện khác. Ghi chú hiện tại vẫn ở thư mục cũ.')}</p>
        </>}
        <div className="backup-actions"><Button variant="secondary" onClick={() => void backup()}><ArrowDownToLine size={16} />{t('Export backup', 'Xuất bản sao lưu')}</Button><Button variant="secondary" disabled={importBusy || choosing} onClick={() => fileRef.current?.click()}><ArrowUpFromLine size={16} />{importBusy ? t('Importing…', 'Đang nhập…') : t('Import backup', 'Nhập bản sao lưu')}</Button></div><p className="fine-print">{t('Importing JSON adds copies and keeps existing notes intact. Files are stored without encryption.', 'Nhập JSON sẽ thêm các bản sao mới và giữ nguyên ghi chú hiện có. Nội dung được lưu dưới dạng không mã hoá.')}</p>
      </div>
      <div className="settings-section"><h3><Keyboard size={16} />{t('Keyboard shortcuts', 'Một vài lối tắt')}</h3><dl className="shortcuts"><div><dt>{t('New note', 'Ghi chú mới')}</dt><dd><kbd>Ctrl</kbd><kbd>N</kbd></dd></div><div><dt>{t('Search notes', 'Tìm ghi chú')}</dt><dd><kbd>Ctrl</kbd><kbd>P</kbd></dd></div><div><dt>{t('Advanced search','Tìm kiếm nâng cao')}</dt><dd><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>P</kbd></dd></div><div><dt>{t('Back / forward','Lùi / tiến')}</dt><dd><kbd>Alt</kbd><kbd>← / →</kbd></dd></div><div><dt>{t('Export note', 'Xuất ghi chú')}</dt><dd><kbd>Ctrl</kbd><kbd>Shift</kbd><kbd>E</kbd></dd></div><div><dt>{t('Save now', 'Lưu ngay')}</dt><dd><kbd>Ctrl</kbd><kbd>S</kbd></dd></div></dl></div>
    </Dialog>}

    {notification}
  </div>{homeDialog}</WindowFrame>;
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
