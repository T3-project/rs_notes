import {Capture} from './components/Workflow';
import Planner from './components/Planner';
import { CalendarDays } from 'lucide-react';
import { InlinePanel } from './components/InlinePanel';
import { SlidersHorizontal } from 'lucide-react';
import type { Editor } from '@tiptap/core';
import { LayoutTemplate, Menu, PanelsTopLeft, FilePlus, Paperclip, Sigma, Workflow } from 'lucide-react';
import {
  task,
  closeWindow,
  initialView,
  startup,
  detached,
  onNative,
  readTemplate,
  fromTemplate,
  blankTemplate,
  type Template,
} from './lib/workspace';
import {
  PreferencesPane,
  FontSettings,
  readFonts,
  type Fonts,
} from './components/Preferences';
import { editorActions } from './components/editor-actions';
import { openMath } from './lib/math-nodes';
import { insertDiagram, pickFile } from './lib/extra-nodes';
import './workspace.css';
import { version as appVersion } from '../package.json';
import { defaultTagColor, tagPalette, tagSwatch } from './lib/palette';
import { durationMs, builtin, assignTag, groupKey, nextState, toggleFilter } from './lib/tag-groups';
import { TimePanel, GroupFields, readPolicy, TagChip } from './components/TagControls';
import { groupTags, TagBrowser, TagSections, tagIcons, KindIcon } from './components/TagGroups';
import { LibraryTooltip } from './components/LibraryTooltip';
import { TagPicker } from './components/TagPicker';
import { fillTemplate } from './lib/template-date';
import { Palette } from './components/Palette';
import type { Command } from './lib/commands';
import { Excerpt, type FindRequest } from './components/FindBar';
import { NoteSearch } from './components/NoteSearch';
import { changeLanguage, currentLanguage, t } from './lib/i18n';
import { ActionMenu, type Action, type Popup } from './components/ActionMenu';
import { AccentPicker, accentColor } from './components/AccentPicker';
import { FolderIcon, FolderIconPicker, readFolderIcons, type FolderIconId } from './components/FolderIcon';
import { pleiadesThemeDefaults, ThemeProvider } from '@pleiades/theme';
import { Button, IconButton, Input, ToggleButton } from '@pleiades/ui';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  List,
  ArrowLeft,
  ArrowLeftRight,
  Columns3,
  PanelRight, PanelRightOpen, PanelRightClose, PanelLeftOpen, PanelLeftClose,
  Tags,
  Pencil,
  ChevronDown,
  Copy,
  Link,
  Archive,
  ArchiveRestore,
  FolderInput,
  PinOff,
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  CheckCheck,
  CircleAlert,
  FileText,
  Shapes,
  FolderPlus,
  HardDrive,
  Keyboard,
  Maximize2,
  Minimize2,
  Moon,
  MoreHorizontal,
  PanelLeft,
  Pin,
  Minus,
  Plus,
  Settings2,
  SquarePen,
  Sun,
  Trash2,
  X,
} from 'lucide-react';
import { invoke } from '@tauri-apps/api/core';
import { RichEditor } from './components/RichEditor';
import { WindowControls, WindowDragRegion, WindowFrame } from './components/WindowFrame';
import { describeLayout, layoutOptions, PanelPicker } from './components/PanelPicker';
import { ColumnResizer } from './components/ColumnResizer';
import {
  FOLDERS_BREAKPOINT,
  LIST_BREAKPOINT,
  RAIL_WIDTH,
  automaticWidths,
  DEFAULT_COLUMN_WIDTHS,
  fitColumnWidths,
  normalizeColumnWidths,
  panelPositions,
  readPanelOrder,
  type ColumnWidths,
  type PanelOrder,
} from './lib/column-layout';
import { normalizeZoom, useAppZoom } from '@pleiades/desktop';
import { installSmoothScroll } from './lib/smooth-scroll';

import { addStarter, initial, native, request, exchange, queryIds, QUICK, getNote } from './lib/storage';
import { normalizeSearch, newNote, creationTime, type Filters, type SortOrder } from './lib/model';
import { visibleTags, tagRows, type ListPosition } from './lib/card-layout';
import { useLibrary } from './lib/use-library';
import { useNoteDrag, useTagDrag } from './lib/use-note-drag';
import type { NoteSummary as Note, Folder as FolderData, Tag, Deadline, View, BatchOperation, Move } from './types';
import type { PrintOptions } from './components/ExportPanel';
import './library.css';

const AdvancedSearch = lazy(() => import('./components/AdvancedSearch'));
const ExportPanel = lazy(() => import('./components/ExportPanel'));

type Visit = {
  id: string;
  view: View;
  filters: Filters;
  query: string;
  sort: SortOrder;
  list: ListPosition;
  page: number;
};
type TagDraft = { type: 'tag'; kind?: import('./types').TagKind; draft: Tag; newGroup?: string; targets?: Set<string>; replace?: string };
type Modal =
  | {type:'capture';destination:string;tagIds?:string[]}
  | { type: 'search' }
  | { type: 'palette'; mode:'quick'|'command'; draft?:string }
  | { type: 'deleteTemplate'; item: Template }
  | { type: 'deleteFolder'; id: string }
  | TagDraft
  | { type: 'deadline'; previous?: TagDraft; tag: Tag; value?: Deadline; request: { op: string; ids: string[]; [key: string]: unknown } }
  | { type:'resetSprints'; note:string; tag:Tag }
  | { type: 'removeTag'; tag: Tag }
  | { type: 'restore' | 'settings' }
  | { type: 'folder'; description?:string; id?: string; name: string; icon: FolderIconId; iconOnly: boolean }
  | { type: 'export' | 'move' | 'delete'; ids: Set<string> }
  | null;
type Toast = {
  message: string;
  kind?: 'error' | 'warning' | 'success';
  actionLabel?: string;
  action?: () => void;
  destination?: () => void;
};

function getPreferences(): {
  accent: string;
  theme: 'dark' | 'light';
  folders: boolean;
  tagsOpen: boolean;
  zoom: number;
  panelOrder: PanelOrder;
  columnWidths: ColumnWidths;
} {
  try {
    const p = initial ?? {};
    return {
      accent: accentColor(p.accent, 'light') ? p.accent : 'pleiades',
      theme:
        p.theme === 'light' || p.theme === 'dark'
          ? p.theme
          : matchMedia('(prefers-color-scheme: dark)').matches
            ? 'dark'
            : 'light',
      folders: p.folders !== false,
      tagsOpen: p.tagsOpen !== false,
      zoom: normalizeZoom(p.zoom),
      panelOrder: readPanelOrder(p.panelOrder),
      columnWidths: normalizeColumnWidths(p.columnWidths),
    };
  } catch {
    return {
      accent: 'pleiades',
      theme: 'dark',
      folders: true,
      tagsOpen: true,
      zoom: 1,
      panelOrder: 'folder-list-editor-tags',
      columnWidths: { ...DEFAULT_COLUMN_WIDTHS },
    };
  }
}

function DescriptionField({ value }: { value?: string }) {
  return (
    <label className="catalog-description">
      {t('Description', 'Mô tả')}
      <textarea
        name="description"
        defaultValue={value}
        maxLength={500}
        rows={2}
        placeholder={t('Shown on hover (optional)', 'Hiện khi rê chuột (không bắt buộc)')}
      />
    </label>
  );
}

function descriptionOf(form: HTMLFormElement) {
  return String(new FormData(form).get('description') ?? '').trim();
}

function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement;
    const inputs = 'input:not([type="radio"]):not(:disabled), input[type="radio"]:checked, textarea';
    ref.current?.querySelector<HTMLElement>(`${inputs}, select, button:not(.dialog-close)`)?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (ref.current?.closest('[inert]') || event.isComposing || event.keyCode === 229) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        closeRef.current();
      }
      // WebKitGTK reports Shift+Tab as key "Unidentified" with code "Tab".
      if (event.key !== 'Tab' && event.code !== 'Tab') return;
      const elements = Array.from(
        ref.current?.querySelectorAll<HTMLElement>(
          `button:not(:disabled), ${inputs}, select, a[href], [tabindex="0"]`
        ) || []
      );
      const first = elements[0];
      const last = elements[elements.length - 1];
      // Native window controls stay usable while a dialog is open. Restore
      // modal focus when Tab resumes after minimize or a failed close.
      if (!ref.current?.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      } else if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener('keydown', keydown, true);
    return () => {
      document.removeEventListener('keydown', keydown, true);
      previous?.focus();
    };
  }, []);
  return (
    <div
      className="dialog-backdrop"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title" ref={ref}>
        <IconButton className="dialog-close" label={t('Close dialog', 'Đóng hộp thoại')} onClick={onClose}>
          <X size={19} />
        </IconButton>
        <h2 id="dialog-title">{title}</h2>
        {children}
      </div>
    </div>
  );
}

export default function App() {
  const [preferences] = useState(getPreferences);
  const [fonts, setFonts] = useState(() => readFonts(initial?.fonts));
  const [theme, setTheme] = useState(preferences.theme);
  const [accent, setAccent] = useState(preferences.accent);
  const overrides = useMemo(() => {
    const color = accentColor(accent, theme);
    return {
      typography: fonts,
      window: { titlebarHeight: 36 },
      appearance: {
        mode: theme,
        workspaceGap: 4,
        workspaceInset: 8,
        panelRadius: 8,
        ...(color && { accent: color }),
      },
    };
  }, [theme, accent, fonts]);

  return (
    <ThemeProvider defaults={pleiadesThemeDefaults} overrides={overrides}>
      <NotesWorkspace
        preferences={preferences}
        fonts={fonts}
        setFonts={setFonts}
        theme={theme}
        setTheme={setTheme}
        accent={accent}
        setAccent={setAccent}
      />
    </ThemeProvider>
  );
}

type Preferences = ReturnType<typeof getPreferences>;

