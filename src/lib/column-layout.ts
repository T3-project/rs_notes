/** Missing keys stay automatic. Explicit widths from older versions remain valid. */
export interface ColumnWidths {
  folderWidth?: number;
  notesWidth?: number;
  tagsWidth?: number;
}

export const DEFAULT_COLUMN_WIDTHS: Readonly<ColumnWidths> = {};
export const FOLDERS_BREAKPOINT = 960;
export const LIST_BREAKPOINT = 720;
export const RAIL_WIDTH = 60;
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
    tagsWidth: Math.max(176, Math.min(240, grid(width * .145))),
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
  const tagsWidth = boundedWidth(widths.tagsWidth, FOLDER_MIN, FOLDER_MAX);
  const notesWidth = boundedWidth(widths.notesWidth, NOTES_MIN, NOTES_MAX);
  return {
    ...(folderWidth !== undefined && { folderWidth }),
    ...(tagsWidth !== undefined && { tagsWidth }),
    ...(notesWidth !== undefined && { notesWidth }),
  };
}

export interface ColumnLayout extends Required<ColumnWidths> {
  foldersFull: boolean;
  tagsVisible: boolean;
  tagsMax: number;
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
  { foldersOpen, focus, tagsOpen, innerWidth }: {
    foldersOpen: boolean; focus: boolean; tagsOpen?: boolean; innerWidth?: number;
  },
): ColumnLayout {
  const availableWidth = Number.isFinite(containerWidth) ? Math.max(0, Math.floor(containerWidth)) : 0;
  const desired = { ...automaticWidths(availableWidth), ...normalizeColumnWidths(preferred) };
  const notesVisible = !focus && availableWidth >= LIST_BREAKPOINT;
  const wide = availableWidth >= FOLDERS_BREAKPOINT;
  const tagsVisible = notesVisible && (tagsOpen ?? wide);
  const foldersFull = notesVisible && wide && foldersOpen;
  let folderWidth = !notesVisible ? 0 : foldersFull ? desired.folderWidth : RAIL_WIDTH;
  let tagsWidth = tagsVisible ? desired.tagsWidth : 0;
  let notesWidth = notesVisible ? desired.notesWidth : 0;

  // Shrink overflow temporarily. A resize on one divider never moves another one.
  // Window breakpoints include the frame, but columns must fit its inner surface.
  const room = Math.min(availableWidth, innerWidth ?? availableWidth) - EDITOR_MIN;
  const excess = () => Math.max(0, folderWidth + notesWidth + tagsWidth - room);
  if (tagsVisible) tagsWidth -= Math.min(excess(), tagsWidth - FOLDER_MIN);
  if (foldersFull) folderWidth -= Math.min(excess(), folderWidth - FOLDER_MIN);
  if (notesVisible) notesWidth -= Math.min(excess(), notesWidth - NOTES_MIN);
  const cap = (value: number, min: number, max: number) =>
    Math.max(min, Math.min(max, room - folderWidth - notesWidth - tagsWidth + value));

  return {
    foldersFull, tagsVisible, notesVisible, folderWidth, notesWidth, tagsWidth,
    folderMin: FOLDER_MIN,
    folderMax: cap(folderWidth, FOLDER_MIN, FOLDER_MAX),
    tagsMax: cap(tagsWidth, FOLDER_MIN, FOLDER_MAX),
    notesMin: NOTES_MIN,
    notesMax: cap(notesWidth, NOTES_MIN, NOTES_MAX),
  };
}

export const panelOrders = {
  'folder-list-editor-tags': ['folder', 'list', 'editor', 'tags'],
  'tags-editor-list-folder': ['tags', 'editor', 'list', 'folder'],
} as const;

export type PanelOrder = keyof typeof panelOrders;
export type Panel = (typeof panelOrders)[PanelOrder][number];

// Preserve the list side when migrating the four previous arrangements.
export function readPanelOrder(value: unknown): PanelOrder {
  return value === 'tags-editor-list-folder' || value === 'editor-list-folder' || value === 'folder-editor-list'
    ? 'tags-editor-list-folder' : 'folder-list-editor-tags';
}

export function panelPositions(order: PanelOrder, withTags: boolean, withList: boolean) {
  const panels = panelOrders[order];
  const visible = panels.filter(panel => panel === 'editor' || (panel === 'tags' ? withTags : withList));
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
    tagsRight: right('tags'),
    order: (panel: Panel) => panels.indexOf(panel),
  };
}
