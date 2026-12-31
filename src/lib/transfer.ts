import { MarkdownManager } from '@tiptap/markdown';
import { parseRich } from './rich-markdown';
import { richContentExtensions, validateRichDocument } from './schema';
import { exchange, request } from './storage';
import { newNote } from './model';
import type { JSONContent } from '@tiptap/core';
import { safeFilename, docToMarkdown, docToPlainText } from './export';
import type { NoteDocument } from '../types';

type Source = { name: string; text: string; images: Record<string, string> };
export function fromMarkdown(file: Source, folder: string, parser: MarkdownManager) {
  const note = newNote(folder);
  note.title = file.name.replace(/\.md$/i, '').slice(0, 1000);
  function read(source: string): JSONContent[] {
    try {
      const doc = parseRich(source, parser, file.images);
      validateRichDocument(doc);
      return doc.content ?? [];
    } catch {
      const blocks = source.split(/\n\s*\n/);
      if (blocks.length > 1) return blocks.flatMap(read);
      return [{ type: 'paragraph', content: source ? [{ type: 'text', text: source }] : [] }];
    }
  }
  const content = read(file.text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'));
  if (content.length) note.content = { type: 'doc', content };
  return note;
}
export async function importNotes(folder: string) {
  const r = await exchange<{ md: Source[]; received: number } | null>({ op: 'pick' });
  if (!r) return 0;
  const parser = new MarkdownManager({ extensions: richContentExtensions() });
  const notes = r.md.map((file) => fromMarkdown(file, folder, parser));
  if (notes.length) await request({ op: 'import', notes });
  return notes.length + r.received;
}
export function filenames(rows: { id: string; title: string }[], extension: string) {
  const used = new Set<string>();
  const names = new Map<string, string>();
  for (const n of rows) {
    const base = safeFilename(n.title, extension)
      .slice(0, -extension.length - 1)
      .replace(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i, '_$1$2');
    let candidate = base + '.' + extension,
      count = 1;
    while (used.has(candidate.toLowerCase())) candidate = base + ' (' + ++count + ').' + extension;
    used.add(candidate.toLowerCase());
    names.set(n.id, candidate);
  }
  return names;
}
export function textFile(note: NoteDocument, md: boolean, names: Map<string, string>) {
  const assets = new Set<string>();
  function visit(n: JSONContent) {
    if (n.type === 'noteImage') assets.add(n.attrs!.key);
    n.content?.forEach(visit);
  }
  visit(note.content);
  let text = note.title + '\n\n' + docToPlainText(note.content) + '\n';
  if (md)
    text = docToMarkdown(note.title, note.content).replace(/\]\(#note-([^)]+)\)/g, (raw, id) => {
      const file = names.get(decodeURIComponent(id));
      return file ? '](' + encodeURIComponent(file).replaceAll('(', '%28').replaceAll(')', '%29') + ')' : raw;
    });
  return { text, assets: [...assets] };
}

/** Use the same image path checks and lifetime as pasted pictures. */
export async function rasterizeDiagrams(note: NoteDocument) {
  const { diagramSVG } = await import('./diagram-svg');
  const { sceneHeight } = await import('./diagram');
  const { saveImage } = await import('./images');
  const visit = async (node: JSONContent): Promise<JSONContent[]> => {
    if (node.type !== 'diagram') {
      if (!node.content) return [node];
      const content: JSONContent[] = [];
      for (const child of node.content) content.push(...(await visit(child)));
      return [{ ...node, content }];
    }
    const scene = node.attrs!.scene;
    const total = sceneHeight(scene.items),
      out: JSONContent[] = [];
    for (let y = 0; y < total; y += 2000) {
      const height = Math.min(total - y, 2000);
      const url = URL.createObjectURL(new Blob([diagramSVG(scene, y, height)], { type: 'image/svg+xml' }));
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = 1440;
        canvas.height = height * 2;
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
        const png = await new Promise<Blob>((ok, fail) =>
          canvas.toBlob((b) => (b ? ok(b) : fail(Error('PNG export failed'))))
        );
        const key = await saveImage(png);
        out.push({
          type: 'paragraph',
          content: [{ type: 'noteImage', attrs: { key, width: 100, caption: 'Diagram' } }],
        });
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    return out;
  };
  return { ...note, content: (await visit(note.content))[0] };
}