function NotesWorkspace({
  fonts,
  setFonts,
  preferences,
  theme,
  setTheme,
  accent,
  setAccent,
}: {
  fonts: Fonts;
  setFonts: (fonts: Fonts) => void;
  accent: string;
  setAccent: (accent: string) => void;
  preferences: Preferences;
  theme: Preferences['theme'];
  setTheme: (theme: Preferences['theme']) => void;
}) {
  const [language, setLanguage] = useState(currentLanguage);
  useEffect(() => {
    if (native) void invoke('set_language', { language }).catch((error) => console.error(error));
  }, [language]);
  const [section, setSection] = useState(startup.get('settings') || 'general');
  const [foldersExpanded, expandFolders] = useState(true);
  const [busyPeer, setBusyPeer] = useState(false);
  const activeEditor = useRef<Editor | null>(null);
  const [statsEditor, setStatsEditor] = useState<Editor | null>(null);
  const plannerTask=useRef<{id:string;ordinal:number;revision:number}|null>(null);
  const pendingCursor = useRef<{ id: string; pos?: number } | null>(null);
  const [foldersOpen, setFoldersOpen] = useState(preferences.folders);
  const [tagsOpen, setTagsOpen] = useState(preferences.tagsOpen);
  const [compactTagsOpen, setCompactTagsOpen] = useState(false);
  const [panelOrder, setPanelOrder] = useState(preferences.panelOrder);
  const [columnWidths, setColumnWidths] = useState(preferences.columnWidths);
  const [shell, setShell] = useState<HTMLDivElement | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: document.documentElement.clientWidth,
    innerWidth: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
  }));
  const [focus, setFocus] = useState(startup.has('note'));
  const [popup, setPopup] = useState<Popup | null>(null);
  const closePopup = useCallback(() => setPopup(null), []);
  const [notesScroller, setNotesScroller] = useState<HTMLDivElement | null>(null);
  const [reviewDrafts,setReviewDrafts]=useState<Record<string,string>>({});
  const [reading,setReading]=useState<string[]>(initial?.reading??[]);
  const [plannerDepth,setPlannerDepth]=useState<number>();
  const [project,setProject]=useState('');
  const [priorities,setPriorities]=useState<Record<string,string[]>>(initial?.priorities??{});
  const [startHere, setStartHere] = useState(initial?.startHere === true);
  const [plannerKey, resetPlanner] = useState(0);
  const [planning, setPlanning] = useState(startHere && !startup.toString());
  const [view, setView] = useState<View>(initialView as View);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<SortOrder>('created');
  const [filters, setFilters] = useState<Filters>({ tags: [] });
  const history = useRef<{ back: Visit[]; forward: Visit[] }>({ back: [], forward: [] });
  const [menu, setMenu] = useState<'sort' | 'browse' | null>(null);
  const [modal, setModal] = useState<Modal>(detached ? { type: 'settings' } : null);
  const [fieldError, setFieldError] = useState<{ field: string; message: string }>();
  const [folderQuery, filterFolders] = useState('');
  const closePanel = () => { setModal(null); closePopup(); };
  useEffect(() => {
    setFieldError(undefined);
    filterFolders('');
  }, [modal?.type]);
  const inline = modal && ['tag','deadline','move','folder','search'].includes(modal.type);
  const [folderIcons, setFolderIcons] = useState(() => readFolderIcons(initial?.folderIcons));
  const [needsReload, setNeedsReload] = useState(false);
  const [restoredPath, setRestoredPath] = useState(() => {
    try { return sessionStorage.getItem('notes.restoreCopy'); } catch { return null; }
  });
  useEffect(() => { try { sessionStorage.removeItem('notes.restoreCopy'); } catch { /* Storage unavailable. */ } }, []);
  const [toast, setToast] = useState<Toast | null>(null);
  const {
    zoom,
    ready: zoomReady,
    zoomIn,
    zoomOut,
    resetZoom,
    setZoom,
    canZoomIn,
    canZoomOut,
  } = useAppZoom({
    initialZoom: preferences.zoom,
    onError: (message) => setToast({ message: t(message, 'Không thể đổi mức thu phóng.') }),
  });
  const writing = useRef(false);
  const [operationBusy, setOperationBusy] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Measure logical layout pixels, including WebKit page zoom. Stored widths
  // remain the user's preference when a small window temporarily clamps them.
  useLayoutEffect(() => {
    if (!shell) return;
    // Breakpoints refer to the window, including the floating Core border.
    // Use layout pixels so native and CSS zoom keep the same thresholds.
    const frame = shell.closest<HTMLElement>('.window-frame') ?? shell;
    const measure = () => {
      const width = frame.offsetWidth;
      const innerWidth = shell.clientWidth;
      const height = shell.clientHeight;
      setViewport((previous) =>
        previous.width === width && previous.innerWidth === innerWidth && previous.height === height
          ? previous : { width, innerWidth, height }
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(shell);
    observer.observe(frame);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [shell]);
  const narrow = viewport.width < LIST_BREAKPOINT;
  const browseFolders = viewport.width < FOLDERS_BREAKPOINT;
  const [listRequested, setListRequested] = useState(startup.has('blank'));
  const [previewSearch, setPreviewSearch] = useState(false);
  const [matchHost, setMatchHost] = useState<HTMLDivElement | null>(null);
  const temporaryList = previewSearch || modal?.type === 'search';
  const hideNavigation = focus && !temporaryList;
  const listOnly = narrow && (temporaryList || (listRequested && !focus));
  useEffect(() => {
    if (!narrow) setListRequested(false);
  }, [narrow]);
  const automatic = automaticWidths(viewport.width);
  const columns = { foldersOpen, innerWidth: viewport.innerWidth, tagsOpen: browseFolders ? compactTagsOpen : tagsOpen };
  const layout = fitColumnWidths(viewport.width, columnWidths, { ...columns, focus: hideNavigation });
  // Off-screen panels retain their fitted widths so closing a clamped column
  // starts at the same position it had while visible.
  const listLayout = hideNavigation
    ? fitColumnWidths(viewport.width, columnWidths, { ...columns, focus: false })
    : layout;
  const showFolders = listLayout.foldersFull;
  const showNotes = layout.notesVisible || listOnly;
  const panels = panelPositions(panelOrder, layout.tagsVisible, showNotes);

  useEffect(() => (notesScroller ? installSmoothScroll(notesScroller) : undefined), [notesScroller]);
  const notification = toast && (
    <div className="toast" data-kind={toast.kind} role={toast.kind === 'error' ? 'alert' : 'status'}>
      {toast.kind === 'success' ? <Check size={17} /> : <CircleAlert size={17} />}
      <span>{toast.message}</span>
      {toast.action && (
        <button className="toast-action" onClick={toast.action}>
          {toast.actionLabel}
        </button>
      )}
      {toast.destination && (
        <button className="toast-action" onClick={toast.destination}>
          {t('Open folder', 'Mở thư mục')}
        </button>
      )}
      <button
        className="toast-close"
        aria-label={t('Dismiss notification', 'Đóng thông báo')}
        onClick={() => setToast(null)}
      >
        <X size={15} />
      </button>
    </div>
  );
  const onWindowError = (message: string) => setToast({ kind: 'error', message });

  const languagePicker = (
    <div className="theme-switch" role="group" aria-label={t('Language', 'Ngôn ngữ')}>
      {(['en', 'vi'] as const).map((code) => (
        <ToggleButton
          key={code}
          variant="ghost"
          lang={code}
          pressed={language === code}
          onClick={() => {
            changeLanguage(code);
            setLanguage(code);
          }}
        >
          {code === 'en' ? 'English' : 'Tiếng Việt'}
        </ToggleButton>
      ))}
    </div>
  );

  const themePicker = (
    <>
      <div className="setting-row">
        <div>
          <strong>{t('Theme', 'Chủ đề')}</strong>
          <p>{t('Choose a light or dark theme.', 'Chọn ánh sáng cho góc viết.')}</p>
        </div>
        <div className="theme-switch" role="group" aria-label={t('Appearance', 'Giao diện')}>
          <ToggleButton
            variant="ghost"
            pressed={theme === 'light'}
            aria-label={t('Light theme', 'Giao diện sáng')}
            onClick={() => setTheme('light')}
          >
            <Sun size={16} />
            {t('Light', 'Sáng')}
          </ToggleButton>
          <ToggleButton
            variant="ghost"
            pressed={theme === 'dark'}
            aria-label={t('Dark theme', 'Giao diện tối')}
            onClick={() => setTheme('dark')}
          >
            <Moon size={16} />
            {t('Dark', 'Tối')}
          </ToggleButton>
        </div>
      </div>
      <AccentPicker value={accent} onChange={setAccent} theme={theme} />
    </>
  );

  const [starterAdded, setStarterAdded] = useState(initial?.starterAdded === true);
  const [started, setStarted] = useState(!native || initial != null);
  const templateLabel = t('Template note', 'Mẫu ghi chú');
  const [display, setDisplay] = useState<Record<string, boolean>>(() => {
    const saved = initial?.display;
    return {
      details: saved?.details ?? saved?.preview ?? true,
      date: saved?.date ?? true,
      folder: saved?.folder ?? true,
      tags: saved?.tags ?? true,
      allRows: saved?.allRows ?? false,
    };
  });
  const [print, setPrint] = useState<PrintOptions | undefined>(initial?.print);
  const [stats, setStats] = useState<Record<string, number>>();
  const [affected, setAffected] = useState<number>();
  const [destination, setDestination] = useState(QUICK);
  const [find,setFind]=useState<FindRequest>();
  const [session,searchSession]=useState<(Visit & {focus:boolean;listOnly:boolean})>();
  const [searchText,setSearchText]=useState('');
  const [phrase,setPhrase]=useState('');
  const globalInput=useRef<HTMLInputElement>(null);
  const [searchComposing, setSearchComposing]=useState(false);
  const recent=useRef<string[]>([]);
  const restoreScroll=useRef<{id:string;top:number}|null>(null);
  useEffect(()=>{
    if(searchComposing)return;
    const timer=setTimeout(()=>setPhrase(searchText.trim()),100);
    return ()=>clearTimeout(timer);
  },[searchText,searchComposing]);
  const searching=!!session && !!phrase;
  const quietTags = true;
  const showTags = !searching && display.details && display.tags;
  const rowHeight = searching?98:36 + (display.date ? 16 : 0);
  const criteria = useMemo(() => searching
    ? {view:'all' as const, sort:'updated' as const, filters:{tags:[],texts:[[phrase]]},query:''}
    : ({ view, sort, filters, query }), [view, sort, filters, query, searching, phrase]);
  const {
    info: workspace,
    selected: current,
    templates,
    refreshTemplates,
    openTemplate,
    activeTemplate,
    saveStatus,
    saveError,
    queue,
    edit,
    createOrReuse,
    total,
    rows,
    tagIndex,
    listHeight,
    listPosition,
    notes,
    ids,
    selectAll,
    select,
    clearSelection,
    backlinks,
    setOffset,
    reveal,
    reload,
    loaded,
    open,
  } = useLibrary(criteria, notesScroller, viewport.height, rowHeight, showTags, display.allRows, onWindowError, planning, quietTags);
  const templateView=view==='templates' && !session && modal?.type !== 'search';
  const [templateQuery,filterTemplates]=useState('');
  const selected = current?.template ? undefined : current;
  useEffect(()=>{
    if(selected && !selected.archivedAt && !planning && !detached)
      setReading(ids=>ids[0]===selected.id?ids:[selected.id,...ids.filter(id=>id!==selected.id)].slice(0,12));
    if(selected && !selected.archivedAt) recent.current=[selected.id,...recent.current.filter(id=>id!==selected.id)].slice(0,40);
    setFind(undefined);
    if(restoreScroll.current?.id===current?.id && restoreScroll.current){
      const page=document.querySelector('.editor-page-scroll');
      if(page) page.scrollTop=restoreScroll.current.top;
      restoreScroll.current=null;
    }
  },[current?.id]);
  useEffect(()=>{
    if(searching && selected && notes.some(n=>n.id===selected.id)) setFind({id:selected.id,term:phrase,passive:true});
  },[selected?.id,phrase,searching]);
  const refreshDue = useEffectEvent(() => {
    if (!queue.pending && !queue.dragging && !writing.current && !modal) reload(true);
  });
  useEffect(() => {
    if (![filters.deadline, ...(filters.deadlineSets?.flat() ?? [])].some(d => d === 'soon' || d === 'overdue')) return;
    const timer = window.setInterval(refreshDue, 60_000);
    return () => window.clearInterval(timer);
  }, [filters.deadline, filters.deadlineSets]);
  const folderNames = useMemo(
    () => new Map(workspace.folders.map((f) => [f.id, f.name])),
    [workspace.folders]
  );
  const multiple = ids.size > 1;
  const targets = notes.filter((n) => ids.has(n.id));
  const [aggregate, setAggregate] = useState<{
    ids: Set<string>;
    pinned: number;
    tags: Record<string, number>;
  }>();
  const partial = targets.length !== ids.size;
  useEffect(() => {
    if (!partial || !ids.size) {
      // Drop the previous ID set after leaving a large cross-page selection.
      setAggregate(undefined);
      return;
    }
    let current = true;
    void request<{ pinned: number; tags: Record<string, number> }>({ op: 'selection', ids: [...ids] })
      .then((result) => {
        if (current) setAggregate({ ids, ...result });
      })
      .catch(onWindowError);
    return () => {
      current = false;
    };
  }, [ids, partial, workspace]);
  const allPinned = partial
    ? aggregate?.ids === ids && aggregate.pinned === ids.size
    : targets.every((n) => n.pinned);
  const tagged = (id: string) =>
    partial && aggregate?.ids === ids
      ? (aggregate.tags[id] ?? 0)
      : targets.filter((n) => n.tagIds.includes(id)).length;
  const countLabel = ids.size + t(' selected', ' đã chọn');
  const openSettings = async (key = 'general') => {
    if (native && (await task<boolean>('focusSettings').catch(report))) return;
    setSection(key);
    setModal({ type: 'settings' });
  };
  const settingsClick = () => void openSettings();
  const openWindow = (id?: string) =>
    void task('new', { id, template:templates.some(t=>t.id===id), folder: view.startsWith('folder:') ? view.slice(7) : undefined }).catch(report);
  const changeSettingsWindow = async () => {
    try {
      await prefsWrite.current;
      await task(detached ? 'attach' : 'settings', { section });
      if (!detached) setModal(null);
    } catch (err) {
      report(err);
    }
  };
  const report = (err: unknown) => {
    const message = String(err);
    if (message.includes('Multiple states in one group')) {
      onWindowError(t('Keep just one tag from this group on each note before switching to Dynamic.',
        'Hãy giữ tối đa một thẻ của nhóm trên mỗi ghi chú trước khi đổi sang Dynamic.'));
    } else if (message.includes('A timer still uses this group')) {
      onWindowError(t('This group still has timer history.', 'Nhóm này vẫn còn lịch sử đếm giờ.'));
    } else if (message.includes('Stop the timer first')) {
      onWindowError(t('Stop the timer first.', 'Hãy dừng đồng hồ trước.'));
    } else if (message.includes('A deadline still uses this group')) {
      onWindowError(t('Remove deadlines or unlink their completion states before changing this group.',
        'Hãy gỡ hạn hoặc bỏ liên kết trạng thái hoàn thành trước khi đổi nhóm này.'));
    } else onWindowError(message);
  };
  const focusId = useRef('');
  const prefsWrite = useRef(Promise.resolve());
  const lastPrefs = useRef<Record<string, unknown> | null>(null);
  const receiving = useRef<Record<string, unknown>>({});
  useEffect(() => {
    if (started) {
      void refreshTemplates();
      if (native) void task('ready').catch(report);
    }
  }, [started, refreshTemplates]);
  useLayoutEffect(() => {
    if (!started || !zoomReady) return;
    const value = {
      fonts,
      language,
      theme,
      accent,
      folders: foldersOpen,
      tagsOpen,
      starterAdded, startHere, priorities, reading,
      folderIcons,
      panelOrder,
      columnWidths,
      zoom,
      display,
      print,
    };
    if (!native) {
      try {
        localStorage.setItem('notes.preferences.v2', JSON.stringify(value));
      } catch (err) {
        report(err);
      }
      return;
    }
    const patch = Object.fromEntries(
      Object.entries(value).filter(([key, v]) => {
        if (key in receiving.current && JSON.stringify(receiving.current[key]) === JSON.stringify(v)) {
          delete receiving.current[key];
          return false;
        }
        return !lastPrefs.current || JSON.stringify(lastPrefs.current[key]) !== JSON.stringify(v);
      })
    );
    const first = !lastPrefs.current;
    lastPrefs.current = value;
    if (!Object.keys(patch).length || (first && initial && initial.zoom !== undefined)) return;
    prefsWrite.current = prefsWrite.current
      .catch(() => {})
      .then(() => request<void>({ op: 'preferences', value, patch }));
    void prefsWrite.current.catch(report);
  }, [
    fonts,
    starterAdded, startHere, priorities, reading,
    started,
    language,
    theme,
    accent,
    foldersOpen,
    tagsOpen,
    folderIcons,
    panelOrder,
    columnWidths,
    zoom,
    zoomReady,
    display,
    print,
  ]);
  useEffect(() => {
    if (!toast || toast.kind === 'error') return;
    const id = setTimeout(
      () => setToast(null),
      toast.action || toast.destination ? 8000 : 4500
    );
    return () => clearTimeout(id);
  }, [toast]);
  // Focus in the same commit as the keyed editor. A deferred focus can
  // steal the caret back after the user has already started typing below.
  useLayoutEffect(() => {
    if (operationBusy || !current || focusId.current !== current.id) return;
    focusId.current = '';
    const el = document.querySelector<HTMLElement & { editor?: import('@tiptap/core').Editor }>(
      '.editor-title'
    );
    el?.focus();
    if (el?.textContent) el.editor?.commands.selectAll();
  }, [current, operationBusy]);
  useEffect(() => {
    if (modal?.type === 'delete') {
      let active = true;
      setAffected(undefined);
      void request<number>({ op: 'affected', ids: [...modal.ids] })
        .then(n => { if (active) setAffected(n); })
        .catch(err => { if (active) report(err); });
      return () => { active = false; };
    }
    if (modal?.type === 'settings' && native) void showStats().catch(report);
    if (modal?.type === 'deleteFolder') setDestination(QUICK);
  }, [modal]);
  async function showStats() {
    setStats(await request<Record<string, number>>({ op: 'stats' }));
  }
  const beforeClose = useCallback(async () => {
    if (writing.current || document.querySelector('.print-source,.diagram-label,.math-dialog[open]')) return false;
    try {
      await queue.flush();
      await prefsWrite.current;
      return !queue.pending;
    } catch {
      setToast({ message: t('Retry before closing', 'Hãy thử lưu lại trước khi đóng') });
      return false;
    }
  }, [queue]);
  const applyChange = useEffectEvent(({ op, value }: { op: string; value: Record<string, any> }) => {
    if (op === 'preferences') {
      if (!value) return;
      Object.assign(receiving.current, value);
      if (value.theme) setTheme(value.theme);
      if (value.accent) setAccent(value.accent);
      if (value.language) {
        changeLanguage(value.language);
        setLanguage(value.language);
      }
      if (value.display) setDisplay(value.display);
      if (value.fonts) setFonts(readFonts(value.fonts));
      if (value.columnWidths) setColumnWidths(normalizeColumnWidths(value.columnWidths));
      if (value.panelOrder) setPanelOrder(readPanelOrder(value.panelOrder));
      if (Array.isArray(value.reading)) setReading(value.reading);
      if ('priorities' in value) setPriorities(value.priorities);
      if ('startHere' in value) setStartHere(value.startHere);
      if (value.starterAdded) setStarterAdded(true);
      if (value.folderIcons) setFolderIcons(readFolderIcons(value.folderIcons));
      if (value.zoom) setZoom(value.zoom);
      if ('print' in value) setPrint(value.print);
      if ('folders' in value) setFoldersOpen(value.folders);
      if ('tagsOpen' in value) setTagsOpen(value.tagsOpen);
    } else {
      if (['saveTemplate', 'deleteTemplate', 'toTemplate','toNote','removeTag','removeFolder', 'import'].includes(op)) void refreshTemplates();
      if (!detached && op !== 'saveTemplate' && op !== 'deleteTemplate') reload(true);
    }
  });
  const preparePeer = useEffectEvent(async (token: string) => {
    setBusyPeer(true);
    let ok = false;
    try {
      ok = await beforeClose();
    } catch {
      ok = false;
    }
    await task('ack', { token, ok }).catch(report);
  });
  useEffect(() => {
    const clear = [
      onNative<{ op: string; value: Record<string, any> }>('change', (v) => applyChange(v)),
      onNative<string>('prepare', (v) => void preparePeer(v)),
      onNative<{ reset: boolean }>('resume', (v) => {
        if (v.reset) location.replace(location.pathname + (detached ? '?settings=backup' : ''));
        else setBusyPeer(false);
      }),
      onNative<string>('attach', (v) => {
        setSection(v);
        setModal({ type: 'settings' });
      }),
    ];
    const message = (e: MessageEvent) => {
      if (!native && e.origin === location.origin && typeof e.data?.section === 'string') {
        setSection(e.data.section);
        setModal({ type: 'settings' });
      }
    };
    window.addEventListener('message', message);
    return () => {
      clear.forEach((f) => f());
      window.removeEventListener('message', message);
    };
  }, []);
  async function coordinated(op: 'backup' | 'restore') {
    if (!native) return null;
    await prefsWrite.current;
    await task('prepare');
    let reset = false;
    try {
      const path = await exchange({ op });
      reset = op === 'restore' && !!path;
      return path;
    } finally {
      await task('resume', { reset });
    }
  }
  const quit = async () => {
    if (!(await beforeClose())) return;
    try {
      await task('prepare');
      await task('quit');
    } catch (e) {
      await task('resume').catch(report);
      report(e);
    }
  };
  async function run(work: () => Promise<void>) {
    if (writing.current) return;
    writing.current = true;
    try {
      await queue.flush();
      setOperationBusy(true);
      await work();
    } catch (e) {
      report(e);
    } finally {
      writing.current = false;
      setOperationBusy(false);
    }
  }
  function changeView(next: View, options: Filters = { tags: [] }, term = '') {
    setPlanning(false);
    filterTemplates('');
    searchSession(undefined);
    setSearchComposing(false); setSearchText(''); setPhrase(''); setFind(undefined);
    if (queue.pending) void queue.flush().catch(report);
    setListRequested(narrow);
    clearSelection();
    setView(next);
    setFilters(options);
    setQuery(term);
    setMenu(null);
    reveal();
  }
  const showToday = () => openProject('');
  const openProject = (id:string) => void run(async () => {
    setProject(id);
    setPlannerDepth(undefined);
    resetPlanner(key=>key+1);
    changeView('all');
    setFocus(false);
    setListRequested(false);
    setPlanning(true);
  });
  function toggleTag(id: string) {
    changeView(templateView ? 'all' : view, { ...filters, tags: toggleFilter(filters.tags, workspace.tagGroups, id) }, query);
  }
  const mutate = (r: BatchOperation | { op: string; [key: string]: unknown }, done?: (data: any) => void) =>
    void run(async () => {
      const result = await request(r);
      if (r.op === 'delete') setToast(null);
      if (modal?.type === 'deadline' || modal?.type === 'tag') closePopup();
      setModal(null);
      if (r.op === 'removeFolder' || r.op === 'removeTag') await refreshTemplates();
      reload(['pin','assign','tag','timer','advance','resetSprints'].includes(r.op));
      if (r.op === 'archive' || r.op === 'delete' || r.op === 'removeFolder') {
        setTimeout(() => {
          if (!queue.dragging && !queue.pending) void request({ op: 'idle' }).catch(report);
        }, 2000);
      }
      done?.(result);
    });
  const moveNotes = (keys: Set<string>, target: string) => {
    mutate({ op: 'move', target, ids: [...keys] }, (moves: Move[]) => {
      if (!moves.length) return;
      const folder = folderNames.get(target);
      setToast({
        kind: 'success',
        message: t(
          'Moved ' + moves.length + ' to ' + folder,
          'Đã chuyển ' + moves.length + ' ghi chú vào ' + folder
        ),
        actionLabel: t('Undo', 'Hoàn tác'),
        action: () => {
          setToast(null);
          mutate({ op: 'undo', moves }, (n) =>
            setToast({
              message: t('Returned ', 'Đã chuyển về ') + n + t(' notes', ' ghi chú'),
              kind: 'success',
            })
          );
        },
        destination: () => {
          setToast(null);
          changeView(('folder:' + target) as View);
          reveal(moves[0].id);
        },
      });
    });
  };
  const archiveNotes = (keys: Set<string>) => {
    const batch = [...keys];
    mutate({ op: 'archive', ids: batch }, () => setToast({
      kind: 'success', message: t('Archived', 'Đã lưu trữ') + ' · ' + batch.length,
      actionLabel: t('Undo', 'Hoàn tác'),
      action: () => mutate({ op: 'unarchive', ids: batch }, () => {
        setToast(null);
        reveal(batch[0]);
      }),
    }));
  };
  const convertTemplates=(keys:Set<string>)=>void run(async()=>{
    const batch=[...keys];
    const versions=await request<Record<string,number>>({op:'toTemplate',ids:batch,untitled:t('Untitled template','Mẫu chưa đặt tên')});
    clearSelection();
    await refreshTemplates();
    reload();
    setToast({kind:'success',message:t('Converted to templates','Đã chuyển thành mẫu')+' · '+batch.length,
      actionLabel:t('Undo','Hoàn tác'),action:()=>void run(async()=>{
        await request({op:'toNote',ids:batch,versions,undo:true});
        setToast(null);
        await refreshTemplates();
        changeView('all');reveal(batch[0]);
      })});
  });
  const drag = useNoteDrag(queue, ids, moveNotes, convertTemplates, archiveNotes);
  const createInFolder = (id: string) =>
    void run(async () => {
      const noteId = await createOrReuse(id, filters.tags);
      focusId.current = noteId;
      changeView(`folder:${id}`, { tags: filters.tags });
      setListRequested(false);
      reveal(noteId);
    });
  const createNote = () => createInFolder(view.startsWith('folder:') ? view.slice(7) : QUICK);
  const rename = (id: string) => {
    focusId.current = id;
    clearSelection();
    setListRequested(false);
    void open(id);
  };
  const visit = (): Visit => ({
    id: current?.id ?? '',
    view,
    filters,
    query,
    sort,
    list: listPosition(),
    page: document.querySelector('.editor-page-scroll')?.scrollTop ?? 0,
  });
  const navigate = (id: string, dest?: Visit, taskRow?:import('./lib/planner').Planned) =>
    void run(async () => {
      if (native && (await task<boolean>('focusExisting', { id }))) return;
      if (templates.some(item=>item.id===id)) {
        if(!dest && current) {history.current.back.push(visit());history.current.forward=[];}
        changeView('templates');reveal(id);setListRequested(false);return;
      }
      const { note } = await getNote(id).catch(() => {
        throw Error(t('Note not found', 'Không tìm thấy ghi chú'));
      });
      if(planning && !dest) {
        setPlannerDepth(history.current.back.length);
        plannerTask.current=taskRow??null;
      }
      else if (!dest && current) {
        history.current.back.push(visit());
        history.current.forward = [];
      }
      changeView(
        dest?.view ?? (note.archivedAt ? 'archive' : (('folder:' + note.folderId) as View)),
        dest?.filters,
        dest?.query
      );
      if (dest) setSort(dest.sort);
      setListRequested(false);
      reveal(id, 0, dest?.list);
    });
  const returnToPlanner = () => void run(async()=>{
    if(plannerDepth===undefined)return;
    history.current.back.splice(plannerDepth);
    history.current.forward=[];
    changeView('all');
    setFocus(false);
    setListRequested(false);
    setPlanning(true);
    setPlannerDepth(undefined);
  });
  const travel = (direction: 'back' | 'forward') => {
    if(direction==='back' && plannerDepth!==undefined && history.current.back.length<=plannerDepth)
      return returnToPlanner();
    const dest = history.current[direction].pop();
    if (dest) {
      history.current[direction === 'back' ? 'forward' : 'back'].push(visit());
      navigate(dest.id, dest);
    }
  };
  const changeTags = (keys: Set<string>, remove?: string, add?: string) => {
    if (current?.template && keys.has(current.id)) {
      edit(current.id, {tagIds:assignTag(current.tagIds,workspace.tagGroups,remove,add)});
      return;
    }
    const tag = add && tagIndex.get(add)?.tag;
    const request = { op: 'assign', ids: [...keys], remove, add };
    if (tag && tagIndex.get(tag.id)?.kind === 'temporal') {
      const note = keys.size === 1 ? notes.find((n) => keys.has(n.id)) : undefined;
      setModal({ type: 'deadline', tag, value: note?.deadlines?.[tag.id], request });
    } else mutate(request);
  };
  const dragTag = useTagDrag(queue, (id, tag) => {
    if (current?.template && current.id === id) {
      changeTags(new Set([id]), undefined, tag);
    } else {
      // Drop on just this note, even when several cards are selected.
      // A time tag starts without a deadline until its chip is configured.
      mutate({ op: 'assign', ids: [id], add: tag });
    }
  });
  const patchNotes = (keys: Set<string>, patch: { pinned: boolean }) =>
    mutate({ op: 'pin', ids: [...keys], value: patch.pinned });
  const restoreNotes = (keys: Set<string>) =>
    mutate({ op: 'unarchive', ids: [...keys] }, () => {
      changeView('all');
      reveal([...keys][0]);
    });
  const backup = () =>
    void run(async () => {
      const result = await coordinated('backup');
      if (result) setToast({ kind: 'success', message: result });
    });
  const restore = () =>
    void run(async () => {
      const path = await coordinated('restore');
      if (path) {
        // Only the window that started the restore should display the safety-copy path.
        try { sessionStorage.setItem('notes.restoreCopy', path); }
        catch { setRestoredPath(path); setNeedsReload(true); return; }
        location.replace(location.pathname + (detached ? '?settings=backup' : ''));
      }
    });
  const importFiles = () =>
    void run(async () => {
      const { importNotes } = await import('./lib/transfer');
      const n = await importNotes(view.startsWith('folder:') ? view.slice(7) : QUICK);
      if (n) {
        setModal(null);
        changeView('all');
        setToast({ kind: 'success', message: t('Imported ', 'Đã nhập ') + n + t(' notes', ' ghi chú') });
      }
    });
  const exportFolder = (id: string) =>
    void run(async () => {
      const all = await queryIds({ view: ('folder:' + id) as View, sort, filters: { tags: [] }, query: '' });
      const archived = await queryIds({
        view: 'archive',
        sort,
        filters: { tags: [], folder: id },
        query: '',
      });
      if (!all.length && !archived.length) throw Error(t('Empty folder', 'Thư mục trống'));
      setModal({ type: 'export', ids: new Set([...all, ...archived]) });
    });
  const closeSearch=()=>{
    if(!session) return;
    restoreScroll.current={id:session.id,top:session.page};
    changeView(session.view,session.filters,session.query);
    setSort(session.sort); setFocus(session.focus); setListRequested(session.listOnly);
    reveal(session.id,0,session.list);
    if(current?.id===session.id){
      const page=document.querySelector('.editor-page-scroll');
      if(page)page.scrollTop=session.page;
      restoreScroll.current=null;
    }
  };
  const launch=(mode:'find'|'body'|'quick'|'command')=>{
    setMenu(null);
    if(mode==='quick'||mode==='command') {setModal({type:'palette',mode});return;}
    const editor=activeEditor.current;
    const selection=editor?.state.selection;
    const term=selection && !selection.empty ? editor!.state.doc.textBetween(selection.from,selection.to,' ').slice(0,512) : '';
    if(mode==='find'){
      if(current) setFind({id:current.id,term:term||find?.term||''});
      return;
    }
    if(!session){
      setPlanning(false);
      clearSelection();
      searchSession({...visit(),id:current?.id??'',focus,listOnly});
      setSearchText(term);
    }
    setFocus(false);setListRequested(narrow);
    requestAnimationFrame(()=>{globalInput.current?.focus();globalInput.current?.select();});
  };
  // The first key can arrive as soon as the empty workspace becomes visible.
  // Keep one listener and read the current committed state, including loaded.
  const hotkeys = useEffectEvent((event: KeyboardEvent) => {
    if ((event.defaultPrevented && !event.ctrlKey && !event.metaKey) || document.querySelector('.math-dialog[open],.diagram-label,.media-overlay,.editor-popover')) return;
    if (event.isComposing || event.keyCode === 229 || queue.composing) return;
    if (busyPeer) return;
    if (writing.current || modal || popup || !started || !loaded) {
      if ((event.ctrlKey || event.metaKey) && ['p','f'].includes(event.key.toLowerCase())) event.preventDefault();
      return;
    }
    if (event.altKey && !event.ctrlKey && !event.metaKey && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault();
      travel(event.key === 'ArrowLeft' ? 'back' : 'forward');
      return;
    }
    const mod = event.ctrlKey || event.metaKey;
    if (event.altKey && ['f', 'e', 'v', 'h'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      document.querySelector<HTMLButtonElement>('[data-menu="' + event.key.toLowerCase() + '"]')?.click();
      return;
    }
    if(mod&&event.altKey&&event.key.toLowerCase()==='n'){
      event.preventDefault();
      if(planning) document.querySelector<HTMLButtonElement>('.planner .capture-button')?.click();
      else setModal({type:'capture',destination:QUICK});
      return;
    }
    if (mod && !event.altKey) {
      const k = event.key.toLowerCase();
      if (k === 'n' && event.shiftKey) {
        event.preventDefault();
        openWindow();
        return;
      }
      if (k === ',') {
        event.preventDefault();
        settingsClick();
        return;
      }
      if (k === 'w' || k === 'q') {
        event.preventDefault();
        void (k === 'w' ? closeWindow() : quit());
        return;
      }
    }
    if (!mod) {
      if (event.key === 'Escape') {
        if(planning){changeView('all');return;}
        if(find){setFind(undefined);return;}
        if(session){closeSearch();return;}
        setMenu(null);
        clearSelection();
        setFocus(false);
        setListRequested(false);
      }
      return;
    }
    if (event.key.toLowerCase() === 'n' && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      createNote();
    }
    if (!event.altKey && ['f','p'].includes(event.key.toLowerCase())) {
      event.preventDefault();
      if(!event.repeat) launch(event.key.toLowerCase()==='f' ? event.shiftKey?'body':'find' : event.shiftKey?'command':'quick');
      return;
    }
    if (event.key.toLowerCase() === 's') {
      event.preventDefault();
      void queue.flush().catch(() => {});
    }
    if (event.key.toLowerCase() === 'e' && event.shiftKey) {
      event.preventDefault();
      if (selected) setModal({ type: 'export', ids });
    }
    if (event.key === '\\') {
      event.preventDefault();
      setFocus(false);
      if (browseFolders) setMenu((current) => (current === 'browse' ? null : 'browse'));
      else setFoldersOpen((open) => !open);
    }
  });
  useLayoutEffect(() => {
    document.addEventListener('keydown', hotkeys);
    return () => document.removeEventListener('keydown', hotkeys);
  }, []);

  useEffect(() => {
    if (!menu) return;
    const dismiss = (e: PointerEvent) => {
      if (!(e.target as HTMLElement).closest('[data-menu-anchor]')) setMenu(null);
    };
    const timer = setTimeout(() => menuRef.current?.querySelector<HTMLElement>('button')?.focus(), 0);
    document.addEventListener('pointerdown', dismiss);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('pointerdown', dismiss);
    };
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
  const openActions = (event: React.MouseEvent<HTMLElement>, label: string, items: Action[]) => {
    event.preventDefault();
    event.stopPropagation();
    setMenu(null);
    const trigger =
      event.type === 'contextmenu' || (event.target as Element).closest('a,[data-file-id]')
        ? ((event.target as Element).closest<HTMLElement>('button, a,[data-file-id], [contenteditable]') ??
          event.currentTarget)
        : event.currentTarget.closest('.editor-menu-anchor')?.querySelector<HTMLButtonElement>('.editor-format-trigger')
          ?? event.currentTarget;
    const bounds = trigger.getBoundingClientRect();
    const pointer =
      (event.type === 'contextmenu' || (event.target as Element).closest('a,[data-file-id]')) &&
      (event.clientX || event.clientY);
    setPopup({
      label,
      items,
      trigger,
      x: pointer ? event.clientX : bounds.left,
      y: pointer ? event.clientY : bounds.bottom,
    });
  };
  const setFolderIcon = (id: string, icon: FolderIconId) => {
    setFolderIcons((current) => {
      if ((current[id] ?? 'folder') === icon) return current;
      const next = { ...current };
      if (icon === 'folder') delete next[id];
      else next[id] = icon;
      return next;
    });
  };
  const editFolder = (folder?: FolderData, iconOnly = false) => {
    setMenu(null);
    expandFolders(true);
    setModal({
      type: 'folder',
      id: folder?.id,
      name: folder?.name ?? '',
      icon: (folder && folderIcons[folder.id]) ?? 'folder',
      iconOnly,
    });
  };
  const addFolder = () => editFolder();
  const changeIconLabel = t('Change icon', 'Đổi biểu tượng');
  const chooseLayout = (order: PanelOrder) => {
    setPanelOrder(order);
    setFocus(false);
  };
  const advancedSearch = () => {
    setPlanning(false);
    setMenu(null);
    setModal({ type: 'search' });
  };
  const commonActions: Action[] = [
    { label: t('New note', 'Ghi chú mới'), run: createNote },
    { label:t('Quick note','Ghi nhanh'),run:()=>setModal({type:'capture',destination:QUICK}) },
    { label: t('Add folder', 'Thêm thư mục'), run: addFolder },
    {
      label: t('Advanced search', 'Tìm kiếm nâng cao'),
      run: advancedSearch,
    },
    {
      label: t('Search notes', 'Tìm ghi chú'),
      run: () => {
        setFocus(false);
        searchRef.current?.focus();
      },
    },
    {
      label: focus ? t('Exit focus mode', 'Thoát chế độ tập trung') : t('Focus mode', 'Chế độ tập trung'),
      run: () => setFocus(!focus),
    },
    {
      label: t('Panel layout', 'Bố cục các cột'),
      icon: Columns3,
      children: layoutOptions.map((order) => ({
        label: describeLayout(order),
        checked: order === panelOrder,
        run: () => chooseLayout(order),
      })),
    },
    {label:t('Find in note','Tìm trong ghi chú'),shortcut:'Ctrl F',run:()=>launch('find')},
    {label:t('Find in all notes','Tìm nội dung toàn cục'),shortcut:'Ctrl Shift F',run:()=>launch('body')},
    {label:t('Find by title','Tìm theo tiêu đề'),shortcut:'Ctrl P',run:()=>launch('quick')},
    {label:t('Command palette','Bảng lệnh'),shortcut:'Ctrl Shift P',run:()=>launch('command')},
    { label: t('Settings and backups', 'Cài đặt và sao lưu'), run: settingsClick },
  ];
  const execute=(cmd:Command)=>{
    setModal(null);
    setFocus(false);
    if(cmd.op==='notes') return changeView('all',cmd.filters);
    if(cmd.op==='folders') return changeView(`folder:${cmd.items[0].id}`);
    if(cmd.op==='tags') return changeView('all',{tags:[cmd.items[0].id]});
    const {name,desc,group}=cmd;
    const id=crypto.randomUUID();
    if(cmd.entity==='folder'){
      if(!name || /[\\/]/.test(name) || name.length>120 || workspace.folders.some(f=>groupKey(f.name)===groupKey(name)))
        return setModal({type:'folder',name,description:desc,icon:'folder',iconOnly:false});
      return mutate({op:'folder',id,name,description:desc??''},()=>changeView(`folder:${id}`));
    }
    if(cmd.entity==='tag'){
      const key=groupKey(group);
      const policy=workspace.tagGroups?.find(p=>p.key===key);
      const draft={id:'',name,description:desc,group:groupName(group),...defaultTagColor(tags.length)};
      if(!name || name.length>64 || tags.some(tag=>!builtin(tag.id) && groupKey(tag.name)===groupKey(name)))
        return setModal({type:'tag',draft,kind:'static',newGroup:group&&!tagGroups.some(g=>groupKey(g.name)===key)?group:undefined});
      return mutate({op:'tag',...draft,id,description:desc??'',policy:{...policy,key,kind:'static',cycle:false,order:[...(policy?.order??[]),id]}});
    }
    const dest=cmd.folder?.id??currentFolder;
    if(cmd.template)return useTemplate(cmd.template,dest,name);
    if(!name)return createInFolder(dest);
    void run(async()=>{
      const note={...newNote(dest),title:name};
      await request({op:'create',note});
      changeView(`folder:${dest}`); reveal(note.id); setListRequested(false);
    });
  };
  const listActions: Action[] = [
    { label: t('Sort by date created', 'Sắp xếp theo ngày tạo'), checked: sort === 'created', run: () => setSort('created') },
    { label: t('Sort by date modified', 'Sắp xếp theo ngày chỉnh sửa'), checked: sort === 'updated', run: () => setSort('updated') },
    { label: t('Sort by title', 'Sắp xếp theo tên'), checked: sort === 'title', run: () => setSort('title') },
    ...commonActions,
  ];
  const currentFolder = current?.template
    ? current.folderId
    : view.startsWith('folder:') ? view.slice(7) : QUICK;
  // Commands run after flushing. A menu can still hold the revision from before that flush.
  const loadTemplate = async (item: Template) => {
    const active = activeTemplate();
    return active?.id === item.id ? active : readTemplate(item);
  };
  const editTemplate = (folderId: string, item?: Template) =>
    void run(async () => {
      const draft = item ? await loadTemplate(item) : blankTemplate(folderId);
      if (!item) focusId.current = draft.id;
      if (!(await openTemplate(draft))) { focusId.current=''; return; }
      setListRequested(false);
    });
  const restoreTemplate=(item:Template)=>void run(async()=>{
    const {id,revision,folderId}=await loadTemplate(item);
    await request({op:'toNote',ids:[id],versions:{[id]:revision}});
    await refreshTemplates();
    changeView(`folder:${folderId}`);reveal(id); setListRequested(false);
  });
  const previewTitle=(title:string)=>{
    try{return fillTemplate(title,new Date());}catch(e){return (e as Error).message;}
  };
  const useTemplate = (item: Template, destination=item.folderId, title?:string) =>
    void run(async () => {
      const draft=await loadTemplate(item);
      const { note, cursor } = fromTemplate(title?{...draft,title}:draft, []);
      note.folderId=destination;
      await request({ op: 'create', note });
      pendingCursor.current = { id: note.id, pos: cursor };
      changeView(('folder:' + destination) as View);
      reveal(note.id);
      setListRequested(false);
    });
  const destinations=(item:Template)=>[...workspace.folders].sort((a,b)=>Number(b.id===item.folderId)-Number(a.id===item.folderId))
    .map(f=>({label:f.name,checked:f.id===item.folderId,run:()=>useTemplate(item,f.id)}));
  const deleteTemplate = (item: Template) => {
    setModal({ type: 'deleteTemplate', item });
  };
  const confirmDeleteTemplate = (item: Template) => {
    void run(async () => {
      const active = activeTemplate();
      const editing = active?.id === item.id;
      if (!editing && native && (await task<boolean>('focusExisting', { id: item.id }))) return;
      await request({ op: 'deleteTemplate', id: item.id, revision: editing ? active.revision : item.revision });
      setModal(null);
      if (editing) reveal();
      await refreshTemplates();
    });
  };
  const finishTemplate = () => void run(async () => reveal());
  const showTemplateMenu = (event: React.MouseEvent<HTMLElement>) => {
    const item = activeTemplate();
    if (!item) return;
    openActions(event, t('Template', 'Mẫu'), [
      {
        label: t('New note from this template', 'Tạo ghi chú từ mẫu này'),
        icon: FilePlus,
        disabled: !item.revision && !queue.pending,
        children: destinations(item),
      },
      ...['date', 'time', 'cursor'].map((key) => ({
        label: '{{' + key + '}}',
        run: () => activeEditor.current?.chain().focus().insertContent('{{' + key + '}}').run(),
      })),
      {label:t('Convert back to note','Chuyển lại thành ghi chú'),disabled:!item.revision&&!queue.pending,run:()=>restoreTemplate(item)},
      { group: true, label: t('Close template', 'Đóng mẫu'), run: finishTemplate },
      ...(item.revision || queue.pending
        ? [{ label: t('Delete template', 'Xóa mẫu'), danger: true, run: () => deleteTemplate(item) }]
        : []),
    ]);
  };
  const templateAction = (): Action => ({
    label:t('New from template','Tạo ghi chú từ mẫu'),
    children:templates.length?templates.map(item=>({
      label:item.name,shortcut:folderNames.get(item.folderId),...(templateView?{children:destinations(item)}:{run:()=>useTemplate(item,currentFolder)})
    })):[{label:templateLabel,run:()=>changeView('templates')}]
  });
  const folderActions = (folder: FolderData): Action[] => [
    { label: t('Open folder', 'Mở thư mục'), run: () => changeView(`folder:${folder.id}`) },
    { label: t('New note here', 'Ghi chú mới ở đây'), icon: FilePlus, run: () => createInFolder(folder.id) },
    ...(selected && !selected.archivedAt && (multiple || selected.folderId !== folder.id) ? [{
      label: t('Move selection here', 'Chuyển ghi chú đã chọn vào đây'), icon: FolderInput,
      run: () => moveNotes(ids, folder.id),
    }] : []),
    { label: t('Export folder…', 'Xuất thư mục…'), run: () => exportFolder(folder.id) },
    { label: t('Edit folder', 'Sửa thư mục'), icon: Pencil, run: () => editFolder(folder) },
    { label: changeIconLabel, icon: Shapes, run: () => editFolder(folder, true) },
    { label: t('Add folder', 'Thêm thư mục'), icon: FolderPlus, run: addFolder },
    ...(folder.id === QUICK
      ? []
      : [
          {
            label: t('Delete folder', 'Xoá thư mục'),
            icon: Trash2,
            danger: true,
            group: true,
            run: () => setModal({ type: 'deleteFolder', id: folder.id }),
          },
        ]),
  ];
  const tags = workspace.tags;
  const tagSections = useMemo(() => groupTags(tags, workspace.tagGroups), [tags, workspace.tagGroups, language]);
  const labelsOnly=tagSections.filter(s=>s.kind==='static'&&!builtin(s.tags[0].id));
  const tagGroups = tagSections.filter(section => section.name && !builtin(section.tags[0].id));
  const groupName = (name?: string | null) =>
    tagGroups.find((section) => groupKey(section.name) === groupKey(name))?.name ?? name?.trim().normalize();
  const tagDraft = modal?.type === 'tag' ? modal : modal?.type === 'deadline' ? modal.previous : undefined;
  const draftGroup = tagDraft ? groupKey(tagDraft.newGroup ?? tagDraft.draft.group) : '';
  const draftMembers = tagGroups.find((section) => groupKey(section.name) === draftGroup)?.tags ?? [];
  const editTag = (tag?: Tag, targets?: Set<string>, replace?: string, name = '', kind=tagIndex.get(tag?.id??replace??'')?.kind??'static') => {
    setModal({
      type: 'tag',kind,newGroup:kind!=='static'&&!tag&&(!replace||builtin(replace))?'':undefined,
      draft: tag
        ? { ...tag, group: groupName(tag.group) }
        : {
            id: '',
            name,
            group: replace && !builtin(replace) ? groupName(tagIndex.get(replace)?.tag?.group) : null,
            ...defaultTagColor(tags.length),
          },
      targets,
      replace,
    });
  };

  const manageTag = (tag: Tag): Action[] => builtin(tag.id) ? [] : [
    { label: t('Edit tag', 'Sửa thẻ'), icon: Pencil, run: () => editTag(tag) },
    {
      label: t('Delete tag', 'Xoá thẻ'),
      icon: Trash2,
      danger: true,
      run: () => setModal({ type: 'removeTag', tag }),
    },
  ];
  const tagActions = (tag: Tag): Action[] => [
    { label: filters.tags.includes(tag.id) ? t('Remove filter', 'Bỏ lọc thẻ') : t('Filter by tag', 'Lọc theo thẻ'),
      icon: tagIcons[tagIndex.get(tag.id)?.kind ?? 'static'], run: () => toggleTag(tag.id) },
    ...(!selected?.archivedAt && selected
      ? [
          {
            label: t('Assign to selection', 'Gắn vào ghi chú đã chọn'),
            icon: Tags,
            disabled: tagged(tag.id) === ids.size,
            run: () => changeTags(ids, undefined, tag.id),
          },
          {
            label: t('Remove from selection', 'Gỡ khỏi ghi chú đã chọn'),
            icon: X,
            disabled: !tagged(tag.id),
            run: () => changeTags(ids, tag.id),
          },
        ]
      : []),
    ...manageTag(tag),
  ];
  const tagMenuItem = (tag: Tag) => ({
    tagGroup: tag.group ?? undefined,
    label: builtin(tag.id) ? tag.group+' · '+tag.name : tag.name,
    tagId: tag.id,
    icon: tagIcons[tagIndex.get(tag.id)?.kind ?? 'static'],
    color: tagSwatch(tag).tone,
  });
  const groupedActions = (action: (tag: Tag) => Action | undefined, sections = tagSections): Action[] =>
    sections.flatMap(({ heading, tags }) => {
      const items = tags.map(action).filter((item): item is Action => !!item);
      if (items.length) items[0].section = heading;
      return items;
    });
  const replacements = (tag: Tag, note: Note, includeAssigned = false): Action[] => {
    const keys = new Set([note.id]);
    const choice = (other: Tag): Action | undefined => {
      if(tagIndex.get(other.id)?.kind!==tagIndex.get(tag.id)?.kind||other.id==='builtin:draft')return;
      const checked = note.tagIds.includes(other.id);
      if (other.id === tag.id || (checked && !includeAssigned)) return;
      if(builtin(other.id) && !builtin(tag.id)) return;
      return { ...tagMenuItem(other), checked, run: () => changeTags(keys, tag.id, other.id) };
    };
    const quick = tag.group && !includeAssigned;
    const sameGroup = (section: (typeof tagSections)[number]) =>
      groupKey(section.name) === groupKey(tag.group);
    const items = groupedActions(choice, quick ? tagSections.filter(sameGroup) : tagSections);
    if (quick && tagIndex.get(tag.id)?.kind !== 'dynamic') {
      const others = groupedActions(
        choice,
        tagSections.filter((section) => !sameGroup(section))
      );
      if (others.length) items.push({ label: t('Other groups', 'Nhóm khác'), icon: Tags, children: others });
    }
    items.push({
      label: t('New tag…', 'Thẻ mới…'),
      group: true,
      icon: Plus,
      run: () => editTag(undefined, keys, tag.id),
    });
    return items;
  };
  const attachedTagActions = (tag: Tag, note: Note): Action[] => {
    const keys = new Set([note.id]);
    return [
      {
        label: t('Show tagged notes', 'Xem ghi chú cùng thẻ'),
        icon: Tags,
        run: () => changeView('all', { tags: [tag.id] }),
      },
      {
        label: t('Replace tag', 'Đổi sang thẻ khác'),
        icon: ArrowLeftRight,
        children: replacements(tag, note, true),
      },
      ...(tagIndex.get(tag.id)?.kind === 'temporal' ? [{
        label: t('Set deadline', 'Đặt hạn'),
        icon: Pencil,
        run: () => changeTags(keys, undefined, tag.id),
      }] : []),
      ...(tagIndex.get(tag.id)?.group?.countSprints ? [{
        label:t('Reset Sprint Count','Đặt lại Sprint Count'),run:()=>setModal({type:'resetSprints',tag,note:note.id})
      }]:[]),
      { label: t('Remove from note', 'Gỡ khỏi ghi chú'), icon: X, run: () => changeTags(keys, tag.id) },
      ...manageTag(tag),
    ];
  };
  const recentTags = useRef<string[]>([]);
  const pickTags = (targets: Set<string>) => setPopup(p => p && ({...p, targets, label: t('Tags','Thẻ')}));
  const assignTags = (event: React.MouseEvent<HTMLElement>, targets: Set<string>) => {
    openActions(event, t('Tags','Thẻ'), []);
    pickTags(targets);
  };
  const pickerKeys = popup?.targets;
  const picker = pickerKeys && <TagPicker sections={labelsOnly} recent={recentTags.current} total={pickerKeys.size}
    count={id => pickerKeys.size === 1
      ? Number((current && pickerKeys.has(current.id) ? current : notes.find(n=>pickerKeys.has(n.id)))?.tagIds.includes(id) ?? false)
      : tagged(id)}
    toggle={(tag,remove)=>{
      recentTags.current=[tag.id,...recentTags.current.filter(id=>id!==tag.id)].slice(0,5);
      const kind = tagIndex.get(tag.id)?.kind;
      if (kind === 'dynamic' || (kind === 'temporal' && (remove || current?.template))) closePopup();
      changeTags(pickerKeys, remove ? tag.id : undefined, remove ? undefined : tag.id);
    }}
    create={name=>editTag(undefined,pickerKeys,undefined,name)}/>;
  const deadline = modal?.type === 'deadline' ? modal : undefined;
  const timedNote=deadline && deadline.request.ids.length===1 ? (selected?.id===deadline.request.ids[0] ? selected : notes.find(n=>n.id===deadline.request.ids[0])) : undefined;
  const tagPanel = (deadline || tagDraft) && (
    <InlinePanel floating={!pickerKeys} anchor={popup?.trigger} close={closePanel}
      back={deadline?.previous ? () => setModal(deadline.previous!) : pickerKeys ? () => setModal(null) : undefined}
      title={deadline ? t('Time', 'Thời gian') + (builtin(deadline.tag.id) ? '' : ' · ' + deadline.tag.name)
        : tagDraft?.kind==='dynamic'?t('Status','Trạng thái'):tagDraft?.kind==='temporal'?t('Time','Thời gian'):tagDraft?.draft.id ? t('Edit tag', 'Sửa thẻ') : t('New tag', 'Thẻ mới')}>
      {tagDraft && (
            <form hidden={!!deadline}
              onChange={()=>setFieldError(undefined)}
              onSubmit={(event) => {
                event.preventDefault();
                const name = tagDraft.draft.name.trim();
                if (
                  !name ||
                  tags.some((x) => !builtin(x.id) && x.id !== tagDraft.draft.id && x.name.toLowerCase() === name.toLowerCase())
                ) {
                  setFieldError({ field: 'tag', message: t('Choose a unique tag name', 'Hãy đặt tên thẻ chưa sử dụng') });
                  return;
                }
                const group = groupName(tagDraft.newGroup ?? tagDraft.draft.group) || null;
                if (tagDraft.newGroup !== undefined && !group) {
                  setFieldError({ field: 'group', message: t('Enter a group name', 'Nhập tên nhóm') });
                  return;
                }
                if(tagGroups.some(s=>groupKey(s.name)===groupKey(group)&&s.kind!==(tagDraft.kind??'static'))){
                  setFieldError({field:'group',message:t('Choose another group name','Hãy chọn tên nhóm khác')});return;
                }
                const tag = { ...tagDraft.draft, id: tagDraft.draft.id || crypto.randomUUID(), name, group };
                const policy = readPolicy(event.currentTarget, groupKey(group), draftMembers, tag.id);
                const request = {
                  op: 'tag',
                  ...tag,
                  policy,
                  description: descriptionOf(event.currentTarget),
                  remove: tagDraft.replace,
                  add: tag.id,
                };
                if (current?.template && tagDraft.targets?.has(current.id)) {
                  mutate(request, () => edit(current.id, {tagIds:assignTag(current.tagIds,[policy],tagDraft.replace,tag.id)}));
                } else if (tagDraft.targets && policy.kind === 'temporal') {
                  setModal({ type: 'deadline', previous: tagDraft, tag, request: { ...request, ids: [...tagDraft.targets] } });
                } else {
                  mutate({ ...request, ids: tagDraft.targets ? [...tagDraft.targets] : undefined });
                }
              }}
            >
              <Input
                className="dialog-input"
                aria-label={t('Tag name', 'Tên thẻ')}
                aria-invalid={fieldError?.field === 'tag'} aria-describedby={fieldError?.field === 'tag' ? 'field-error' : undefined}
                maxLength={64}
                required
                value={tagDraft.draft.name}
                onChange={(e) => setModal({ ...tagDraft, draft: { ...tagDraft.draft, name: e.target.value } })}
              />
              {!tagDraft.draft.id && tagDraft.kind==='static' && <small>{t('Use tags such as “meeting” across several folders.','Dùng thẻ như “họp” để tìm bài ở nhiều thư mục.')}</small>}
              {fieldError?.field === 'tag' && <small role="alert" id="field-error">{fieldError.message}</small>}
              <label className="tag-group-picker">
                {t('Tag group', 'Nhóm thẻ')}
                <select
                  value={tagDraft.newGroup !== undefined ? 'new' : 'group:' + (tagDraft.draft.group ?? '')}
                  onChange={(event) => {
                    const value = event.target.value;
                    setModal({
                      ...tagDraft,
                      newGroup: value === 'new' ? '' : undefined,
                      draft: { ...tagDraft.draft, group: value.slice('group:'.length) || null },
                    });
                  }}
                >
                  {(!tagDraft.kind||tagDraft.kind==='static')&&<option value="group:">{t('Ungrouped', 'Chưa có nhóm')}</option>}
                  {tagGroups.filter(s=>s.kind===(tagDraft.kind??"static")).map(({ name }) => (
                    <option key={name} value={'group:' + name}>
                      {name}
                    </option>
                  ))}
                  <option value="new">{t('+ New group…', '+ Nhóm mới…')}</option>
                </select>
              </label>
              {tagDraft.newGroup !== undefined && (<>
                <Input
                  className="dialog-input"
                  aria-label={t('Group name', 'Tên nhóm')}
                aria-invalid={fieldError?.field === 'group'} aria-describedby={fieldError?.field === 'group' ? 'field-error' : undefined}
                  placeholder={t('Group name', 'Tên nhóm')}
                  autoFocus
                  required
                  maxLength={64}
                  value={tagDraft.newGroup}
                  onChange={(event) => setModal({ ...tagDraft, newGroup: event.target.value })}
                />
              {fieldError?.field === 'group' && <small role="alert" id="field-error">{fieldError.message}</small>}
              </>)}
              {(tagDraft.newGroup !== undefined || tagDraft.draft.group) && (
                <GroupFields key={draftMembers.length ? draftGroup : 'new-group'}
                  policy={workspace.tagGroups?.find((g) => g.key === draftGroup) ?? (tagDraft.kind?{key:draftGroup,kind:tagDraft.kind,cycle:false,order:[]}:undefined)}
                  members={draftMembers} draft={tagDraft.draft} />
              )}
              <DescriptionField value={tagDraft.draft.description} />
              <div className="tag-colors">
                {tagPalette.map((swatch) => (
                  <button
                    key={swatch.code}
                    type="button"
                    aria-pressed={swatch === tagSwatch(tagDraft.draft)}
                    aria-label={swatch.name()}
                    data-hint-text={swatch.name()}
                    style={{ background: swatch.tone }}
                    onClick={() => setModal({ ...tagDraft, draft: { ...tagDraft.draft, ...swatch.value } })}
                  />
                ))}
              </div>
              <div className="dialog-actions">
                <Button type="button" onClick={closePanel}>{t('Cancel', 'Hủy')}</Button>
                <Button variant="primary" type="submit">
                  {t('Save', 'Lưu')}
                </Button>
              </div>
            </form>
      )}
      {deadline && <TimePanel key={deadline.tag.id} tag={deadline.tag} noteId={deadline.request.ids[0]}
        timer={timedNote?.timers?.[deadline.tag.id]} attached={!!timedNote?.tagIds.includes(deadline.tag.id)}
        change={(action,options)=>{
          if(action==='unlimited') mutate({...deadline.request,unlimited:true});
          else if(action==='start' && !timedNote?.tagIds.includes(deadline.tag.id)) mutate({...deadline.request,startTimer:true});
          else mutate({op:'timer',ids:deadline.request.ids,tag:deadline.tag.id,action,...options});
        }}
        value={deadline.value} count={deadline.request.ids.length} cancel={closePanel}
        states={tagSections.flatMap(section => section.tags).filter(tag => tagIndex.get(tag.id)?.kind === 'dynamic')}
        save={value => mutate({ ...deadline.request, deadline: value })} />}
    </InlinePanel>
  );
  const tagButton = (tag: Tag, note: Note, onCard = false) => {
    const group = tagIndex.get(tag.id)?.group;
    const next = nextState(group, tag.id);
    return (
      <TagChip key={tag.id} tag={tag} onCard={onCard} archived={!!note.archivedAt}
        kind={group?.kind} deadline={note.deadlines?.[tag.id]} next={next ? tagIndex.get(next)?.tag : undefined}
        timer={note.timers?.[tag.id]} rounds={group?.cycle && group.countSprints ? note.sprints?.[group.key]??0 : undefined}
        advance={() => mutate({op:'advance',ids:[note.id],tag:tag.id})}
        click={(e) => {
          if (note.archivedAt) return changeView('all', { tags: [tag.id] });
          if (group?.kind === 'temporal') {
            setModal({ type: 'deadline', tag, value: note.deadlines?.[tag.id],
              request: { op: 'assign', ids: [note.id], add: tag.id } });
            return;
          }
          const label = group?.kind === 'dynamic' ? t('Change state', 'Đổi trạng thái') : t('Replace tag', 'Đổi sang thẻ khác');
          openActions(e, label + ' · ' + tag.name, replacements(tag, note));
        }}
        context={(e) => openActions(e, tag.name, note.archivedAt ? manageTag(tag) : attachedTagActions(tag, note))}
      />
    );
  };
  const noteHandlers = (note: Note) => ({
    onPointerDown: (event: React.PointerEvent<HTMLElement>) => drag(event, note),
    onClick: (event: React.MouseEvent<HTMLElement>) => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey) setListRequested(false);
      if (searching && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
        setFind({id:note.id,term:phrase,passive:true});
      }
      void select(note, event).catch(report);
      setMenu(null);
    },
  });
  const cardDetails = (note: Note) => {
    const grouped = tagRows(visibleTags(note,quietTags), tagIndex);
    // Keep user labels and active clocks visible before unused defaults in compact summaries.
    const fallback=(tag:Tag)=>Number(builtin(tag.id) && !note.timers?.[tag.id] && !note.deadlines?.[tag.id] && tag.id!=='builtin:done');
    const lines = display.allRows || !grouped.length ? grouped :
      [{ kind: 'summary', tags: grouped.flatMap(row => row.tags).sort((a,b)=>fallback(a)-fallback(b)) }];
    const keys = ids.has(note.id) ? ids : new Set([note.id]);
    const label = t('Tags for', 'Thẻ của') + ' ' + (note.title || t('New note', 'Ghi chú mới'));
    const open = (e: React.MouseEvent<HTMLElement>) => assignTags(e, keys);
    return (
      <>
        <div className="card-details">
          {lines.map(({ kind, tags }) => {
            const limit = listLayout.notesWidth < 265 || kind === 'temporal' ? 1 : 2;
            return (
              <div className="card-tags" key={kind} data-kind={kind} role="group" aria-label={kind === 'summary' ? label : kind}>
                {tags.slice(0, limit).map(tag => tagButton(tag, note, true))}
                {tags.length > limit && (
                  <button
                    className="tag-overflow"
                    data-hint-text={tags.slice(limit).map(tag => tag.name).join(', ')}
                    aria-label={t('All assigned tags', 'Tất cả thẻ đã gắn') + (kind === 'summary' ? '' : ' · ' + kind)}
                    onClick={(event) => openActions(event, label, tags.map(tag => ({
                      ...tagMenuItem(tag),
                      children: note.archivedAt ? undefined : attachedTagActions(tag, note),
                      disabled: !!note.archivedAt,
                    })))}
                  >
                    +{tags.length - limit}
                  </button>
                )}
              </div>
            );
          })}
        </div>
        {!note.archivedAt && (
          <button
            aria-label={label}
            className={display.date ? "card-add-tag dated" : "card-add-tag"}
            title={t('Assign or create a tag', 'Gắn hoặc tạo thẻ')}
            aria-haspopup="menu"
            onClick={open}
            onContextMenu={open}
          >
            <Tags size={13} />
            <Plus size={10} />
          </button>
        )}
      </>
    );
  };

  const showNoteMenu = (event: React.MouseEvent<HTMLElement>, note: Note) => {
    const group = multiple && ids.has(note.id);
    const keys = group ? ids : new Set([note.id]);
    const batch = [...keys];
    const actions: Action[] = [];
    if (!group) clearSelection();
    if (!note.archivedAt) {
      const pinned = group ? allPinned : note.pinned;
      actions.push(
        {
          label: pinned
            ? t('Unpin', 'Bỏ ghim ghi chú')
            : group
              ? t('Pin notes', 'Ghim các ghi chú')
              : t('Pin note', 'Ghim ghi chú'),
          icon: pinned ? PinOff : Pin,
          run: () => patchNotes(keys, { pinned: !pinned }),
        },
        {
          label: t('Move to folder…', 'Chuyển thư mục…'),
          icon: FolderInput,
          run: () => setModal({ type: 'move', ids: keys }),
        },
        { label: t('Assign tags', 'Gắn thẻ'), icon: Tags, picker: keys },
        {
          label: t('Duplicate', 'Nhân bản'),
          icon: Copy,
          run: () =>
            mutate({ op: 'duplicate', ids: batch, suffix: t(' (copy)', ' (bản sao)') }, (id) => reveal(id)),
        },
        { label: t('Archive', 'Lưu trữ'), icon: Archive, run: () => archiveNotes(keys) }
      );
      actions.push({
        label:t('Convert to template','Chuyển thành mẫu'),icon:LayoutTemplate,run:()=>convertTemplates(keys)
      });
      if (!group) {
        actions.unshift({
          label: t('Rename', 'Đổi tên'),
          shortcut: 'F2',
          icon: Pencil,
          run: () => rename(note.id),
        });
      }
    } else
      actions.push({
        label: t('Unarchive', 'Lấy ra khỏi kho'),
        icon: ArchiveRestore,
        run: () => restoreNotes(keys),
      });
    if (!group)
      actions.push({
        label: t('Copy note link', 'Sao chép liên kết ghi chú'),
        icon: Link,
        run: () => void navigator.clipboard.writeText('#note-' + encodeURIComponent(note.id)).catch(report),
      });
    actions.push(
      {
        label: t('Export…', 'Xuất…'),
        icon: ArrowDownToLine,
        run: () => setModal({ type: 'export', ids: keys }),
      },
      {
        label: t('Delete permanently', 'Xoá vĩnh viễn'),
        icon: Trash2,
        danger: true,
        group: true,
        run: () => setModal({ type: 'delete', ids: keys }),
      }
    );
    openActions(event, group ? countLabel : note.title || t('New note', 'Ghi chú mới'), actions);
  };
  const { live: liveCount, pinned: pinnedCount, archived: archiveCount } = workspace;
  const folder = view.startsWith('folder:') ? workspace.folders.find((f) => f.id === view.slice(7)) : null;
  const hasAdvancedFilters = filters.expression ||
    filters.deadline ||
    filters.pinned ||
    filters.folder ||
    (filters.field && filters.field !== 'both') ||
    filters.createdFrom ||
    filters.createdTo ||
    filters.updatedFrom ||
    filters.updatedTo;
  const viewName =
    session ? t('Search results','Kết quả tìm kiếm')
    : view === 'all' ? t('All notes', 'Tất cả ghi chú')
    : view === 'pinned' ? t('Pinned', 'Đã ghim')
    : view === 'archive' ? t('Archive', 'Kho lưu trữ')
    : folder?.name || t('Notes', 'Ghi chú');

  const installStarter = () => void run(async () => {
    const { icons, note } = await addStarter();
    setTagsOpen(true);
    if (browseFolders) setCompactTagsOpen(true);
    setFolderIcons(previous => ({ ...icons, ...previous }));
    setStarterAdded(true);
    setStarted(true);
    changeView('all');
    setListRequested(false);
    reveal(note.id);
  });

  if (needsReload) {
    // Session storage is unavailable. Do not let the old editor write to the restored library.
    return (
      <WindowFrame beforeClose={beforeClose} onError={onWindowError} fallbackTitlebar>
        <div className="startup-screen">
          <div className="welcome">
            <p>{t('Previous library saved in ', 'Thư viện trước đã được lưu tại ')}{restoredPath}</p>
            <Button onClick={() => location.replace(location.pathname + (detached ? '?settings=backup' : ''))}>
              {t('Reload', 'Tải lại')}
            </Button>
          </div>
        </div>
      </WindowFrame>
    );
  }

  if (!started && modal?.type !== 'restore')
    return (
      <WindowFrame beforeClose={beforeClose} onError={onWindowError} fallbackTitlebar>
        <div className="startup-screen">
          <div className="welcome">
            <img width="72" src="/icon.svg" alt="" />
            <h1>Notes</h1>
            {languagePicker}
            <Button variant="primary" onClick={()=>{
              setStarted(true); setStartHere(true); setPlanning(true); setTagsOpen(false);
            }} disabled={operationBusy}>
              {t('Start a new library', 'Tạo thư viện mới')}
            </Button>
            <Button onClick={() => setModal({ type: 'restore' })}>
              {t('Restore a backup', 'Khôi phục bản sao lưu')}
            </Button>
          </div>
        </div>
        {notification}
      </WindowFrame>
    );
  const inFolders = showFolders && showNotes;
  const folderPanel = modal?.type === 'folder' && (
          <InlinePanel floating={!inFolders}
            title={
              modal.iconOnly
                ? changeIconLabel
                : modal.id
                  ? t('Edit folder', 'Sửa thư mục')
                  : t('New folder', 'Thư mục mới')
            }
            close={closePanel}
          >
            <form
              onSubmit={(event) => {
                event.preventDefault();
                if (modal.iconOnly && modal.id) {
                  setFolderIcon(modal.id, modal.icon);
                  setModal(null);
                  return;
                }
                const name = modal.name.trim();
                if (!name || /[\/\\]/.test(name)) {
                  setFieldError({field:'folder', message:t('Use a single folder name', 'Chỉ hỗ trợ thư mục một cấp')});
                  return;
                }
                const id = modal.id ?? crypto.randomUUID();
                mutate({ op: 'folder', name, id, description: descriptionOf(event.currentTarget) }, () => {
                  setFolderIcon(id, modal.icon);
                  if (!modal.id) {
                    expandFolders(true);
                    changeView(('folder:' + id) as View);
                  }
                });
              }}
            >
              {modal.iconOnly ? (
                <div className="folder-icon-preview">
                  <FolderIcon id={modal.icon} size={20} />
                  <span>{modal.name}</span>
                </div>
              ) : (
                <>
                  {!modal.id && <small>{t('Each note has one folder. Try one per project.','Mỗi ghi chú ở một thư mục. Thử đặt tên thư mục theo dự án.')}</small>}
                  <label className="input-label" htmlFor="folder-name">
                    {t('Folder name', 'Tên thư mục')}
                  </label>
                  <Input
                    className="dialog-input"
                    id="folder-name"
                    disabled={modal.id === QUICK}
                    placeholder={t('Project name', 'Tên dự án')}
                    value={modal.name}
                    onChange={(e) => {setFieldError(undefined); setModal({ ...modal, name: e.target.value });}}
                    aria-invalid={!!fieldError} aria-describedby={fieldError ? 'field-error' : undefined}
                    maxLength={120}
                    required
                  />
                  {fieldError && <small id="field-error" role="alert">{fieldError.message}</small>}
                  <DescriptionField value={modal.description??workspace.folders.find((f) => f.id === modal.id)?.description} />
                </>
              )}
              <details open={modal.iconOnly || undefined} className="icon-disclosure">
                <summary><FolderIcon id={modal.icon} size={16}/> {changeIconLabel}</summary>
                <FolderIconPicker value={modal.icon} onChange={(icon) => setModal({ ...modal, icon })} />
              </details>
              <div className="dialog-actions">
                <Button variant="secondary" onClick={() => setModal(null)}>
                  {t('Cancel', 'Huỷ')}
                </Button>
                <Button variant="primary" type="submit" disabled={!modal.name.trim()}>
                  {modal.id ? t('Save', 'Lưu') : t('Create folder', 'Tạo thư mục')}
                </Button>
              </div>
            </form>
          </InlinePanel>
  );
  const editorFolder = workspace.folders.find((f) => f.id === current?.folderId);
  const focusButton = (
    <IconButton
      className="note-focus-button"
      label={focus ? t('Exit focus mode', 'Thoát chế độ tập trung') : t('Focus mode', 'Chế độ tập trung')}
      onClick={() => setFocus(!focus)}
    >
      {focus ? <Minimize2 size={17} /> : <Maximize2 size={17} />}
    </IconButton>
  );
  const settingsButton = (
    <IconButton
      className="settings-button"
      label={t('Settings and backups', 'Cài đặt và sao lưu')}
      onClick={settingsClick}
    >
      <Settings2 size={18} />
    </IconButton>
  );
  const listHeading = (
    <div className="list-heading">
      <h1
        data-hint-folder={folder?.id}
        data-hint-text={viewName}
      >
        {viewName}
      </h1>
      <p>
        {total}
        <span>
          {t(
            query ? (total === 1 ? ' match' : ' matches') : total === 1 ? ' note' : ' notes',
            query ? ' ghi chú phù hợp' : ' ghi chú'
          )}
        </span>
      </p>
    </div>
  );
  const newNoteButton = (
    <div className="new-split">
      <IconButton
        label={t('New note (Ctrl+N)', 'Ghi chú mới (Ctrl+N)')}
        className="new-note-icon"
        onClick={createNote}
      >
        <SquarePen size={18} />
      </IconButton>
      <button
        aria-haspopup="menu"
        aria-label={t('New from template', 'Tạo ghi chú từ mẫu')}
        onClick={(e) => {
          const use=templateAction();
          openActions(e,use.label,use.children!);
        }}
      >
        <ChevronDown size={13} />
      </button>
    </div>
  );
  const saveLabel =
    saveStatus === 'saved'
      ? t('Saved', 'Đã lưu')
      : saveStatus === 'saving'
        ? t('Saving…', 'Đang lưu…')
        : t('Unsaved', 'Chưa lưu');

  const TagPanelIcon = panels.tagsRight
    ? layout.tagsVisible ? PanelRightClose : PanelRightOpen
    : layout.tagsVisible ? PanelLeftClose : PanelLeftOpen;
  const tagToggleLabel = layout.tagsVisible ? t('Hide tags panel', 'Ẩn cột thẻ') : t('Show tags panel', 'Hiện cột thẻ');
  const toggleTags = browseFolders ? setCompactTagsOpen : setTagsOpen;
  const folderButton = !focus && (
    <div className="menu-anchor" data-browse data-menu-anchor>
      <IconButton
        label={
          browseFolders
            ? t('Browse folders', 'Chọn thư mục')
            : showFolders
              ? t('Collapse folders', 'Thu gọn thư mục')
              : t('Expand folders', 'Mở rộng thư mục')
        }
        data-hint-text={browseFolders ? t('Browse folders and tags', 'Chọn thư mục và thẻ')
          : showFolders ? t('Collapse folders', 'Thu gọn thư mục') : t('Expand folders', 'Mở rộng thư mục')}
        aria-expanded={browseFolders ? menu === 'browse' : showFolders}
        aria-controls={!browseFolders ? 'folder-panel' : undefined}
        onClick={() =>
          !browseFolders ? setFoldersOpen(!showFolders) : setMenu(menu === 'browse' ? null : 'browse')
        }
      >
        {panels.folderRight ? <PanelRight size={20} /> : <PanelLeft size={20} />}
      </IconButton>
      {menu === 'browse' && (
        <div
          className="dropdown browse-dropdown"
          ref={menuRef}
          role="menu"
          aria-label={t('Browse folders', 'Chọn thư mục')}
          onKeyDown={menuKeys}
        >
          <button role="menuitem" onClick={showToday}>
            <CalendarDays size={16}/> {t('Today','Hôm nay')}
          </button>
          <button role="menuitem" onClick={() => changeView('all')}>
            <FileText size={16} />
            {t('All notes', 'Tất cả ghi chú')}
          </button>
          <button role="menuitem" onClick={() => changeView('pinned')}>
            <Pin size={16} />
            {t('Pinned', 'Đã ghim')}
          </button>
          <button data-template-target role="menuitem" onClick={()=>changeView('templates')}>
            <LayoutTemplate size={16}/> {templateLabel}
          </button>
          <button role="menuitem" onClick={addFolder}>
            <FolderPlus size={16} />
            {t('Add folder', 'Thêm thư mục')}
          </button>
          <hr />
          {workspace.folders.map((f) => (
            <button
              data-folder-target={f.id}
              data-hint-folder={f.id}
              role="menuitem"
              key={f.id}
              onContextMenu={(event) => openActions(event, f.name, folderActions(f))}
              onClick={() => changeView(`folder:${f.id}`)}
            >
              <FolderIcon id={folderIcons[f.id]} size={16} />
              <span>{f.name}</span>
            </button>
          ))}
          <hr />
          <TagSections sections={labelsOnly}>
            {(tag) => (
              <button
                key={tag.id}
                role="menuitemcheckbox"
                aria-checked={filters.tags.includes(tag.id)}
                data-hint-tag={tag.id}
                onContextMenu={(e) => openActions(e, tag.name, tagActions(tag))}
                onClick={() => toggleTag(tag.id)}
              >
                <KindIcon kind={tagIndex.get(tag.id)?.kind} tag={tag} />
                {tag.name}
              </button>
            )}
          </TagSections>
          <button
            role="menuitem"
            onClick={() => {
              setMenu(null);
              editTag();
            }}
          >
            <Plus size={16} />
            {t('Add tag', 'Thêm thẻ')}
          </button>
          <hr />
          <button data-archive-target role="menuitem" onClick={() => changeView('archive')}>
            <Archive size={16} />
            {t('Archive', 'Kho lưu trữ')}
          </button>
        </div>
      )}
    </div>
  );
  const noteButtons = (
    <div className="note-actions">
      {current?.template && (
        <IconButton label={t('Close template', 'Đóng mẫu')} onClick={finishTemplate}>
          <X size={17} />
        </IconButton>
      )}
      {selected && !selected.archivedAt && (
        <IconButton
          label={
            multiple
              ? allPinned
                ? t('Unpin selected notes', 'Bỏ ghim các ghi chú đã chọn')
                : t('Pin selected notes', 'Ghim các ghi chú đã chọn')
              : allPinned
                ? t('Unpin note', 'Bỏ ghim ghi chú')
                : t('Pin note', 'Ghim ghi chú')
          }
          aria-pressed={allPinned}
          onClick={() => patchNotes(ids, { pinned: !allPinned })}
        >
          <Pin size={18} />
        </IconButton>
      )}
      <IconButton
        label={current?.template ? t('Template actions', 'Thao tác mẫu') : t('Note actions', 'Thao tác ghi chú')}
        aria-haspopup="menu"
        disabled={!current}
        onClick={(event) => {
          if (current?.template) showTemplateMenu(event);
          else if (selected) showNoteMenu(event, selected);
        }}
      >
        <MoreHorizontal size={21} />
      </IconButton>
    </div>
  );

  const menus = (): Action[] => {
    const editor = activeEditor.current;
    const canEdit = !!editor?.isEditable;
    return [
      {
        label: t('File', 'Tệp'),
        children: [
          { label: t('New note', 'Ghi chú mới'), icon: FilePlus, shortcut: 'Ctrl+N', run: createNote },
          templateAction(),
          {
            label: t('New Window', 'Cửa sổ mới'),
            shortcut: 'Ctrl+Shift+N',
            icon: PanelsTopLeft,
            run: () => openWindow(),
          },
          { label: t('New folder', 'Thư mục mới'), icon: FolderPlus, run: addFolder },
          { group: true, label: t('Import…', 'Nhập…'), disabled: !native, run: importFiles },
          {
            label: t('Export…', 'Xuất…'),
            shortcut: 'Ctrl+Shift+E',
            disabled: !ids.size,
            run: () => setModal({ type: 'export', ids }),
          },
          { label: t('Backup…', 'Sao lưu…'), disabled: !native, run: backup },
          { label: t('Settings', 'Cài đặt'), shortcut: 'Ctrl+,', icon: Settings2, run: settingsClick },
          {
            group: true,
            label: t('Close window', 'Đóng cửa sổ'),
            shortcut: 'Ctrl+W',
            run: () => void closeWindow().catch(report),
          },
          { label: t('Quit', 'Thoát'), shortcut: 'Ctrl+Q', run: () => void quit() },
        ],
      },
      {
        label: t('Edit', 'Sửa'),
        children: [
          ...(editor ? editorActions(editor, onWindowError) : []),
          {
            label: t('Select all', 'Chọn tất cả'),
            disabled: !editor,
            shortcut: 'Ctrl+A',
            run: () => editor?.chain().focus().selectAll().run(),
          },
          {
            label: t('Format', 'Định dạng'),
            disabled: !canEdit,
            run: () => document.querySelector<HTMLButtonElement>('.editor-format-trigger')?.click(),
          },
          {
            label: t('Insert', 'Chèn'),
            disabled: !canEdit,
            children: [
              {
                label: t('Local file…', 'Tệp trên máy…'),
                icon: Paperclip,
                disabled: !native,
                run: () => editor && void pickFile(editor).catch(report),
              },
              { label: t('Math', 'Toán học'), icon: Sigma, run: () => editor && openMath(editor) },
              { label: t('Diagram', 'Sơ đồ'), icon: Workflow, run: () => editor && insertDiagram(editor) },
              {
                label: t('Image…', 'Hình ảnh…'),
                run: () => document.querySelector<HTMLInputElement>('.rich-editor input[type=file]')?.click(),
              },
              {
                label: t('Note link', 'Liên kết ghi chú'),
                run: () => editor?.chain().focus().insertContent('[[').run(),
              },
              {
                label: t('Table', 'Bảng'),
                run: () =>
                  editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
              },
            ],
          },
        ],
      },
      {
        label: t('View', 'Xem'),
        children: [
          { label:t('Today','Hôm nay'), icon:CalendarDays, run:showToday },
          {
            label: t('Folders', 'Thư mục'),
            checked: showFolders,
            run: () => {
              setFocus(false);
              if (browseFolders) setMenu('browse');
              else setFoldersOpen(!showFolders);
            },
          },
          {
            label: t('Note list', 'Danh sách ghi chú'),
            checked: showNotes,
            run: () => {
              setFocus(showNotes);
              setListRequested(!showNotes);
            },
          },
          ...commonActions.slice(2, -1),
          { label: t('Zoom in', 'Phóng to'), shortcut: 'Ctrl++', disabled: !canZoomIn, run: zoomIn },
          { label: t('Zoom out', 'Thu nhỏ'), shortcut: 'Ctrl+-', disabled: !canZoomOut, run: zoomOut },
          { label: t('Reset zoom', 'Đặt lại thu phóng'), shortcut: 'Ctrl+0', run: resetZoom },
          { label: t('Appearance', 'Giao diện'), run: () => void openSettings('appearance') },
        ],
      },
      {
        label: t('Help', 'Trợ giúp'),
        children: [
          ...(!starterAdded ? [{
            label: t('Add starter folders, tags and guide', 'Thêm thư mục, thẻ và hướng dẫn mẫu'),
            run: installStarter,
          }] : []),
          { label: t('Quick guide', 'Hướng dẫn sử dụng'), run: () => void openSettings('guide') },
          { label: t('Keyboard shortcuts', 'Phím tắt'), run: () => void openSettings('keys') },
          {
            label: t('About Notes', 'Giới thiệu Notes'),
            shortcut: appVersion,
            run: () => void openSettings('about'),
          },
        ],
      },
    ];
  };
  const menuBar = (
    <div
      className="app-menu"
      role="menubar"
      data-window-no-drag=""
      onKeyDown={(e) => {
        if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
        e.preventDefault();
        e.stopPropagation();
        const buttons = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-menu]'));
        if (['ArrowDown', 'ArrowUp'].includes(e.key)) (e.target as HTMLElement).click();
        else
          buttons[
            (buttons.indexOf(e.target as HTMLButtonElement) + (e.key === 'ArrowRight' ? 1 : 3)) % 4
          ]?.focus();
      }}
    >
      {['f', 'e', 'v', 'h'].map((key, i) => (
        <button
          key={key}
          data-menu={key}
          role="menuitem"
          aria-haspopup="menu"
          onClick={(e) => {
            const m = menus()[i];
            openActions(e, m.label, m.children!);
          }}
        >
          {[t('File', 'Tệp'), t('Edit', 'Sửa'), t('View', 'Xem'), t('Help', 'Trợ giúp')][i]}
        </button>
      ))}
      <button
        className="compact-menu"
        aria-label={t('Application menu', 'Menu ứng dụng')}
        aria-haspopup="menu"
        onClick={(e) => openActions(e, 'Notes', menus())}
      >
        <Menu size={17} />
      </button>
    </div>
  );
  return (
    <WindowFrame onError={onWindowError} beforeClose={beforeClose}>
      <div
        ref={setShell}
        inert={operationBusy || busyPeer}
        aria-busy={operationBusy}
        data-detached={detached}
        data-planning={planning}
        data-show-results={temporaryList}
        onContextMenu={(event) => {
          if (
            modal ||
            (event.target as Element).closest(
              'input, textarea, [contenteditable], [role="menu"], .p-window-controls'
            )
          )
            return;
          const target = event.target as Element;
          if (target.closest('.folder-panel'))
            return openActions(event, t('Folders', 'Thư mục'), [
              { label: t('Add folder', 'Thêm thư mục'), icon: FolderPlus, run: addFolder },
              { label: t('New note', 'Ghi chú mới'), icon: FilePlus, run: createNote },
              ...(folder ? [{ label: t('Edit folder', 'Sửa thư mục') + ' · ' + folder.name,
                icon: Pencil, run: () => editFolder(folder) }] : []),
            ]);
          if (target.closest('.notes-panel'))
            return openActions(event, t('Note list', 'Danh sách ghi chú'), listActions);
          const editor = target.closest('.editor-panel');
          if (editor && current?.template) return showTemplateMenu(event);
          if (editor && selected) return showNoteMenu(event, selected);
          openActions(event, 'Notes', commonActions);
        }}
        className={`app-shell${showFolders ? ' with-folders' : ''}${!showNotes ? ' focus-mode' : ''}`}
        style={
          {
            '--viewport-height': `${viewport.height}px`,
            '--viewport-width': `${viewport.width}px`,
          } as CSSProperties
        }
      >
        <WindowDragRegion
          as="header"
          className="document-topbar"
          aria-label={t('Workspace toolbar', 'Thanh công cụ soạn thảo')}
        >
          <div className="document-navigation">
            <WindowControls side="left" />
            {!detached && (!modal || inline) && menuBar}
            {narrow && !listOnly && folderButton}
            {narrow && !focus && (
              <IconButton
                label={
                  listOnly
                    ? t('Back to note', 'Trở về ghi chú')
                    : t('Show note list', 'Hiện danh sách ghi chú')
                }
                aria-controls="notes-panel"
                aria-expanded={listOnly}
                onClick={() => setListRequested(!listOnly)}
              >
                <List size={18} />
              </IconButton>
            )}
            {(!showNotes || multiple) && newNoteButton}
            <div className="topbar-spacer" />
          </div>
          {templateView && !session ? <div className="search-field" data-window-no-drag>
            <LayoutTemplate size={17}/><input aria-label={t('Search templates','Tìm mẫu')} placeholder={t('Search templates','Tìm mẫu')}
              value={templateQuery} onChange={e=>filterTemplates(e.target.value)}/>
          </div> : <NoteSearch
            flush={() => queue.flush()}
            filters={filters}
            sort={sort}
            workspace={workspace}
            view={view}
            container={matchHost}
            preview={setPreviewSearch}
            field={searchRef}
            query={query}
            apply={(term, id) => {
              setPlanning(false);
              if (!id && term) setFocus(false);
              if (session) { searchSession(undefined); setPhrase(''); setSearchText(''); setFind(undefined); }
              setListRequested(narrow && !id && !!term);
              clearSelection();
              setQuery(term);
              reveal(id);
            }}
          />}
          <div className="document-actions">
            {(!showNotes || planning) && settingsButton}
            <span className="app-brand">Notes</span>
            <WindowControls side="right" />
          </div>
        </WindowDragRegion>

        <aside
          inert={!showNotes}
          data-rail={!showFolders}
          id="folder-panel"
          className="folder-panel"
          {...panels.attributes('folder')}
          aria-label={t('Folders', 'Thư mục')}
          style={
            {
              order: panels.order('folder'),
              '--column-width': `${listLayout.folderWidth || RAIL_WIDTH}px`,
            } as CSSProperties
          }
        >
          <div className="panel-surface folder-surface">
            <div className="folder-heading">
              {(!narrow || listOnly) && folderButton}
              <IconButton label={t('Add folder', 'Thêm thư mục')} onClick={addFolder}>
                <FolderPlus size={17} />
              </IconButton>
            </div>
            <nav className="folder-navigation">
              <button className="nav-item" aria-current={planning?'page':undefined}
                aria-label={t('Today','Hôm nay')} onClick={showToday}
                data-hint-text={!showFolders?t('Today','Hôm nay'):undefined}>
                <CalendarDays size={18}/><span>{t('Today','Hôm nay')}</span>
              </button>
              <button
                className="nav-item"
                data-hint-text={!showFolders ? t('All notes', 'Tất cả ghi chú') : undefined}
                onContextMenu={(event) =>
                  openActions(event, t('All notes', 'Tất cả ghi chú'), [
                    { label: t('Open list', 'Mở danh sách'), run: () => changeView('all') },
                    ...commonActions,
                  ])
                }
                aria-current={!planning && view === 'all' && !filters.tags.length ? 'page' : undefined}
                onClick={() => changeView('all')}
              >
                <FileText size={18} />
                <span>{t('All notes', 'Tất cả ghi chú')}</span>
                <small>{liveCount}</small>
              </button>
              <button
                className="nav-item"
                data-hint-text={!showFolders ? t('Pinned', 'Đã ghim') : undefined}
                onContextMenu={(event) =>
                  openActions(event, t('Pinned', 'Đã ghim'), [
                    { label: t('Open list', 'Mở danh sách'), run: () => changeView('pinned') },
                    ...commonActions,
                  ])
                }
                aria-current={view === 'pinned' ? 'page' : undefined}
                onClick={() => changeView('pinned')}
              >
                <Pin size={17} />
                <span>{t('Pinned', 'Đã ghim')}</span>
                <small>{pinnedCount}</small>
              </button>
              <button className="nav-item" data-template-target aria-label={templateLabel}
                data-hint-text={!showFolders?templateLabel:undefined} aria-current={templateView?'page':undefined}
                onClick={()=>changeView('templates')}>
                <LayoutTemplate size={17}/><span>{templateLabel}</span><small>{templates.length}</small>
              </button>
            </nav>
            <div className="folder-section-label label-with-action" inert={!showFolders}>
              <button
                className="tag-toggle"
                aria-controls="folder-catalog"
                aria-expanded={foldersExpanded}
                onClick={() => expandFolders(!foldersExpanded)}
              >
                <ChevronDown size={14} />
                {t('Folders', 'Thư mục')}
              </button>
            </div>
            <div id="folder-catalog" className="folder-catalog" inert={showFolders && !foldersExpanded}>
              <nav className="folder-navigation folder-items">
                {inFolders && modal?.type === 'folder' && !modal.id && folderPanel}
                {workspace.folders.map((f) => (
                  <div
                    className="folder-row"
                    key={f.id}
                    onContextMenu={(event) => openActions(event, f.name, folderActions(f))}
                  >
                    {inFolders && modal?.type === 'folder' && modal.id === f.id && folderPanel}
                    <button
                      data-folder-target={f.id}
                      data-hint-folder={f.id}
                      data-hint-name={!showFolders || undefined}
                      className="nav-item"
                      aria-current={view === `folder:${f.id}` ? 'page' : undefined}
                      onClick={() => changeView(`folder:${f.id}`)}
                    >
                      <FolderIcon id={folderIcons[f.id]} size={17} />
                      <span>{f.name}</span>
                      <small>{f.count ?? 0}</small>
                    </button>
                    {showFolders && (
                      <button
                        className="folder-rename"
                        aria-haspopup="menu"
                        aria-label={`${t('Folder actions for', 'Thao tác thư mục')} ${f.name}`}
                        onClick={(event) => openActions(event, f.name, folderActions(f))}
                      >
                        <MoreHorizontal size={15} />
                      </button>
                    )}
                  </div>
                ))}
              </nav>
            </div>
            <button
              data-archive-target
              className="nav-item trash-nav"
              data-hint-text={!showFolders ? t('Archive', 'Kho lưu trữ') : undefined}
              onContextMenu={(event) =>
                openActions(event, t('Archive', 'Kho lưu trữ'), [
                  { label: t('Open list', 'Mở danh sách'), run: () => changeView('archive') },
                  ...commonActions,
                ])
              }
              aria-current={view === 'archive' ? 'page' : undefined}
              onClick={() => changeView('archive')}
            >
              <Archive size={17} />
              <span>{t('Archive', 'Kho lưu trữ')}</span>
              <small>{archiveCount}</small>
            </button>
          </div>
          {showFolders && <ColumnResizer
            right={panels.folderRight}
            label={t('Folder column width', 'Độ rộng cột thư mục')}
            controls="folder-panel"
            value={listLayout.folderWidth}
            min={layout.folderMin}
            max={layout.folderMax}
            onChange={(folderWidth) => setColumnWidths((widths) => ({ ...widths, folderWidth }))}
            onReset={() => setColumnWidths((widths) => ({ ...widths, folderWidth: undefined }))}
          />}
        </aside>

        <section
          inert={!showNotes}
          id="notes-panel"
          className="notes-panel"
          {...panels.attributes('list')}
          aria-label={t('Note list', 'Danh sách ghi chú')}
          style={
            {
              order: panels.order('list'),
              '--column-width': listOnly
                ? 'calc(100% - ' + RAIL_WIDTH + 'px)'
                : `${listLayout.notesWidth || columnWidths.notesWidth || automatic.notesWidth}px`,
            } as CSSProperties
          }
        >
          <div className="panel-surface notes-surface">
            {session && <div className="search-row">
              <input ref={globalInput} value={searchText} aria-label={t('Find in all notes','Tìm nội dung toàn cục')}
                placeholder={t('Find in all notes','Tìm nội dung toàn cục')}
                onCompositionStart={()=>setSearchComposing(true)}
                onCompositionEnd={()=>setSearchComposing(false)}
                onChange={e=>setSearchText(e.target.value)}
                onKeyDown={e=>{
                  if(e.nativeEvent.isComposing||e.keyCode===229)return;
                  if(e.key==='Escape'){e.stopPropagation();closeSearch();}
                  if(e.key==='Enter'||e.key==='ArrowDown') notesScroller?.querySelector<HTMLButtonElement>('.note-card')?.focus();
                }}/>
              <button aria-label={t('Close search','Đóng tìm kiếm')} onClick={closeSearch}><X size={16}/></button>
            </div>}
            {templateView ? <>
              <div className="list-body-heading">
                <div className="list-heading"><h1>{templateLabel}</h1><p>{templates.length}</p></div>
                <IconButton label={t('Create template','Tạo mẫu')} onClick={()=>editTemplate(QUICK)}><Plus size={18}/></IconButton>
              </div>
              <div className="notes-scroll template-list">
                {templates.filter(item=>normalizeSearch(item.name+' '+item.title).includes(normalizeSearch(templateQuery))).map(item=>
                  <button key={item.id} className="template-item" aria-current={current?.id===item.id?'page':undefined}
                    onClick={()=>editTemplate(item.folderId,item)}
                    onContextMenu={event=>openActions(event,item.name,[
                      {label:t('Use template','Dùng mẫu'),children:destinations(item)},
                      {label:t('Edit template','Sửa mẫu'),run:()=>editTemplate(item.folderId,item)},
                      {label:t('Convert back to note','Chuyển lại thành ghi chú'),run:()=>restoreTemplate(item)},
                      {label:t('Delete template','Xóa mẫu'),danger:true,run:()=>deleteTemplate(item)}
                    ])}>
                    <LayoutTemplate size={17}/><span>{item.name}<small>{folderNames.get(item.folderId)}</small></span>
                  </button>)}
                {!templates.length && <p>{t('Drag notes to Template note to convert them.','Kéo ghi chú vào Mẫu ghi chú để chuyển thành mẫu.')}</p>}
              </div>
            </> : <>
            <div className="list-body-heading">
              {multiple && selected ? (
                <>
                  <button
                    className="selection-actions"
                    aria-haspopup="menu"
                    onClick={(event) => showNoteMenu(event, selected)}
                  >
                    <CheckCheck size={16} />
                    <span aria-live="polite">{countLabel}</span>
                    <MoreHorizontal size={16} />
                  </button>
                  <IconButton label={t('Clear selection', 'Bỏ chọn')} onClick={clearSelection}>
                    <X size={16} />
                  </IconButton>
                </>
              ) : (
                <>
                  {listHeading}
                  <IconButton label={t('Advanced search', 'Tìm kiếm nâng cao')} className="filter-button"
                    aria-expanded={modal?.type === 'search'} onClick={() => modal?.type === 'search' ? closePanel() : advancedSearch()}>
                    <SlidersHorizontal size={16}/>
                  </IconButton>
                  <div className="menu-anchor" data-menu-anchor>
                    <IconButton
                      label={t('Sort and choose list', 'Sắp xếp và chọn danh sách')}
                      onClick={() => setMenu(menu === 'sort' ? null : 'sort')}
                    >
                      <MoreHorizontal size={22} />
                    </IconButton>
                    {menu === 'sort' && (
                      <div className="dropdown list-dropdown" ref={menuRef} role="menu" onKeyDown={menuKeys}>
                        <button
                          role="menuitemcheckbox"
                          aria-checked={!display.details}
                          onClick={() => {
                            setDisplay({ ...display, details: !display.details });
                            setMenu(null);
                          }}
                        >
                          <span>{t('Compact list', 'Danh sách gọn')}</span>
                          {!display.details && <Check size={16} />}
                        </button>
                        <hr />
                        <div className="menu-heading">{t('SORT BY', 'SẮP XẾP THEO')}</div>
                        {view !== 'archive' && (
                          <button
                            role="menuitemradio"
                            aria-checked={sort === 'created'}
                            onClick={() => {
                              setSort('created');
                              setMenu(null);
                            }}
                          >
                            <span>{t('Date created', 'Ngày tạo')}</span>
                            {sort === 'created' && <Check size={16} />}
                          </button>
                        )}
                        <button
                          role="menuitemradio"
                          aria-checked={sort === 'updated' || (view === 'archive' && sort === 'created')}
                          onClick={() => {
                            setSort('updated');
                            setMenu(null);
                          }}
                        >
                          <span>
                            {view === 'archive'
                              ? t('Date archived', 'Ngày lưu trữ')
                              : t('Date modified', 'Ngày chỉnh sửa')}
                          </span>
                          {(sort === 'updated' || (view === 'archive' && sort === 'created')) && (
                            <Check size={16} />
                          )}
                        </button>
                        <button
                          role="menuitemradio"
                          aria-checked={sort === 'title'}
                          onClick={() => {
                            setSort('title');
                            setMenu(null);
                          }}
                        >
                          <span>{t('Title', 'Tên ghi chú')}</span>
                          {sort === 'title' && <Check size={16} />}
                        </button>
                        <hr />
                        <button role="menuitem" onClick={showToday}>
                          <CalendarDays size={16}/> {t('Today','Hôm nay')}
                        </button>
                        <button role="menuitem" onClick={() => changeView('all')}>
                          <FileText size={16} />
                          {t('All notes', 'Tất cả ghi chú')}
                        </button>
                        <button role="menuitem" onClick={() => changeView('pinned')}>
                          <Pin size={16} />
                          {t('Pinned', 'Đã ghim')}
                        </button>
                        <button role="menuitem" onClick={() => changeView('archive')}>
                          <Archive size={16} />
                          {t('Archive', 'Kho lưu trữ')}
                        </button>
                        <hr />
                        <button role="menuitem" onClick={addFolder}>
                          <FolderPlus size={16} />
                          {t('Add folder', 'Thêm thư mục')}
                        </button>
                        {folder && (
                          <button role="menuitem" onClick={() => editFolder(folder)}>
                            <Pencil size={16} />
                            {t('Edit folder', 'Sửa thư mục')}
                          </button>
                        )}
                        {folder && (
                          <button role="menuitem" onClick={() => editFolder(folder, true)}>
                            <Shapes size={16} />
                            {changeIconLabel}
                          </button>
                        )}
                        {folder && folder.id !== QUICK && (
                          <button
                            role="menuitem"
                            className="danger"
                            onClick={() => {
                              setMenu(null);
                              setModal({ type: 'deleteFolder', id: folder.id });
                            }}
                          >
                            <Trash2 size={16} />
                            {t('Delete folder', 'Xoá thư mục')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  {newNoteButton}
                </>
              )}
            </div>
            {modal?.type === 'search' && (
              <InlinePanel title={t('Advanced search', 'Tìm kiếm nâng cao')} close={closePanel}
                anchor={shell?.querySelector<HTMLButtonElement>('.filter-button')}>
                <Suspense fallback={<div role="status">{t('Loading…', 'Đang tải…')}</div>}>
                  <AdvancedSearch workspace={workspace} view={view === 'templates' ? 'all' : view}
                    filters={filters} query={query} apply={(scope, options, text) => {
                      changeView(scope, options, text);
                      setModal(null);
                      setFocus(false);
                    }}/>
                </Suspense>
              </InlinePanel>
            )}
            {folder && <button className="folder-overview" onClick={()=>openProject(folder.id)}>{folder.id===QUICK?t('Process inbox','Dọn hộp thư đến'):t('Project overview','Tổng quan dự án')}</button>}
            <div className="search-results"  ref={setMatchHost}/>
            {!session && (hasAdvancedFilters || filters.tags.length > 0) && (
              <div className="filter-strip">
                {filters.expression ? <button className="query-chip" title={filters.expression}
                  onClick={()=>setModal({type:'palette',mode:'command',draft:filters.expression})}>{filters.expression}</button>
                  : hasAdvancedFilters && <button onClick={advancedSearch}>{t('Filters', 'Bộ lọc')}</button>}
                {filters.tags.map((id) => <button key={id} data-hint-tag={id} onClick={() => toggleTag(id)}>
                  {tagIndex.has(id) && <KindIcon tag={tagIndex.get(id)!.tag} kind={tagIndex.get(id)!.kind} size={13}/>}{tagIndex.get(id)?.tag?.name} <X size={12} />
                </button>)}
                <button onClick={() => changeView(view)}>{t('Clear filters', 'Bỏ lọc')}</button>
              </div>
            )}

            <div
              inert={previewSearch}
              className="notes-scroll paged"
              ref={setNotesScroller}
              data-count={total}
              onScroll={(e) => setOffset(e.currentTarget.scrollTop)}
              onKeyDown={(event) => {
                if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a') {
                  event.preventDefault();
                  void selectAll().catch(report);
                }
              }}
            >
              {total ? (
                <div style={{ height: listHeight, position: 'relative' }}>
                  {rows.map(
                    ({ note, top, height }) =>
                      note && (
                        <section
                          className="note-group"
                          data-tag-target={note.archivedAt ? undefined : note.id}
                          key={note.id}
                          style={{
                            position: 'absolute',
                            insetInline: 0,
                            top, height,
                          }}
                        >
                          <div className="note-row" onContextMenu={(event) => showNoteMenu(event, note)}>
                            <button
                              className={`note-card ${ids.has(note.id) ? 'selected' : ''}`}
                              aria-pressed={ids.has(note.id)}
                              aria-describedby={
                                display.details && display.folder ? `card-folder-${note.id}` : undefined
                              }
                              {...noteHandlers(note)}
                              aria-current={selected?.id === note.id ? 'true' : undefined}
                              onKeyDown={(event) => {
                                if (
                                  event.key === 'F2' &&
                                  !note.archivedAt &&
                                  !event.nativeEvent.isComposing
                                ) {
                                  event.preventDefault();
                                  rename(note.id);
                                }
                              }}
                            >
                              <div className="note-card-title">
                                {multiple && ids.has(note.id) && (
                                  <Check className="selection-check" size={14} />
                                )}
                                {display.details && display.folder && (
                                  <b className="card-folder" data-hint-folder={note.folderId}
                                    data-hint-text={folderNames.get(note.folderId)} aria-hidden="true">
                                    <FolderIcon id={folderIcons[note.folderId]} size={15} />
                                  </b>
                                )}
                                <span title={note.title.trim()}>
                                  {(note.id === selected?.id ? selected.title : note.title).trim() ||
                                    t('New note', 'Ghi chú mới')}
                                </span>
                                {note.pinned && <Pin size={14} className="card-pin" aria-hidden="true" />}
                              </div>

                              {searching ? <><small className="note-card-time">{folderNames.get(note.folderId)}</small>
                                <Excerpt id={note.id} term={phrase} revision={note.revision}/></> : display.date && (
                                <time className="note-card-time" dateTime={note.createdAt}>
                                  {creationTime(note.createdAt)}
                                </time>
                              )}
                            </button>
                            {display.details && display.folder && (
                              <span hidden id={`card-folder-${note.id}`}>{folderNames.get(note.folderId)}</span>
                            )}
                            {showTags && cardDetails(note)}
                            <button
                              className="note-more"
                              aria-haspopup="menu"
                              aria-label={`${t('Options for', 'Tuỳ chọn')} ${note.title || t('New note', 'Ghi chú mới')}`}
                              onClick={(event) => showNoteMenu(event, note)}
                            >
                              <MoreHorizontal size={15} />
                            </button>
                          </div>
                        </section>
                      )
                  )}
                </div>
              ) : (
                <div className="empty-list">
                  <FileText size={28} />
                  <h3>
                    {query || searching
                      ? t('No notes found', 'Không tìm thấy ghi chú')
                      : view === 'archive'
                        ? t('Archive is empty', 'Kho lưu trữ đang trống')
                        : t('Start a new page', 'Một trang mới đang chờ')}
                  </h3>
                  {view !== 'archive' && !query && !searching && (
                    <button className="text-button" onClick={createNote}>
                      {t('Create note', 'Tạo ghi chú')} <Plus size={14} />
                    </button>
                  )}
                </div>
              )}
            </div>
            </>}
          </div>
          {!narrow && (
            <ColumnResizer
              right={panels.listRight}
              label={t('Note list width', 'Độ rộng danh sách ghi chú')}
              controls="notes-panel"
              value={layout.notesWidth}
              min={layout.notesMin}
              max={layout.notesMax}
              onChange={(notesWidth) => setColumnWidths((widths) => ({ ...widths, notesWidth }))}
              onReset={() => setColumnWidths((widths) => ({ ...widths, notesWidth: undefined }))}
            />
          )}
        </section>

        {loaded && (planning||plannerDepth!==undefined) && <Planner active={planning} recent={reading} drafts={reviewDrafts} remember={(key,value)=>setReviewDrafts(old=>({...old,[key]:value}))} reset={plannerKey} folders={workspace.folders} refresh={()=>reload()} run={run}
          project={project} priorities={priorities} tags={labelsOnly.flatMap(section=>section.tags)} prioritize={(date,keys,today)=>setPriorities(old=>
            Object.fromEntries(Object.entries({...old,[date]:keys}).filter(([day,values])=>day>=today&&values.length))
          )}
          capture={(destination,tagIds)=>setModal({type:'capture',destination,tagIds})} startHere={startHere} setStart={setStartHere}
          open={(id,row)=>navigate(id,undefined,row)}/>}
        <main
          className="editor-panel"
          data-tag-target={current && !current.archivedAt && !listOnly ? current.id : undefined}
          inert={listOnly}
          {...panels.attributes('editor')}
          style={{ order: panels.order('editor') }}
        >
          {plannerDepth!==undefined && !planning && <button className="return-planner" onClick={returnToPlanner}>
            <ArrowLeft size={16}/>{t('Back to planner','Trở về kế hoạch')}<kbd>Alt + ←</kbd>
          </button>}
          {saveStatus === 'error' && (
            <div className="error-banner" role="alert">
              <CircleAlert size={17} />
              {t(
                'Draft retained. Keep this window open.',
                'Chưa lưu được. Bản nháp đang được giữ. Hãy để cửa sổ mở.'
              )}{' '}
              {saveError}
              <button onClick={() => void queue.flush().catch(report)}>
                {t('Retry save', 'Thử lưu lại')}
              </button>
            </div>
          )}
          {current ? (
            <>
              {selected?.archivedAt && (
                <div className="trash-banner">
                  <Archive size={15} />
                  <span>{multiple ? countLabel : t('Read-only archive', 'Kho lưu trữ · Chỉ đọc')}</span>
                  <button onClick={() => restoreNotes(ids)}>{t('Unarchive', 'Lấy ra khỏi kho')}</button>
                  <button className="danger" onClick={() => setModal({ type: 'delete', ids })}>
                    {t('Delete permanently', 'Xoá vĩnh viễn')}
                  </button>
                </div>
              )}
              <RichEditor
                toolbarEnd={
                  <>
                    {noteButtons}
                    {focusButton}
                  </>
                }
                key={current.id}
                onReady={(editor) => {
                  activeEditor.current = editor;
                  setStatsEditor(editor);
                  const target=plannerTask.current;
                  if(editor && target?.id===current.id){
                    plannerTask.current=null;
                    if(current.revision===target.revision){
                      let ordinal=0;
                      editor.state.doc.descendants((node,pos)=>{
                        if(node.type.name==='taskItem' && ordinal++===target.ordinal){
                          editor.commands.focus(pos+2);
                        }
                      });
                    }
                  }
                  if (editor && pendingCursor.current?.id === current.id) {
                    const { pos } = pendingCursor.current;
                    pendingCursor.current = null;
                    editor.commands.focus(pos ?? 'end');
                  }
                }}
                find={find} closeFind={()=>setFind(undefined)}
                noteId={current.id}
                content={current.content}
                title={current.title}
                editable={!current.archivedAt}
                tags={selected && (
                  <div className="note-tags">
                    {!current.archivedAt && <div className="note-options">{(['dynamic','temporal'] as const).map(kind=>{
                      const label=kind==='dynamic'?t('Status','Trạng thái'):t('Time','Thời gian');
                      const targets=ids.has(current.id)?ids:new Set([current.id]);
                      return <button key={kind} onClick={e=>openActions(e,label,[
                        ...groupedActions(tag=>({...tagMenuItem(tag),label:tag.id==='builtin:time'?t('Deadline or timer','Đặt hạn hoặc bấm giờ'):tag.name,checked:current.tagIds.includes(tag.id),run:()=>changeTags(targets,undefined,tag.id)}),tagSections.filter(s=>s.kind===kind)),
                        {label:kind==='dynamic'?t('New status','Trạng thái mới'):t('New timer','Mốc thời gian mới'),run:()=>editTag(undefined,targets,undefined,'',kind)}
                      ])}>{label} ▾</button>
                    })}</div>}
                    {tagRows(visibleTags(current,quietTags), tagIndex).map(({ kind, tags }) => (
                      <div key={kind} className="editor-tag-row" data-kind={kind} role="group" aria-label={kind}>
                        {tags.map(tag => tagButton(tag, selected))}
                      </div>
                    ))}
                  </div>
                )}
                tools={{
                  notes,templates,
                  noteActions:current.template ? undefined : (name,arg)=>{
                    const actions=(label:string, op:string, data:Record<string,unknown>)=>({
                      label,run:async()=>{
                        let success=false;
                        await run(async()=>{
                          await request({op,ids:[current.id],...data});
                          success=true;
                        });
                        if(success) setTimeout(()=>reload(true),0);
                        return success;
                      }
                    });
                    const needle=normalizeSearch(arg);
                    const label=(tag:Tag)=>[tag.group,tag.name].filter(Boolean).join(' · ');
                    if(name==='tag'||name==='status') return tags.filter(tag=>
                      (name==='tag'?tagIndex.get(tag.id)?.kind==='static'&&!builtin(tag.id):tagIndex.get(tag.id)?.kind==='dynamic') &&
                      normalizeSearch(label(tag)).includes(needle) && !current.tagIds.includes(tag.id)
                    ).map(tag=>actions(label(tag),'assign',{add:tag.id}));
                    const items=current.tagIds.flatMap(id=>tagIndex.get(id)??[]);
                    if(name==='next') return items.flatMap(({tag,group})=>{
                      const next=nextState(group,tag.id);
                      return next?[actions(label(tag)+' → '+tagIndex.get(next)?.tag.name,'advance',{tag:tag.id})]:[];
                    });
                    return items.filter(item=>item.kind==='temporal').flatMap(({tag})=>{
                      const timer=current.timers?.[tag.id];
                      const running=timer?.ended===null;
                      if(name==='due') {
                        const delta=durationMs(arg);
                        if(!delta || running || Date.now()+delta>253402300799999) return [];
                        return [actions(label(tag)+' · '+arg,'assign',{add:tag.id,deadline:{...current.deadlines?.[tag.id],mode:'countdown',dueAt:Date.now()+delta,completedAt:null}})];
                      }
                      if((name==='start')===running) return [];
                      return [actions(label(tag)+(arg?' · '+arg:''),'timer',{tag:tag.id,action:name==='milestone'?'mark':name,started:timer?.started,name:arg})];
                    });
                  },
                  folders: folderNames,
                  warn: onWindowError,
                  menu: openActions,
                  open: navigate,
                  openWindow,
                  backlinks,
                  create: (title) => {
                    const note = { ...newNote(current.folderId), title, tagIds: [...filters.tags] };
                    void request({ op: 'create', note })
                      .then(() => reload())
                      .catch(report);
                    return note;
                  },
                }}
                onTitleChange={(title) => edit(current.id, { title })}
                onChange={(content) => edit(current.id, { content })}
                meta={
                  <>
                    <span className="editor-location" data-hint-folder={current.folderId}>
                      <FolderIcon id={folderIcons[current.folderId]} size={15} />
                      {editorFolder?.name}
                    </span>
                    {current.template ? (<>
                      <button
                        type="button"
                        className="template-badge"
                        aria-haspopup="menu"
                        onClick={showTemplateMenu}
                      >
                        <FileText size={13} /> {t('Template', 'Mẫu')} <ChevronDown size={12} />
                      </button>
                      <button className="use-template" disabled={!current.revision&&!queue.pending}
                        onClick={e=>openActions(e,t('Choose destination','Chọn thư mục đích'),destinations(activeTemplate()!))}>{t('Use template','Dùng mẫu')}</button>
                      {current.title.includes('{{') && <span className="template-preview">{previewTitle(current.title)}</span>}
                      <button className="editor-add-tag" aria-label={t('Assign tags','Gắn thẻ')}
                        onClick={e=>assignTags(e,current.template ? new Set([current.id]) : ids)}><Tags size={14}/><Plus size={10}/></button>
                      {current.tagIds.map(id=>{const entry=tagIndex.get(id);return entry && <span className="stamp-tools" key={id}>
                        <KindIcon tag={entry.tag} kind={entry.kind} size={14}/>{entry.tag.name}</span>;})}
                    </>) : (
                      <>
                        <span>·</span>
                        <span
                          data-hint-text={
                            t('Created ', 'Ngày tạo ') +
                            creationTime(current.createdAt) +
                            ' · ' +
                            t('Modified ', 'Chỉnh sửa ') +
                            creationTime(current.updatedAt)
                          }
                        >
                          {new Date(current.updatedAt).toLocaleDateString(t('en-US', 'vi-VN'), {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric',
                          })}
                        </span>
                        <span>·</span>
                        <span className="stamp-tools">{new Date(current.updatedAt).toLocaleTimeString(t('en-US', 'vi-VN'), {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                        {!current.archivedAt && <button className="editor-add-tag" aria-label={t('Assign tags', 'Gắn thẻ')}
                          onClick={e=>assignTags(e,current.template ? new Set([current.id]) : ids)}><Tags size={14}/><Plus size={10}/></button>}
                        </span>
                      </>
                    )}
                  </>
                }
              />
            </>
          ) : (
            <div className={loaded ? 'empty-editor' : 'library-loading'} aria-busy={!loaded}>
              {noteButtons}
              {focusButton}
              {templateView ? <><LayoutTemplate size={38}/><h2>{t('Select a template','Chọn mẫu để chỉnh sửa')}</h2>
                <Button variant="primary" onClick={()=>editTemplate(QUICK)}>{t('New template','Tạo mẫu mới')}</Button></> :
              view === 'archive' ? (
                <h2>{t('Archive is empty', 'Kho lưu trữ đang trống')}</h2>
              ) : (
                <>
                  {' '}
                  <div className="empty-editor-icon">
                    <SquarePen size={38} strokeWidth={1.2} />
                  </div>
                  <h2>{t('Start a new page', 'Một trang mới đang chờ')}</h2>
                  <Button variant="primary" onClick={createNote}>
                    <Plus size={17} />
                    {t('New note', 'Ghi chú mới')}
                    <kbd>Ctrl N</kbd>
                  </Button>
                </>
              )}
            </div>
          )}
        </main>

        <aside
          inert={!layout.tagsVisible}
          id="tags-panel"
          className="tags-panel"
          {...panels.attributes('tags')}
          aria-label={t('Tags', 'Thẻ')}
          style={{
            order: panels.order('tags'),
            '--column-width': `${listLayout.tagsWidth || automatic.tagsWidth}px`,
          } as CSSProperties}
          onContextMenu={(e) => {
            if ((e.target as Element).closest('input')) return;
            openActions(e, t('Tags', 'Thẻ'), [
              { label: t('Add tag', 'Thêm thẻ'), icon: Plus, run: () => editTag() },
              { label: t('Clear tag filters', 'Bỏ lọc thẻ'), disabled: !filters.tags.length,
                run: () => changeView(view, { ...filters, tags: [] }, query) },
            ]);
          }}
        >
          <div className="panel-surface tags-surface">
            <TagBrowser sections={labelsOnly} filters={filters.tags}
              add={<IconButton label={t('Add tag', 'Thêm thẻ')} onClick={() => editTag()}>
                <Plus size={17} />
              </IconButton>}
            >
              {(tag) => (
                <div
                  key={tag.id}
                  className="folder-row"
                  onContextMenu={(e) => openActions(e, tag.name, tagActions(tag))}
                >
                  <button
                    className="nav-item"
                    aria-pressed={filters.tags.includes(tag.id)}
                    data-hint-tag={tag.id}
                    onPointerDown={e => dragTag(e, tag)}
                    onClick={() => toggleTag(tag.id)}
                  >
                    <KindIcon kind={tagIndex.get(tag.id)?.kind} tag={tag} />
                    <span>{tag.name}</span>
                    <small>{tag.count ?? 0}</small>
                  </button>
                  <button
                    className="folder-rename"
                    aria-label={t('Tag actions', 'Thao tác thẻ') + ' ' + tag.name}
                    onClick={(e) => openActions(e, tag.name, tagActions(tag))}
                  >
                    <MoreHorizontal size={15} />
                  </button>
                </div>
              )}
            </TagBrowser>
          </div>
          <ColumnResizer
            right={panels.tagsRight}
            label={t('Tags column width', 'Độ rộng cột thẻ')}
            controls="tags-panel"
            value={listLayout.tagsWidth}
            min={listLayout.folderMin}
            max={listLayout.tagsMax}
            onChange={(tagsWidth) => setColumnWidths((widths) => ({ ...widths, tagsWidth }))}
            onReset={() => setColumnWidths((widths) => ({ ...widths, tagsWidth: undefined }))}
          />
        </aside>

        {modal?.type==='capture' && <Dialog title={t('Quick note','Ghi nhanh')} onClose={()=>setModal(null)}>
          <Capture tags={labelsOnly.flatMap(section=>section.tags)} initialTags={modal.tagIds??[]} folders={workspace.folders} destination={modal.destination} save={work=>void run(async()=>{await work();setModal(null);reload(true)})}/>
        </Dialog>}
        {modal?.type==='palette' && <Palette mode={modal.mode} initial={modal.draft} lib={workspace} templates={templates}
          recent={recent.current} close={()=>setModal(null)} execute={execute} flush={()=>queue.flush()}
          advanced={advancedSearch} open={id=>{setModal(null);navigate(id);}}/>}
        {popup && <ActionMenu popup={popup} close={closePopup} pick={pickTags} page={pickerKeys && tagPanel}>{picker}</ActionMenu>}
        {!pickerKeys && tagPanel}
        <Suspense fallback={<div role="status" className="dialog-backdrop">{t('Loading…', 'Đang tải…')}</div>}>
          {modal?.type === 'export' && (
            <Dialog title={t('Export notes', 'Xuất ghi chú')} onClose={() => setModal(null)}>
              <ExportPanel
                ids={modal.ids}
                query={criteria}
                info={workspace}
                theme={theme}
                settings={print}
                remember={setPrint}
                flush={() => queue.flush()}
                close={(message) => {
                  setModal(null);
                  if (message) setToast({ kind: 'success', message });
                }}
              />
            </Dialog>
          )}
        </Suspense>
        {modal?.type==='resetSprints' && <Dialog title={t('Reset Sprint Count?','Đặt lại Sprint Count?')} onClose={()=>setModal(null)}>
          <p>{modal.tag.group} · {t('This note only','Chỉ ghi chú này')}</p>
          <div className="dialog-actions">
            <Button onClick={()=>setModal(null)}>{t('Cancel','Hủy')}</Button>
            <Button onClick={()=>mutate({op:'resetSprints',ids:[modal.note],tag:modal.tag.id})}>{t('Reset','Đặt lại')}</Button>
          </div>
        </Dialog>}
        {modal?.type === 'removeTag' && (
          <Dialog
            title={t('Delete tag', 'Xoá thẻ') + ' “' + modal.tag.name + '”'}
            onClose={() => setModal(null)}
          >
            <p>{t('All notes will be kept.', 'Tất cả ghi chú vẫn được giữ lại.')}</p>
            <div className="dialog-actions">
              <Button onClick={() => setModal(null)}>{t('Cancel', 'Huỷ')}</Button>
              <Button
                onClick={() => {
                  mutate({ op: 'removeTag', id: modal.tag.id }, () => {
                    if (filters.tags.includes(modal.tag.id)) toggleTag(modal.tag.id);
                  });
                }}
              >
                {t('Delete tag', 'Xoá thẻ')}
              </Button>
            </div>
          </Dialog>
        )}
        {!inFolders && folderPanel}
        {modal?.type === 'move' && (
          <InlinePanel floating title={t('Move to folder', 'Chuyển đến thư mục')} close={closePanel}>
            <p className="dialog-description">
              {modal.ids.size > 1
                ? t(
                    `Move ${modal.ids.size} notes to the same folder.`,
                    `Chuyển ${modal.ids.size} ghi chú vào cùng một thư mục.`
                  )
                : t('Choose a new folder for this note.', 'Chọn một chỗ mới cho ghi chú này.')}
            </p>
            <input className="tag-search" type="search" value={folderQuery}
              aria-label={t('Find folder','Tìm thư mục')} placeholder={t('Find folder','Tìm thư mục')}
              onChange={event => filterFolders(event.target.value)}
              onKeyDown={event => {
                if (event.nativeEvent.isComposing || event.keyCode === 229) return;
                const first = event.currentTarget.nextElementSibling?.querySelector('button');
                if (event.key === 'Enter') first?.click();
                if (event.key === 'ArrowDown') first?.focus();
              }}/>
            <div className="move-options" onKeyDown={menuKeys}>
              {workspace.folders.filter(f => normalizeSearch(f.name).includes(normalizeSearch(folderQuery))).map((f) => (
                <button
                  key={f.id}
                  data-hint-folder={f.id}
                  onClick={() => {
                    moveNotes(modal.ids, f.id);
                  }}
                >
                  <FolderIcon id={folderIcons[f.id]} size={18} />
                  <span>{f.name}</span>
                </button>
              ))}
            </div>
              {!workspace.folders.some(f => normalizeSearch(f.name).includes(normalizeSearch(folderQuery))) &&
                <small role="status">{t('No matching folders','Không tìm thấy thư mục')}</small>}
          </InlinePanel>
        )}
        {modal?.type === 'deleteFolder' && (
          <Dialog
            title={t('Delete folder', 'Xoá thư mục') + ' “' + folderNames.get(modal.id) + '”?'}
            onClose={() => setModal(null)}
          >
            <p>
              {t('Templates moving with notes', 'Số mẫu chuyển cùng ghi chú')} ·{' '}
              {templates.filter((v) => v.folderId === modal.id).length}
            </p>
            <p>{t('Move active notes to', 'Chuyển các ghi chú đang dùng sang')}</p>
            <select value={destination} onChange={(e) => setDestination(e.target.value)}>
              {workspace.folders
                .filter((f) => f.id !== modal.id)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
            <p>
              {t(
                'Archived notes will stay in the archive under QuickNotes.',
                'Ghi chú đã lưu trữ sẽ ở lại trong kho, thuộc QuickNotes.'
              )}
            </p>
            <div className="dialog-actions">
              <Button onClick={() => setModal(null)}>{t('Cancel', 'Huỷ')}</Button>
              <Button
                onClick={() =>
                  mutate({ op: 'removeFolder', id: modal.id, target: destination }, () => {
                    setFolderIcon(modal.id, 'folder');
                    changeView('all');
                  })
                }
              >
                {t('Delete folder', 'Xoá thư mục')}
              </Button>
            </div>
          </Dialog>
        )}
        {modal?.type === 'deleteTemplate' && (
          <Dialog title={t('Delete template', 'Xóa mẫu') + ' “' + modal.item.name + '”?'} onClose={() => setModal(null)}>
            <p>{t('Notes made from this template will be kept. This cannot be undone.',
              'Các ghi chú tạo từ mẫu vẫn được giữ. Không thể hoàn tác việc xóa mẫu.')}</p>
            <div className="dialog-actions">
              <Button onClick={() => setModal(null)}>{t('Cancel','Hủy')}</Button>
              <Button className="danger" onClick={() => confirmDeleteTemplate(modal.item)}>{t('Delete template','Xóa mẫu')}</Button>
            </div>
          </Dialog>
        )}
        {modal?.type === 'delete' && (
          <Dialog title={t('Delete permanently', 'Xoá vĩnh viễn')} onClose={() => setModal(null)}>
            <p>
              {t('Notes to delete', 'Số ghi chú sẽ xoá')} · {modal.ids.size}
            </p>
            <p>
              {t('Broken links', 'Liên kết sẽ mất đích')} · {affected ?? '…'}.{' '}
              {t('This cannot be undone.', 'Không thể hoàn tác.')}
            </p>
            <div className="dialog-actions">
              <Button onClick={() => setModal(null)}>{t('Cancel', 'Huỷ')}</Button>
              <Button disabled={affected === undefined} className="danger" onClick={() => mutate({ op: 'delete', ids: [...modal.ids] })}>
                {t('Delete permanently', 'Xoá vĩnh viễn')}
              </Button>
            </div>
          </Dialog>
        )}
        {modal?.type === 'restore' && (
          <Dialog title={t('Restore library', 'Khôi phục thư viện')} onClose={() => setModal(null)}>
            <p>
              {t(
                'Choose a .notesbackup to replace the library. A safety copy is made first.',
                'Chọn tệp .notesbackup để thay thế thư viện. Notes sẽ lưu bản dự phòng trước.'
              )}
            </p>
            <div className="dialog-actions">
              <Button onClick={() => setModal(null)}>{t('Cancel', 'Huỷ')}</Button>
              <Button onClick={restore}>{t('Choose backup and replace', 'Chọn bản sao và thay thế')}</Button>
            </div>
          </Dialog>
        )}
        {(modal?.type === 'settings' || (detached && !modal)) && (
          <Dialog
            title={t('Settings', 'Cài đặt')}
            onClose={() => (detached ? void closeWindow() : setModal(null))}
          >
            <PreferencesPane
              current={section}
              choose={setSection}
              toggle={() => void changeSettingsWindow()}
              sections={[
                [
                  'general',
                  t('General', 'Chung'),
                  <>
                    {' '}
                    <div className="setting-row">
                      <strong>{t('Language', 'Ngôn ngữ')}</strong>
                      {languagePicker}
                    </div>
                  </>,
                ],
                [
                  'appearance',
                  t('Appearance', 'Giao diện'),
                  <>
                    {' '}
                    {themePicker}
                    <div className="setting-row zoom-setting">
                      <div>
                        <strong>{t('App zoom', 'Thu phóng ứng dụng')}</strong>
                        <p>{t('Applies to the whole workspace.', 'Áp dụng cho toàn bộ không gian làm việc.')}</p>
                      </div>
                      <div
                        className="zoom-controls"
                        role="group"
                        aria-label={t('App zoom', 'Thu phóng ứng dụng')}
                      >
                        <IconButton
                          label={t('Zoom out (Ctrl+-)', 'Thu nhỏ giao diện (Ctrl+-)')}
                          disabled={!canZoomOut}
                          onClick={zoomOut}
                        >
                          <Minus size={16} />
                        </IconButton>
                        <button
                          className="zoom-value"
                          aria-label={t('Reset zoom (Ctrl+0)', 'Đặt lại thu phóng (Ctrl+0)')}
                          title={t('Reset to 100% (Ctrl+0)', 'Đặt lại 100% (Ctrl+0)')}
                          onClick={resetZoom}
                        >
                          {Math.round(zoom * 100)}%
                        </button>
                        <IconButton
                          label={t('Zoom in (Ctrl++)', 'Phóng to giao diện (Ctrl++)')}
                          disabled={!canZoomIn}
                          onClick={zoomIn}
                        >
                          <Plus size={16} />
                        </IconButton>
                      </div>
                    </div>
                  </>,
                ],
                ['fonts', t('Typography', 'Phông chữ'), <FontSettings value={fonts} set={setFonts} />],
                [
                  'layout',
                  t('Layout', 'Bố cục'),
                  <>
                    {' '}
                    <div className="setting-row column-setting">
                      <div>
                        <strong>{t('Column widths', 'Độ rộng các cột')}</strong>
                        <p>
                          {t(
                            'Drag a divider to resize. Double-click to reset.',
                            'Kéo đường chia cột. Nhấp đúp để đặt lại.'
                          )}
                        </p>
                      </div>
                      <Button
                        variant="secondary"
                        onClick={() => setColumnWidths({ ...DEFAULT_COLUMN_WIDTHS })}
                      >
                        {t('Reset', 'Đặt lại')}
                      </Button>
                    </div>
                    <PanelPicker value={panelOrder} onChange={chooseLayout} />
                  </>,
                ],
                [
                  'notes',
                  t('Notes', 'Ghi chú'),
                  <>
                    {' '}
                    <div className="settings-section options">
                      <h3>
                        <List size={16} />
                        {t('Note list', 'Danh sách ghi chú')}
                      </h3>
                      {Object.entries({
                        details: t('Show details', 'Hiện chi tiết'),
                        date: t('Time', 'Thời gian'),
                        folder: t('Folder icon', 'Biểu tượng thư mục'),
                        tags: t('Tags', 'Thẻ'),
                        allRows: t('Separate tag rows', 'Tách dòng thời gian, trạng thái và thẻ'),
                      }).map(([key, label]) => (
                        <label key={key}>
                          <input
                            type="checkbox"
                            checked={display[key]}
                            disabled={(!display.details && (key === 'folder' || key === 'tags')) || (key === 'allRows' && !(display.details && display.tags))}
                            onChange={() => setDisplay({ ...display, [key]: !display[key] })}
                          />
                          {label}
                        </label>
                      ))}
                    </div>
                  </>,
                ],
                [
                  'backup',
                  t('Backup', 'Sao lưu'),
                  <>
                    {' '}
                    {native && (
                      <div className="settings-section">
                        <h3>
                          <HardDrive size={16} />
                          {t('Library', 'Thư viện')} · SQLite
                        </h3>
                        <div className="backup-actions">
                          <Button onClick={importFiles}>
                            <ArrowUpFromLine size={16} />
                            {t('Import', 'Nhập')} .md / .notes
                          </Button>
                          <Button onClick={backup}>{t('Backup', 'Sao lưu')}</Button>
                          <Button onClick={() => setModal({ type: 'restore' })}>
                            {t('Restore', 'Khôi phục')}
                          </Button>
                        </div>
                        {stats && (
                          <div className="stats">
                            {Object.entries({
                              total: t('Total', 'Tổng'),
                              docs: t('Text', 'Bài viết'),
                              images: t('Images', 'Ảnh'),
                              search: t('Search', 'Chỉ mục'),
                              free: t('Unused', 'Có thể thu hồi'),
                            }).map(([key, label]) => (
                              <span key={key}>
                                {label} · {(stats[key] / 1048576).toFixed(2)} MiB
                              </span>
                            ))}
                          </div>
                        )}
                        <Button
                          onClick={() =>
                            void run(async () => {
                              await request({ op: 'optimize' });
                              await showStats();
                            })
                          }
                        >
                          {t('Optimize storage', 'Tối ưu dung lượng')}
                        </Button>
                      </div>
                    )}
                    {!native && <p>{t('Available on desktop', 'Chỉ dùng trong ứng dụng desktop')}</p>}
                  </>,
                ],
                [
                  'keys',
                  t('Shortcuts', 'Phím tắt'),
                  <>
                    {' '}
                    <div className="settings-section">
                      <h3>
                        <Keyboard size={16} />
                        {t('Keyboard shortcuts', 'Một vài lối tắt')}
                      </h3>
                      <dl className="shortcuts">
                        {[
                          [t('New window', 'Cửa sổ mới'), 'Ctrl+Shift+N'],
                          [t('Toggle folder names', 'Hiện hoặc ẩn tên thư mục'), 'Ctrl+\\'],
                          [t('Settings', 'Cài đặt'), 'Ctrl+,'],
                          [t('Close window', 'Đóng cửa sổ'), 'Ctrl+W'],
                          [t('Quit', 'Thoát'), 'Ctrl+Q'],
                        ].map(([label, shortcut]) => (
                          <div key={shortcut}>
                            <dt>{label}</dt>
                            <dd>
                              <kbd>{shortcut}</kbd>
                            </dd>
                          </div>
                        ))}
                        <div>
                          <dt>{t('New note', 'Ghi chú mới')}</dt>
                          <dd>
                            <kbd>Ctrl</kbd>
                            <kbd>N</kbd>
                          </dd>
                        </div>
                        <div>
                          <dt>{t('Find by title', 'Tìm theo tiêu đề')}</dt>
                          <dd>
                            <kbd>Ctrl</kbd>
                            <kbd>P</kbd>
                          </dd>
                        </div>
                        <div>
                          <dt>{t('Command palette', 'Bảng lệnh')}</dt>
                          <dd>
                            <kbd>Ctrl</kbd>
                            <kbd>Shift</kbd>
                            <kbd>P</kbd>
                          </dd>
                        </div>
                        <div>
                          <dt>{t('Find in note','Tìm trong ghi chú')}</dt><dd><kbd>Ctrl F</kbd></dd>
                        </div>
                        <div>
                          <dt>{t('Find in all notes','Tìm nội dung toàn cục')}</dt><dd><kbd>Ctrl Shift F</kbd></dd>
                        </div>
                        <div>
                          <dt>{t('Back / forward', 'Lùi / tiến')}</dt>
                          <dd>
                            <kbd>Alt</kbd>
                            <kbd>← / →</kbd>
                          </dd>
                        </div>
                        <div>
                          <dt>{t('Export note', 'Xuất ghi chú')}</dt>
                          <dd>
                            <kbd>Ctrl</kbd>
                            <kbd>Shift</kbd>
                            <kbd>E</kbd>
                          </dd>
                        </div>
                        <div>
                          <dt>{t('Save now', 'Lưu ngay')}</dt>
                          <dd>
                            <kbd>Ctrl</kbd>
                            <kbd>S</kbd>
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </>,
                ],
                [
                  'guide',
                  t('Quick guide', 'Hướng dẫn sử dụng'),
                  <p>
                    {t(
                      'Type [[ to link a note. Drag a note to Template note. Type / for quick insert. Insert a diagram, select a shape and drag on the page. Double-click to edit labels. Right-click a shape, a connector or the canvas for more actions.',
                      'Gõ [[ để liên kết ghi chú. Kéo bài vào Mẫu ghi chú để chuyển thành mẫu. Gõ / để chèn nhanh. Chèn sơ đồ, chọn hình và kéo trên trang. Nhấp đúp để sửa nhãn. Bấm phải vào hình, đường nối hoặc vùng trống để xem thêm thao tác.'
                    )}
                  </p>,
                ],
                [
                  'about',
                  t('About', 'Giới thiệu'),
                  <>
                    {' '}
                    <p className="dialog-description">
                      {t('Your workspace ', 'Không gian ghi chú của bạn ')}
                      <span className="version-badge">{appVersion}</span>
                    </p>
                  </>,
                ],
              ]}
            />
          </Dialog>
        )}

        {restoredPath && <div className="restore-copy" role="status">
          <span>{t('Previous library saved in ', 'Thư viện trước đã được lưu tại ')}{restoredPath}</span>
          <Button onClick={() => setRestoredPath(null)}>{t('Dismiss','Đóng')}</Button>
        </div>}
        <footer className="workspace-status" data-quiet={(focus || detached) && !toast && saveStatus !== 'error'}>
      <span className={`save-state ${saveStatus}`} aria-live="polite" title={saveLabel}>
        {saveStatus === 'saved' ? (
          <CheckCheck size={14} />
        ) : saveStatus === 'error' ? (
          <CircleAlert size={15} />
        ) : (
          <span className="saving-dot" />
        )}
        <span className="save-label">{saveLabel}</span>
      </span>
          {notification}
          {statsEditor && !focus && <DocumentStats editor={statsEditor} />}
          {layout.notesVisible && !focus && !detached && !planning && (
            <button type="button" className="tags-toggle" data-edge={panels.tagsRight ? 'right' : 'left'}
              aria-expanded={layout.tagsVisible} aria-controls="tags-panel"
              aria-label={tagToggleLabel} data-hint-text={tagToggleLabel}
              onClick={() => toggleTags(open => !open)}>
              <TagPanelIcon size={16} aria-hidden="true" />
            </button>
          )}
        </footer>
        <LibraryTooltip library={workspace} />
      </div>
    </WindowFrame>
  );
}

function DocumentStats({editor}: {editor: Editor}) {
  const [counts, setCounts] = useState({ words: 0, characters: 0 });
  useEffect(() => {
    let timer = 0;
    if (editor.isDestroyed) return;
    const read = () => {
      if (editor.isDestroyed || editor.view.composing) return;
      const text = editor.getText({ blockSeparator: '\n' });
      setCounts({ words: text.match(/\S+/gu)?.length ?? 0, characters: Array.from(text).length });
    };
    const schedule = () => {
      clearTimeout(timer);
      timer = window.setTimeout(read, 300);
    };
    const dom = editor.view.dom;
    editor.on('update', schedule);
    dom.addEventListener('compositionend', schedule);
    read();
    return () => {
      clearTimeout(timer);
      editor.off('update', schedule);
      dom.removeEventListener('compositionend', schedule);
    };
  }, [editor]);
  return <span className="document-stats">{counts.words} {t('words', 'từ')} · {counts.characters} {t('characters','ký tự')}</span>;
}

function menuKeys(event: React.KeyboardEvent<HTMLDivElement>) {
  if (event.nativeEvent.isComposing || event.keyCode === 229) return;
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
  event.preventDefault();
  const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  const index = items.indexOf(document.activeElement as HTMLButtonElement);
  const next =
    event.key === 'Home'
      ? 0
      : event.key === 'End'
        ? items.length - 1
        : (index + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
  items[next]?.focus();
}
