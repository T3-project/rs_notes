import { Node, type Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { t } from './i18n';

export const latexLimit = 4096;
export function validLatex(source: unknown): source is string {
  return (
    typeof source === 'string' && !!source.trim() && !source.includes('\0') && source.length <= latexLimit
  );
}
export function isMath(name?: string) {
  return name === 'mathInline' || name === 'mathBlock';
}
export type MathRequest = { source?: string; snippet?: number };
export function openMath(editor: Editor, detail: MathRequest = {}) {
  if (editor.isEditable && !editor.isDestroyed && !editor.view.composing)
    editor.view.dom.dispatchEvent(new CustomEvent('notes:math', { detail }));
}
export function selectedFormula(editor: Editor) {
  const { selection } = editor.state;
  return selection instanceof NodeSelection && isMath(selection.node.type.name) ? selection.node : null;
}

function formula(display: boolean) {
  const tag = display ? 'div' : 'span';
  return Node.create({
    name: display ? 'mathBlock' : 'mathInline',
    group: display ? 'block' : 'inline',
    inline: !display,
    atom: true,
    selectable: true,
    addAttributes: () => ({ latex: { default: '' } }),
    parseHTML: () => [
      {
        tag: tag + '[data-notes-math]',
        getAttrs: (element) => {
          const latex = element.getAttribute('data-notes-math');
          return validLatex(latex) ? { latex } : false;
        },
      },
    ],
    renderHTML: ({ node }) => [tag, { 'data-notes-math': node.attrs.latex }, node.attrs.latex],
    renderText: ({ node }) => node.attrs.latex,
    addNodeView:
      () =>
      ({ node, editor, getPos }) => {
        const dom = document.createElement(tag);
        const { latex } = node.attrs;
        dom.contentEditable = 'false';
        dom.dataset.formula = display ? 'block' : 'inline';
        dom.textContent = latex;
        dom.title = t('Double-click to edit formula', 'Nhấp đúp để sửa công thức');
        if (validLatex(latex))
          void import('./math-render').then(({ renderFormula }) => renderFormula(dom, latex, display));
        dom.ondblclick = (event) => {
          const pos = getPos();
          if (pos === undefined || !editor.isEditable) return;
          event.preventDefault();
          editor.commands.setNodeSelection(pos);
          openMath(editor);
        };
        return { dom, ignoreMutation: () => true };
      },
    addKeyboardShortcuts() {
      return {
        Enter: ({ editor }) => {
          if (!editor.isEditable || editor.view.composing || selectedFormula(editor)?.type.name !== this.name)
            return false;
          openMath(editor);
          return true;
        },
      };
    },
  });
}
export const mathInline = formula(false);
export const mathBlock = formula(true);
