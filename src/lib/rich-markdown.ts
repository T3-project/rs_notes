import { validLatex } from './math-nodes';
import type { JSONContent } from '@tiptap/core';
import type { MarkdownManager } from '@tiptap/markdown';

// Tokenize only our own inline syntax. Never feed arbitrary HTML, SVG or
// external images to a WebView. Unsupported input keeps the literal fallback.
export function parseRich(
  source: string,
  manager: MarkdownManager,
  images: Record<string, string> = {}
): JSONContent {
  const marker = '\ue000';
  if (source.includes(marker)) throw Error('Reserved token');
  const tokens: string[] = [];
  const syntax =
    /(?<!\\)\$\$(?:\\[\s\S]|[^$\\])+\$\$|(?<!\\)\$(?![\s$])(?:\\[^\n]|[^$\\\n])+(?<!\s)\$(?!\d)|!\[(?:\\.|[^\]\\\n])*\]\([^\n)]*\)|\[(?:\\.|[^\]\\\n])*\]\(#note-[^\s)]+\)|<[^>\n]*>|!\[/g;
  source = source.replace(/\]\(<(https?:\/\/[^>\n]+|mailto:[^>\n]+)>\)/gi, ']($1)');
  const safe = source.replace(syntax, (match) => marker + (tokens.push(match) - 1) + marker);
  const content: JSONContent = JSON.parse(JSON.stringify(manager.parse(safe)));
  const label = (text: string) =>
    text.replace(/\\(.)/g, '$1').replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&amp;', '&');
  const walk = (node: JSONContent) => {
    if (node.marks)
      node.marks = node.marks.filter(
        (m) => m.type !== 'link' || /^(https?:\/\/|mailto:|tel:|#)/i.test(m.attrs?.href ?? '')
      );
    if (!node.content) return;
    const stack: NonNullable<JSONContent['marks']> = [];
    const out: JSONContent[] = [];
    for (const child of node.content) {
      if (child.type === 'text') walk(child);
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
        if (token.startsWith('$')) {
          const display = token.startsWith('$$');
          const latex = (display ? token.slice(2, -2) : token.slice(1, -1)).trim();
          if (validLatex(latex) && !display) {
            out.push({ type: 'mathInline', attrs: { latex } });
          } else if (
            validLatex(latex) &&
            node.type === 'paragraph' &&
            node.content.length === 1 &&
            child.text === marker + text + marker
          ) {
            node.type = 'mathBlock';
            node.attrs = { latex };
            delete node.content;
            return;
          } else out.push({ ...child, text: token });
          continue;
        }
        if (/^<br\s*\/?>$/i.test(token)) {
          out.push({ type: 'hardBreak' });
          continue;
        }
        if (/^<https?:\/\/[^ >]+>$/i.test(token)) {
          const href = token.slice(1, -1);
          out.push({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] });
          continue;
        }
        if (
          (token.startsWith('<') &&
            !/^<\/?(?:u|span)>$|^<span data-(ink|highlight)="[0-7]" style="(?:background-)?color:#[a-f0-9]{6}">$/.test(
              token
            )) ||
          token === '<span>'
        ) {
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
          const parts = /^!\[(.*)\]\(assets\/([^ /]+)(?: "(\d+)%")?\)$/.exec(token);
          const key = parts && images[parts[2]];
          if (!key || !parts) {
            out.push({ ...child, text: token });
            continue;
          }
          out.push({
            type: 'noteImage',
            attrs: {
              key,
              caption: label(parts[1]),
              width: Math.min(100, Math.max(10, Number(parts[3] || 100))),
            },
          });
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
