import { Plugin } from '@tiptap/pm/state';
import { dayKey, planLabel } from './planner';
import { isMath, mathBlock, mathInline, validLatex } from './math-nodes';
import { diagram, fileLink } from './extra-nodes';
import { validScene } from './diagram';
import { ink, noteLink, noteImage } from './rich-nodes';
import { t } from './i18n';
import { getSchema, type JSONContent } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import { TableKit } from '@tiptap/extension-table';

const ScheduledItem = TaskItem.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      plan: {
        default: null, keepOnSplit: false,
        parseHTML: () => null,
        renderHTML: attrs => attrs.plan ? { 'data-plan': planLabel(attrs.plan, dayKey()) } : {},
      },
      finished: { default: null, keepOnSplit: false, rendered: false },
    };
  },
  addProseMirrorPlugins() {
    return [...(this.parent?.() ?? []), new Plugin({
      appendTransaction(transactions, _before, state) {
        if (!transactions.some(tr => tr.docChanged)) return null;
        const tr = state.tr;
        state.doc.descendants((node,pos) => {
          if (node.type.name !== 'taskItem' || !node.attrs.plan) return;
          if (!!node.attrs.checked !== !!node.attrs.finished)
            tr.setNodeAttribute(pos,'finished',node.attrs.checked ? dayKey() : null);
        });
        return tr.docChanged ? tr : null;
      },
    })];
  },
});

// Shared by RichEditor and backup validation so their schemas cannot drift.
// Placeholder is added by the UI and does not affect document structure.
export function richContentExtensions() {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3] },
      link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
    }),
    ink('ink'),
    ink('highlight'),
    noteLink,
    noteImage,
    fileLink,
    diagram,
    mathBlock,
    mathInline,
    TaskList.configure(),
    ScheduledItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: true, lastColumnResizable: false } }),
  ];
}

// Building a schema does not create an Editor or use DOM.
const richDocumentSchema = getSchema(richContentExtensions());

/** Reject malformed backup structures before Tiptap can normalize/drop them. */
export function validateRichDocument(value: JSONContent): void {
  try {
    if (!value || value.type !== 'doc') throw new Error('Expected a document root');
    const doc = richDocumentSchema.nodeFromJSON(value);
    doc.check();
    doc.descendants((n) => {
      if (isMath(n.type.name) && !validLatex(n.attrs.latex)) throw Error('Invalid formula');
      if (n.type.name === 'diagram' && !validScene(n.attrs.scene)) throw Error('Invalid diagram');
      if (n.type.name === 'fileLink' && (typeof n.attrs.label !== 'string' || typeof n.attrs.id !== 'string'))
        throw Error('Invalid file');
    });
  } catch (cause) {
    throw new Error(
      t(
        'Invalid note structure. This backup cannot be imported.',
        'Cấu trúc nội dung ghi chú không hợp lệ. Không thể nhập bản sao lưu này.'
      ),
      { cause }
    );
  }
}
