import type { JSONContent } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';

// Tokenize only our own inline syntax. Never feed arbitrary HTML, SVG or
// external images to a WebView. Unsupported input keeps the literal fallback.
export function parseRich(source: string, manager: MarkdownManager): JSONContent {
  const marker = '\ue000';
  if (source.includes(marker)) throw Error('Reserved token');
  const tokens: string[] = [];
  const syntax =
    /!\[(?:\\.|[^\]\\\n])*\]\((?:\.\.\/)*\.rs_notes\/assets\/[a-f0-9]{64}\.(?:jpg|png|gif|webp) "\d{1,3}%"\)|\[(?:\\.|[^\]\\\n])*\]\(#note-[^\s)]+\)|<span data-(?:ink|highlight)="[0-7]" style="(?:background-)?color:#[a-f0-9]{6}">|<\/span>|<\/?u>/g;
  const safe = source.replace(syntax, (match) => marker + (tokens.push(match) - 1) + marker);
  if (/^---\r?\n|!\[|<\/?[a-z][^>]*>/i.test(safe)) throw Error('Literal Markdown');
  const content: JSONContent = JSON.parse(JSON.stringify(manager.parse(safe)));
  const label = (text: string) =>
    text.replace(/\\(.)/g, '$1').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  const walk = (node: JSONContent) => {
    if (!node.content) return;
    const stack: NonNullable<JSONContent['marks']> = [];
    const out: JSONContent[] = [];
    for (const child of node.content) {
      if (child.type !== 'text') {
        walk(child);
        out.push(child);
        continue;
      }
      const parts = child.text!.split(marker);
      for (const [i, text] of parts.entries()) {
        if (!(i % 2)) {
          if (text) {
            const marks = [...(child.marks ?? []), ...stack];
            out.push(marks.length ? { ...child, text, marks } : { ...child, text });
          }
          continue;
        }
        const token = tokens[Number(text)];
        if (node.type === 'codeBlock' || child.marks?.some((m) => m.type === 'code')) {
          out.push({ ...child, text: token });
          continue;
        }
        if (token.startsWith('</')) {
          const open = stack.pop();
          if (!open || (open.type === 'underline') !== (token === '</u>')) throw Error('Unbalanced markup');
        } else if (token === '<u>') stack.push({ type: 'underline' });
        else if (token.startsWith('<')) {
          const [, type, color] = /data-(ink|highlight)="(\d)"/.exec(token)!;
          stack.push({ type, attrs: { color: Number(color) } });
        } else if (token.startsWith('!')) {
          const [, caption, key, width] = /^!\[(.*)\]\(.*\/assets\/([^ ]+) "(\d+)%"[)]$/.exec(token)!;
          out.push({ type: 'noteImage', attrs: { key, caption: label(caption), width: Number(width) } });
        } else {
          const [, name, id] = /^\[(.*)\]\(#note-(.*)\)$/.exec(token)!;
          out.push({ type: 'noteLink', attrs: { id: decodeURIComponent(id), label: label(name) } });
        }
      }
    }
    if (stack.length) throw Error('Unclosed markup');
    node.content = out;
  };
  walk(content);
  if (JSON.stringify(content).includes(marker)) throw Error('Unsupported token location');
  return content;
}
