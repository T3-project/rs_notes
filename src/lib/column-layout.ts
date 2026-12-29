/** Missing keys stay automatic. Explicit widths from older versions remain valid. */
export interface ColumnWidths {
  folderWidth?: number;
  notesWidth?: number;
}

export const DEFAULT_COLUMN_WIDTHS: Readonly<ColumnWidths> = {};
export const FOLDERS_BREAKPOINT = 960;
export const LIST_BREAKPOINT = 720;
const FOLDER_MIN = 160;
const FOLDER_MAX = 360;
const NOTES_MIN = 200;
const NOTES_MAX = 520;
const EDITOR_MIN = 280;

export function automaticWidths(width: number): Required<ColumnWidths> {
  const navigation = (3 - Math.sqrt(5)) / 2;
  const grid = (value: number) => 4 * Math.round(value / 4);
  return {
    folderWidth: Math.max(184, Math.min(244, grid(width * navigation * navigation))),
    notesWidth: Math.max(252, Math.min(360, grid(width * navigation * (1 - navigation)))),
  };
}

function boundedWidth(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.max(min, Math.min(max, Math.round(value)));
}

export function normalizeColumnWidths(value: unknown): ColumnWidths {
  const widths = value && typeof value === 'object' ? value as ColumnWidths : {};
  const folderWidth = boundedWidth(widths.folderWidth, FOLDER_MIN, FOLDER_MAX);
  const notesWidth = boundedWidth(widths.notesWidth, NOTES_MIN, NOTES_MAX);
  return {
    ...(folderWidth !== undefined && { folderWidth }),
    ...(notesWidth !== undefined && { notesWidth }),
  };
}

export interface ColumnLayout extends Required<ColumnWidths> {
  foldersVisible: boolean;
  notesVisible: boolean;
  folderMin: number;
  folderMax: number;
  notesMin: number;
  notesMax: number;
}

/**
 * Fit visible columns to CSS pixels, including page zoom. A narrow viewport may
 * temporarily hide navigation; it never overwrites the user's preferred widths.
 * The editor keeps a usable minimum instead of extending beyond the window.
 */
export function fitColumnWidths(
  containerWidth: number,
  preferred: ColumnWidths,
  { foldersOpen, focus }: { foldersOpen: boolean; focus: boolean },
): ColumnLayout {
  const availableWidth = Number.isFinite(containerWidth) ? Math.max(0, Math.floor(containerWidth)) : 0;
  const desired = { ...automaticWidths(availableWidth), ...normalizeColumnWidths(preferred) };
  const notesVisible = !focus && availableWidth >= LIST_BREAKPOINT;
  const foldersVisible = notesVisible && foldersOpen && availableWidth >= FOLDERS_BREAKPOINT;
  const editorMin = EDITOR_MIN;
  let folderWidth = foldersVisible ? desired.folderWidth : 0;
  let notesWidth = notesVisible ? desired.notesWidth : 0;

  let overflow = folderWidth + notesWidth + editorMin - availableWidth;
  if (notesVisible && overflow > 0) {
    const reduction = Math.min(overflow, notesWidth - NOTES_MIN);
    notesWidth -= reduction;
    overflow -= reduction;
  }
  if (foldersVisible && overflow > 0) folderWidth -= Math.min(overflow, folderWidth - FOLDER_MIN);

  return {
    foldersVisible,
    notesVisible,
    folderWidth,
    notesWidth,
    folderMin: FOLDER_MIN,
    folderMax: Math.max(FOLDER_MIN, Math.min(FOLDER_MAX, availableWidth - notesWidth - editorMin)),
    notesMin: NOTES_MIN,
    notesMax: Math.max(NOTES_MIN, Math.min(NOTES_MAX, availableWidth - folderWidth - editorMin)),
  };
}

export const panelOrders = {
  'folder-list-editor': ['folder', 'list', 'editor'],
  'folder-editor-list': ['folder', 'editor', 'list'],
  'list-editor-folder': ['list', 'editor', 'folder'],
  'editor-list-folder': ['editor', 'list', 'folder'],
} as const;

export type PanelOrder = keyof typeof panelOrders;
export type Panel = (typeof panelOrders)[PanelOrder][number];

export function readPanelOrder(value: unknown): PanelOrder {
  return typeof value === 'string' && Object.hasOwn(panelOrders, value)
    ? value as PanelOrder : 'folder-list-editor';
}

/** Keep the editor mounted while changing the visual order or collapsing navigation. */
export function panelPositions(order: PanelOrder, withFolders: boolean, withList: boolean) {
  const panels = panelOrders[order];
  const visible = panels.filter(panel => panel === 'editor' || (panel === 'folder' ? withFolders : withList));
  const right = (panel: Panel) => panels.indexOf(panel) > panels.indexOf('editor');
  const attributes = (panel: Panel) => ({
    'data-side': right(panel) ? 'right' : 'left',
    'data-first': visible[0] === panel,
    'data-last': visible.at(-1) === panel,
  });
  return {
    attributes,
    folderRight: right('folder'),
    listRight: right('list'),
    gearRight: withList && right(withFolders ? 'folder' : 'list'),
    order: (panel: Panel) => panels.indexOf(panel),
  };
}
