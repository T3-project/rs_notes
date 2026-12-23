import type { Editor } from '@tiptap/core';
import type { Action } from './ActionMenu';

export function editorActions(editor: Editor, warn: (message: string) => void): Action[] {
  const { selection, doc } = editor.state;
  const selected = !selection.empty;
  const clipboard = (command: 'cut' | 'copy') => {
    editor.view.focus();
    if (!document.execCommand(command)) {
      warn(command === 'copy' ? 'Hãy nhấn Ctrl+C để sao chép.' : 'Hãy nhấn Ctrl+X để cắt.');
    }
  };
  const paste = async () => {
    editor.view.focus();
    try {
      const text = await navigator.clipboard.readText();
      if (!text || editor.isDestroyed || editor.state.doc !== doc || !editor.state.selection.eq(selection)) return;
      editor.view.pasteText(text);
    } catch {
      warn('Không đọc được khay nhớ tạm. Hãy nhấn Ctrl+V để dán.');
    }
  };
  const items: Action[] = [];
  if (editor.isEditable) {
    items.push(
      { label: 'Hoàn tác', disabled: !editor.can().undo(), run: () => editor.chain().focus().undo().run() },
      { label: 'Làm lại', disabled: !editor.can().redo(), run: () => editor.chain().focus().redo().run() },
      { label: 'Cắt', disabled: !selected, run: () => clipboard('cut') },
    );
  }
  items.push({ label: 'Sao chép', disabled: !selected, run: () => clipboard('copy') });
  if (editor.isEditable) {
    items.push(
      { label: 'Dán văn bản thuần', run: paste },
      { label: 'In đậm', run: () => editor.chain().focus().toggleBold().run() },
      { label: 'In nghiêng', run: () => editor.chain().focus().toggleItalic().run() },
      { label: 'Gạch chân', run: () => editor.chain().focus().toggleUnderline().run() },
      { label: 'Xoá định dạng', run: () => editor.chain().focus().unsetAllMarks().clearNodes().run() },
    );
  }
  items.push({ label: 'Chọn tất cả', run: () => editor.chain().focus().selectAll().run() });
  return items;
}
