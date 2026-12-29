import { describe, expect, it } from 'vitest';
import { DEFAULT_COLUMN_WIDTHS, fitColumnWidths, normalizeColumnWidths, panelPositions, readPanelOrder } from './column-layout';

describe('resizable columns', () => {
  it('validates persisted widths without accepting invalid numeric data', () => {
    expect(normalizeColumnWidths({ folderWidth: Number.NaN, notesWidth: '500' })).toEqual(DEFAULT_COLUMN_WIDTHS);
    expect(normalizeColumnWidths({ folderWidth: 999, notesWidth: 1 })).toEqual({ folderWidth: 360, notesWidth: 200 });
    expect(normalizeColumnWidths(null)).toEqual(DEFAULT_COLUMN_WIDTHS);
  });

  it('fits a smaller window while retaining the preferred sizes for expansion', () => {
    const preferred = { folderWidth: 300, notesWidth: 500 };
    const compact = fitColumnWidths(720, preferred, { foldersOpen: true, focus: false });
    expect(compact.folderWidth + compact.notesWidth).toBe(440);
    expect(compact.folderWidth).toBeGreaterThanOrEqual(160);
    expect(compact.notesWidth).toBeGreaterThanOrEqual(200);
    expect(fitColumnWidths(1260, preferred, { foldersOpen: true, focus: false })).toMatchObject(preferred);
    expect(preferred).toEqual({ folderWidth: 300, notesWidth: 500 });
  });

  it('exposes resize bounds that leave room for the other columns and editor', () => {
    const layout = fitColumnWidths(900, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false });
    expect(layout.folderMax + layout.notesWidth).toBeLessThanOrEqual(900 - 280);
    expect(layout.notesMax + layout.folderWidth).toBeLessThanOrEqual(900 - 280);
    expect(layout.folderWidth).toBeLessThanOrEqual(layout.folderMax);
    expect(layout.notesWidth).toBeLessThanOrEqual(layout.notesMax);
  });

  it('temporarily collapses navigation at high zoom instead of pushing the editor off screen', () => {
    expect(fitColumnWidths(639, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false })).toMatchObject({
      foldersVisible: false, notesVisible: true, folderWidth: 0,
    });
    expect(fitColumnWidths(478, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false })).toMatchObject({
      foldersVisible: false, notesVisible: true, folderWidth: 0, notesWidth: 200,
    });
    expect(fitColumnWidths(439, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false })).toMatchObject({
      foldersVisible: false, notesVisible: false, folderWidth: 0, notesWidth: 0,
    });
    const restored = fitColumnWidths(900, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false });
    expect(restored.foldersVisible).toBe(true);
    expect(restored.notesVisible).toBe(true);
  });

  it('honors explicit folder and focus modes without changing stored widths', () => {
    expect(fitColumnWidths(1260, DEFAULT_COLUMN_WIDTHS, { foldersOpen: false, focus: false })).toMatchObject({
      foldersVisible: false, folderWidth: 0, notesVisible: true, notesWidth: 300,
    });
    expect(fitColumnWidths(1260, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: true })).toMatchObject({
      foldersVisible: false, notesVisible: false, folderWidth: 0, notesWidth: 0,
    });
  });
});


it('validates stored orders and puts the settings button by the visible navigation', () => {
  for (const invalid of ['bad', '__proto__', undefined, null]) {
    expect(readPanelOrder(invalid)).toBe('folder-list-editor');
  }
  expect(panelPositions('folder-editor-list', false, true).gearRight).toBe(true);
  expect(panelPositions('list-editor-folder', false, true).gearRight).toBe(false);
});
