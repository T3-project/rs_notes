import { describe, expect, it } from 'vitest';
import { DEFAULT_COLUMN_WIDTHS, fitColumnWidths, normalizeColumnWidths, panelPositions, readPanelOrder } from './column-layout';

describe('resizable columns', () => {
  it('validates persisted widths without accepting invalid numeric data', () => {
    expect(normalizeColumnWidths({ folderWidth: Number.NaN, notesWidth: '500' })).toEqual(DEFAULT_COLUMN_WIDTHS);
    expect(normalizeColumnWidths({ folderWidth: 999, notesWidth: 1 })).toEqual({ folderWidth: 360, notesWidth: 200 });
    expect(normalizeColumnWidths(null)).toEqual(DEFAULT_COLUMN_WIDTHS);
  });

  it.each([
    [720, 60, 252], [959, 60, 252], [960, 184, 252], [1260, 184, 296],
    [1360, 200, 320], [1680, 244, 360],
  ])('uses automatic column widths at %i CSS pixels', (width, folderWidth, notesWidth) => {
    expect(fitColumnWidths(width, {}, { foldersOpen: true, focus: false })).toMatchObject({ folderWidth, notesWidth });
  });

  it('keeps old preferences and resets each column independently', () => {
    const options = { foldersOpen: true, focus: false };
    const old = normalizeColumnWidths({ folderWidth: 220, notesWidth: 300 });
    expect(fitColumnWidths(1360, old, options)).toMatchObject({ folderWidth: 220, notesWidth: 300 });
    expect(fitColumnWidths(1360, { ...old, notesWidth: undefined }, options))
      .toMatchObject({ folderWidth: 220, notesWidth: 320 });
  });

  it('fits a smaller window while retaining the preferred sizes for expansion', () => {
    const preferred = { folderWidth: 300, notesWidth: 500 };
    const compact = fitColumnWidths(720, preferred, { foldersOpen: true, focus: false });
    expect(compact.folderWidth).toBe(60);
    expect(compact.notesWidth).toBe(380);
    expect(compact.notesWidth).toBeGreaterThanOrEqual(200);
    expect(fitColumnWidths(1260, preferred, { foldersOpen: true, focus: false })).toMatchObject(preferred);
    expect(preferred).toEqual({ folderWidth: 300, notesWidth: 500 });
  });

  it('exposes resize bounds that leave room for the other columns and editor', () => {
    const layout = fitColumnWidths(960, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false });
    expect(layout.folderMax + layout.notesWidth + layout.tagsWidth).toBeLessThanOrEqual(960 - 280);
    expect(layout.notesMax + layout.folderWidth + layout.tagsWidth).toBeLessThanOrEqual(960 - 280);
    expect(layout.folderWidth).toBeLessThanOrEqual(layout.folderMax);
    expect(layout.notesWidth).toBeLessThanOrEqual(layout.notesMax);
  });

  it('temporarily collapses navigation at high zoom instead of pushing the editor off screen', () => {
    expect(fitColumnWidths(959, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false })).toMatchObject({
      foldersFull: false, notesVisible: true, folderWidth: 60, tagsVisible: false,
    });
    expect(fitColumnWidths(719, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false })).toMatchObject({
      foldersFull: false, notesVisible: false, folderWidth: 0, notesWidth: 0,
    });
    expect(fitColumnWidths(439, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false })).toMatchObject({
      foldersFull: false, notesVisible: false, folderWidth: 0, notesWidth: 0,
    });
    const restored = fitColumnWidths(960, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: false });
    expect(restored.foldersFull).toBe(true);
    expect(restored.notesVisible).toBe(true);
  });

  it('toggles tags independently of folders and preserves room for the editor', () => {
    const options = {foldersOpen: true, focus: false};
    expect(fitColumnWidths(1260, {}, {...options, tagsOpen:false})).toMatchObject({
      foldersFull:true, tagsWidth:0, tagsVisible:false,
    });
    const compact = fitColumnWidths(720, {tagsWidth:300}, {...options, tagsOpen:true, innerWidth:718});
    expect(compact.tagsVisible).toBe(true);
    expect(compact.folderWidth + compact.tagsWidth + compact.notesWidth).toBeLessThanOrEqual(718 - 280);
    expect(fitColumnWidths(719, {}, {...options, tagsOpen:true}).tagsVisible).toBe(false);
  });

  it('honors explicit folder and focus modes without changing stored widths', () => {
    expect(fitColumnWidths(1260, DEFAULT_COLUMN_WIDTHS, { foldersOpen: false, focus: false })).toMatchObject({
      foldersFull: false, folderWidth: 60, tagsVisible: true, notesVisible: true, notesWidth: 296,
    });
    expect(fitColumnWidths(1260, DEFAULT_COLUMN_WIDTHS, { foldersOpen: true, focus: true })).toMatchObject({
      foldersFull: false, notesVisible: false, folderWidth: 0, notesWidth: 0,
    });
  });
});


it('validates stored orders and keeps the list on its configured side', () => {
  for (const invalid of ['bad', '__proto__', undefined, null]) {
    expect(readPanelOrder(invalid)).toBe('folder-list-editor-tags');
  }
  expect(readPanelOrder('editor-list-folder')).toBe('tags-editor-list-folder');
  expect(panelPositions(readPanelOrder('folder-editor-list'), false, true).listRight).toBe(true);
  expect(panelPositions(readPanelOrder('list-editor-folder'), false, true).listRight).toBe(false);
});
