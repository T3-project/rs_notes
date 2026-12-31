import { Node, type Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { ReactNodeViewRenderer, type NodeViewProps } from '@tiptap/react';
import { lazy, Suspense } from 'react';
import { emptyScene, diagramText } from './diagram';
import { t } from './i18n';
import { exchange } from './storage';
const Diagram = lazy(() => import('../components/Diagram'));
function DiagramView(props: NodeViewProps) {
  return (
    <Suspense fallback={null}>
      <Diagram {...props} />
    </Suspense>
  );
}
export const diagram = Node.create({
  name: 'diagram',
  group: 'block',
  atom: true,
  selectable: true,
  isolating: true,
  addAttributes: () => ({ scene: { default: null } }),
  renderHTML: ({ node }) => ['div', { 'data-diagram': '' }, diagramText(node.attrs.scene)],
  renderText: ({ node }) => diagramText(node.attrs.scene),
  addNodeView: () => ReactNodeViewRenderer(DiagramView),
});
export const fileLink = Node.create({
  name: 'fileLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ id: { default: '' }, label: { default: '' } }),
  renderHTML: ({ node }) => [
    'span',
    { 'data-file-id': node.attrs.id, role: 'link', tabindex: '0' },
    node.attrs.label,
  ],
  renderText: ({ node }) => node.attrs.label,
});
export function insertDiagram(editor: Editor) {
  if (!editor.isEditable) return;
  const scene = emptyScene();
  editor
    .chain()
    .focus()
    .insertContent({ type: 'diagram', attrs: { scene } })
    .command(({ tr }) => {
      // The command can split a paragraph or replace an empty one. Select the inserted atom in either case.
      tr.doc.descendants((node, pos) => {
        if (node.type.name === 'diagram' && node.attrs.scene === scene)
          tr.setSelection(NodeSelection.create(tr.doc, pos));
      });
      return true;
    })
    .run();
}
export async function pickFile(editor: Editor) {
  const { selection, doc } = editor.state;
  const attrs = await exchange<{ id: string; label: string } | null>({ op: 'localFile', action: 'pick' });
  if (!attrs) return;
  if (!editor.isEditable || editor.isDestroyed || editor.state.doc !== doc)
    throw Error(t('Document changed. Insert again.', 'Nội dung đã thay đổi. Hãy chèn lại.'));
  editor
    .chain()
    .focus()
    .insertContentAt({ from: selection.from, to: selection.to }, { type: 'fileLink', attrs })
    .run();
}
