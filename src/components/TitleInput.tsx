import { useEffect, useRef, useState, type RefObject } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { SmoothCaret } from './SmoothCaret';
import { currentLanguage, t } from '../lib/i18n';

const titleDoc = Node.create({ name: 'doc', topNode: true, content: 'text*', marks: '' });
const doc = (title: string) => ({ type: 'doc', content: title ? [{ type: 'text', text: title }] : [] });

export function TitleInput(props: {
  title: string;
  editable: boolean;
  onChange?: (title: string) => void;
  scrollRef: RefObject<HTMLDivElement | null>;
  enter: () => void;
}) {
  const latest = useRef(props);
  latest.current = props;
  const language = currentLanguage();
  const [extensions] = useState(() => [
    titleDoc,
    StarterKit.configure({
      bold: false,
      italic: false,
      code: false,
      strike: false,
      underline: false,
      document: false,
      paragraph: false,
      heading: false,
      blockquote: false,
      horizontalRule: false,
      codeBlock: false,
      hardBreak: false,
      bulletList: false,
      orderedList: false,
      listItem: false,
      listKeymap: false,
      trailingNode: false,
      link: false,
      dropcursor: false,
      gapcursor: false,
    }),
  ]);
  const editor = useEditor({
    extensions,
    content: doc(props.title),
    editable: props.editable,
    enableInputRules: false,
    enablePasteRules: false,
    shouldRerenderOnTransaction: false,
    editorProps: {
      attributes: () => ({
        class: 'editor-title',
        role: 'textbox',
        spellcheck: 'true',
        'aria-label': t('Note title', 'Tiêu đề ghi chú'),
        'data-hint': t('New note', 'Ghi chú mới'),
      }),
      handleKeyDown(view, event) {
        if (event.key !== 'Enter' || event.isComposing || event.keyCode === 229 || view.composing) return false;
        latest.current.enter();
        return true;
      },
      handleDrop: () => true,
      handlePaste(view, event) {
        const text = event.clipboardData?.getData('text/plain');
        if (text) view.dispatch(view.state.tr.insertText(text.replace(/[\r\n]+/g, ' ')));
        return true;
      },
    },
    onUpdate: ({ editor }) => {
      const text = editor.state.doc.textContent;
      if (text.length > 1000 || /[\r\n]/.test(text)) {
        editor.commands.setContent(doc(latest.current.title), { emitUpdate: false });
        return;
      }
      latest.current.onChange?.(text);
    },
  });
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(props.editable, false);
    editor.view.updateState(editor.state);
  }, [editor, props.editable, language]);
  useEffect(() => {
    if (editor && !editor.view.composing && editor.state.doc.textContent !== props.title)
      editor.commands.setContent(doc(props.title), { emitUpdate: false });
  }, [editor, props.title]);
  return (
    <>
      <EditorContent className="title-field" editor={editor} />
      <SmoothCaret editor={editor} scrollRef={props.scrollRef} enabled={props.editable} title />
    </>
  );
}
