import { test, expect } from 'vitest';
import { MarkdownManager } from '@tiptap/markdown';
import { richContentExtensions } from './schema';
import { fromMarkdown, filenames, textFile } from './transfer';
import { normalizeSearch, newNote } from './model';
import { docToPlainText } from './export';

test('Markdown imports make new ids and never load HTML or remote images', () => {
  const p = new MarkdownManager({ extensions: richContentExtensions() });
  const f = {
    name: 'Ý tưởng.md',
    images: {},
    text: '## Đề mục\n\n**đậm**\n\n<script>alert(1)</script>\n\n![x](https://example.test/x)\n\n- [x] done',
  };
  const a = fromMarkdown(f, 'q', p),
    b = fromMarkdown(f, 'q', p);
  expect(a.id).not.toEqual(b.id);
  expect(a.title).toBe('Ý tưởng');
  expect(a.content.content![0].type).toBe('heading');
  expect(JSON.stringify(a.content)).toContain('"bold"');
  expect(JSON.stringify(a.content)).not.toContain('noteImage');
  expect(normalizeSearch(docToPlainText(a.content))).toContain('de muc');
});
test('deduplicates filenames, preserves captions and relative links', () => {
  const n = newNote('q');
  n.title = 'Entry';
  const key = 'a'.repeat(64) + '.png';
  n.content.content![0].content = [
    { type: 'noteLink', attrs: { label: 'target', id: 'b' } },
    { type: 'noteImage', attrs: { key, width: 80, caption: 'Photo' } },
  ];
  const names = filenames([n, { title: 'entry', id: 'b' }], 'md');
  const { text, assets } = textFile(n, true, names);
  expect(text).toContain('entry%20%282%29.md');
  expect(text).toContain('](assets/' + key);
  expect(assets).toEqual([key]);
  expect(textFile(n, false, names).text).toContain('Photo');
});
