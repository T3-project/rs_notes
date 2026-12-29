export interface ColumnWidths {
  folderWidth: number;
  notesWidth: number;
}

export const DEFAULT_COLUMN_WIDTHS: Readonly<ColumnWidths> = {
  folderWidth: 220,
  notesWidth: 300,
};

const FOLDER_MIN = 160;
const FOLDER_MAX = 360;
const NOTES_MIN = 200;
const NOTES_MAX = 520;
const EDITOR_MIN = 280;
const COMPACT_EDITOR_MIN = 240;

function boundedWidth(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value)))
    : fallback;
}

/** Preferences are desired widths, independent of the currently available space. */
export function normalizeColumnWidths(value: unknown): ColumnWidths {
  const widths = value && typeof value === 'object' ? value as Partial<ColumnWidths> : {};
  return {
    folderWidth: boundedWidth(widths.folderWidth, DEFAULT_COLUMN_WIDTHS.folderWidth, FOLDER_MIN, FOLDER_MAX),
    notesWidth: boundedWidth(widths.notesWidth, DEFAULT_COLUMN_WIDTHS.notesWidth, NOTES_MIN, NOTES_MAX),
  };
}

export interface ColumnLayout extends ColumnWidths {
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
  const desired = normalizeColumnWidths(preferred);
  const notesVisible = !focus && availableWidth >= NOTES_MIN + COMPACT_EDITOR_MIN;
  const foldersVisible = notesVisible && foldersOpen && availableWidth >= FOLDER_MIN + NOTES_MIN + EDITOR_MIN;
  const editorMin = Math.min(EDITOR_MIN, Math.max(COMPACT_EDITOR_MIN, availableWidth - NOTES_MIN));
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
