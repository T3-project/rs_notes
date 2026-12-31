import { describe, expect, it } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import { validateRichDocument } from './schema';

const paragraph = (text = ''): JSONContent => ({
  type: 'paragraph',
  ...(text ? { content: [{ type: 'text', text }] } : {}),
});
const doc = (...content: JSONContent[]): JSONContent => ({ type: 'doc', content });

describe('validateRichDocument', () => {
  it('accepts an empty editor document and common rich editor output without DOM', () => {
    expect(() => validateRichDocument(doc(paragraph()))).not.toThrow();
    expect(() => validateRichDocument(doc(
      { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Ghi chú' }] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Nội dung', marks: [{ type: 'bold' }, { type: 'underline' }] }] },
      { type: 'blockquote', content: [paragraph('Trích dẫn')] },
      { type: 'codeBlock', attrs: { language: null }, content: [{ type: 'text', text: 'const x = 1;' }] },
      { type: 'horizontalRule' },
      { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph('Một mục')] }] },
      { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [paragraph('Đã xong')] }] },
    ))).not.toThrow();
  });

  it('accepts nested tasks and proper table rows/cells', () => {
    expect(() => validateRichDocument(doc(
      { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: false }, content: [
        paragraph('Việc lớn'),
        { type: 'taskList', content: [{ type: 'taskItem', attrs: { checked: true }, content: [paragraph('Việc nhỏ')] }] },
      ] }] },
      { type: 'table', content: [
        { type: 'tableRow', content: [{ type: 'tableHeader', content: [paragraph('Tên')] }] },
        { type: 'tableRow', content: [{ type: 'tableCell', content: [paragraph('Mộc')] }] },
      ] },
    ))).not.toThrow();
  });

  it('checks formula placement and rejects empty or oversized LaTeX in backups', () => {
    const inline = { type: 'mathInline', attrs: { latex: 'x' } };
    const block = { type: 'mathBlock', attrs: { latex: 'y' } };
    expect(() => validateRichDocument(doc({ type: 'paragraph', content: [inline] }, block))).not.toThrow();
    expect(() => validateRichDocument(doc(inline))).toThrow();
    expect(() => validateRichDocument(doc({ type: 'paragraph', content: [block] }))).toThrow();
    for (const latex of ['', ' ', 'x'.repeat(4097), null])
      expect(() => validateRichDocument(doc({ type: 'mathBlock', attrs: { latex } }))).toThrow();
  });

  it('rejects bare text as the root and directly under the document', () => {
    expect(() => validateRichDocument({ type: 'text', text: 'Sai cấu trúc' })).toThrow('Invalid note structure');
    expect(() => validateRichDocument(doc({ type: 'text', text: 'Sai cấu trúc' }))).toThrow('Invalid note structure');
  });

  it.each([
    doc({ type: 'bulletList', content: [paragraph('Missing listItem')] }),
    doc({ type: 'taskList', content: [{ type: 'listItem', content: [paragraph('Wrong item')] }] }),
    doc({ type: 'table', content: [paragraph('Missing row')] }),
    doc({ type: 'table', content: [{ type: 'tableRow', content: [paragraph('Missing cell')] }] }),
    doc({ type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [{ type: 'text', text: 'Missing paragraph' }] }] }] }),
  ])('rejects invalid list or table nesting: %j', (document) => {
    expect(() => validateRichDocument(document)).toThrow('Invalid note structure');
  });
});
