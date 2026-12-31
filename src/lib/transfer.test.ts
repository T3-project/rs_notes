import { test, expect } from 'vitest';
import { MarkdownManager } from '@tiptap/markdown';
import { richContentExtensions } from './schema';
import { fromMarkdown, filenames, textFile } from './transfer';
import { normalizeSearch, newNote } from './model';
import { docToPlainText, markdownBody } from './export';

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
test('inline and display math round trip through Markdown, including literal currency and code', () => {
  const parser = new MarkdownManager({ extensions: richContentExtensions() });
  const read = (text: string) => fromMarkdown({ name: 'Math.md', text, images: {} }, 'q', parser).content;
  const content = read('A $x^2$ and $10 or $20.\n\n$$\n\\frac{a}{b}\n$$\n\n`$y$`\n\n~~~\n$z$\n~~~');
  const blocks = content.content!;
  expect(blocks[0].content![1]).toEqual({ type: 'mathInline', attrs: { latex: 'x^2' } });
  expect(blocks[1]).toEqual({ type: 'mathBlock', attrs: { latex: '\\frac{a}{b}' } });
  expect(blocks[2].content![0].marks![0].type).toBe('code');
  expect(blocks[3].type).toBe('codeBlock');
  expect(docToPlainText(content)).toContain('A x^2 and $10 or $20.');
  expect(docToPlainText(content)).toContain('\\frac{a}{b}');
  expect(read(markdownBody(content))).toEqual(content);
  expect(read('$x$$y$').content![0].content?.map((n) => n.type)).toEqual(['mathInline', 'mathInline']);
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
