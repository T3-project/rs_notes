import {
  Undo2,
  Redo2,
  Scissors,
  Copy,
  Clipboard,
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Eraser,
} from 'lucide-react';
import type { Editor } from '@tiptap/core';
import { t } from '../lib/i18n';
import type { Action } from './ActionMenu';

export function editorActions(editor: Editor, warn: (message: string) => void): Action[] {
  const { selection, doc } = editor.state;
  const selected = !selection.empty;
  const clipboard = (command: 'cut' | 'copy') => {
    editor.view.focus();
    if (!document.execCommand(command)) {
      warn(
        command === 'copy'
          ? t('Press Ctrl+C to copy.', 'Hãy nhấn Ctrl+C để sao chép.')
          : t('Press Ctrl+X to cut.', 'Hãy nhấn Ctrl+X để cắt.')
      );
    }
  };
  const paste = async () => {
    editor.view.focus();
    try {
      const text = await navigator.clipboard.readText();
      if (!text || editor.isDestroyed || editor.state.doc !== doc || !editor.state.selection.eq(selection)) return;
      editor.view.pasteText(text);
    } catch {
      warn(
        t(
          'Could not read the clipboard. Press Ctrl+V to paste.',
          'Không đọc được khay nhớ tạm. Hãy nhấn Ctrl+V để dán.'
        )
      );
    }
  };
  const items: Action[] = [];
  if (editor.isEditable) {
    items.push(
      {
        icon: Undo2,
        shortcut: 'Ctrl+Z',
        label: t('Undo', 'Hoàn tác'),
        disabled: !editor.can().undo(),
        run: () => editor.chain().focus().undo().run(),
      },
      {
        icon: Redo2,
        shortcut: 'Ctrl+Shift+Z',
        label: t('Redo', 'Làm lại'),
        disabled: !editor.can().redo(),
        run: () => editor.chain().focus().redo().run(),
      },
      {
        icon: Scissors,
        group: true,
        shortcut: 'Ctrl+X',
        label: t('Cut', 'Cắt'),
        disabled: !selected,
        run: () => clipboard('cut'),
      }
    );
  }
  items.push({
    icon: Copy,
    shortcut: 'Ctrl+C',
    label: t('Copy', 'Sao chép'),
    disabled: !selected,
    run: () => clipboard('copy'),
  });
  if (editor.isEditable) {
    items.push(
      {
        icon: Clipboard,
        shortcut: 'Ctrl+V',
        label: t('Paste', 'Dán'),
        run: async () => {
          try {
            const data = await navigator.clipboard.read();
            if (editor.isDestroyed || editor.state.doc !== doc || !editor.state.selection.eq(selection)) return;
            const transfer = new DataTransfer();
            for (const item of data)
              for (const type of item.types) {
                const blob = await item.getType(type);
                if (type.startsWith('image/')) transfer.items.add(new File([blob], 'paste', { type }));
                if (type === 'text/plain' || type === 'text/html') transfer.setData(type, await blob.text());
              }
            if (editor.isDestroyed || editor.state.doc !== doc || !editor.state.selection.eq(selection)) return;
            editor.view.focus();
            editor.view.dom.dispatchEvent(
              new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true })
            );
          } catch {
            await paste();
          }
        },
      },
      { label: t('Paste as plain text', 'Dán văn bản thuần'), run: paste },
      {
        group: true,
        icon: Bold,
        label: t('Format', 'Định dạng'),
        children: [
          {
            icon: Bold,
            shortcut: 'Ctrl+B',
            label: t('Bold', 'In đậm'),
            run: () => editor.chain().focus().toggleBold().run(),
          },
          {
            icon: Italic,
            shortcut: 'Ctrl+I',
            label: t('Italic', 'In nghiêng'),
            run: () => editor.chain().focus().toggleItalic().run(),
          },
          {
            icon: Underline,
            shortcut: 'Ctrl+U',
            label: t('Underline', 'Gạch chân'),
            run: () => editor.chain().focus().toggleUnderline().run(),
          },
          {
            icon: Strikethrough,
            label: t('Strikethrough', 'Gạch ngang'),
            run: () => editor.chain().focus().toggleStrike().run(),
          },
          {
            icon: Eraser,
            label: t('Clear formatting', 'Xoá định dạng'),
            run: () => editor.chain().focus().unsetAllMarks().clearNodes().run(),
          },
        ],
      }
    );
  }
  items.push({
    group: true,
    shortcut: 'Ctrl+A',
    label: t('Select all', 'Chọn tất cả'),
    run: () => editor.chain().focus().selectAll().run(),
  });
  return items;
}
