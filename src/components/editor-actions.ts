import type { Editor } from '@tiptap/core';
import { t } from '../lib/i18n';
import type { Action } from './ActionMenu';

export function editorActions(editor: Editor, warn: (message: string) => void): Action[] {
  const { selection, doc } = editor.state;
  const selected = !selection.empty;
  const clipboard = (command: 'cut' | 'copy') => {
    editor.view.focus();
    if (!document.execCommand(command)) {
      warn(command === 'copy'
        ? t('Press Ctrl+C to copy.', 'Hãy nhấn Ctrl+C để sao chép.')
        : t('Press Ctrl+X to cut.', 'Hãy nhấn Ctrl+X để cắt.'));
    }
  };
  const paste = async () => {
    editor.view.focus();
    try {
      const text = await navigator.clipboard.readText();
      if (!text || editor.isDestroyed || editor.state.doc !== doc || !editor.state.selection.eq(selection)) return;
      editor.view.pasteText(text);
    } catch {
      warn(t('Could not read the clipboard. Press Ctrl+V to paste.', 'Không đọc được khay nhớ tạm. Hãy nhấn Ctrl+V để dán.'));
    }
  };
  const items: Action[] = [];
  if (editor.isEditable) {
    items.push(
      { label: t('Undo', 'Hoàn tác'), disabled: !editor.can().undo(), run: () => editor.chain().focus().undo().run() },
      { label: t('Redo', 'Làm lại'), disabled: !editor.can().redo(), run: () => editor.chain().focus().redo().run() },
      { label: t('Cut', 'Cắt'), disabled: !selected, run: () => clipboard('cut') },
    );
  }
  items.push({ label: t('Copy', 'Sao chép'), disabled: !selected, run: () => clipboard('copy') });
  if (editor.isEditable) {
    items.push(
      { label: t('Paste as plain text', 'Dán văn bản thuần'), run: paste },
      { label: t('Bold', 'In đậm'), run: () => editor.chain().focus().toggleBold().run() },
      { label: t('Italic', 'In nghiêng'), run: () => editor.chain().focus().toggleItalic().run() },
      { label: t('Underline', 'Gạch chân'), run: () => editor.chain().focus().toggleUnderline().run() },
      { label: t('Clear formatting', 'Xoá định dạng'), run: () => editor.chain().focus().unsetAllMarks().clearNodes().run() },
    );
  }
  items.push({ label: t('Select all', 'Chọn tất cả'), run: () => editor.chain().focus().selectAll().run() });
  return items;
}
