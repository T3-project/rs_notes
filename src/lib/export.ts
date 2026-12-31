import { isMath } from './math-nodes';
import { palette } from './palette';
import { diagramText } from './diagram';
import { t } from './i18n';
import type { JSONContent } from '@tiptap/core';

/** Plain text is derived from the document, never from untrusted HTML. */
export function docToPlainText(content: JSONContent): string {
  const walk = (node: JSONContent): string => {
    if (isMath(node.type)) return node.attrs?.latex ?? '';
    if(node.type==='diagram')return diagramText(node.attrs?.scene);
    if (node.type === 'noteLink'||node.type==='fileLink') return node.attrs?.label ?? '';
    if (node.type === 'noteImage') return node.attrs?.caption ?? '';
    if (node.type === 'text') return node.text ?? '';
    if (node.type === 'hardBreak') return '\n';
    if (node.type === 'horizontalRule') return '\n';
    const parts = (node.content ?? []).map(walk);
    if (
      [
        'doc',
        'blockquote',
        'bulletList',
        'orderedList',
        'taskList',
        'listItem',
        'taskItem',
        'table',
        'tableRow',
        'tableCell',
        'tableHeader',
      ].includes(node.type ?? '')
    ) {
      return parts.join(node.type === 'tableRow' ? '\t' : '\n');
    }
    return parts.join('');
  };
  return walk(content)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Portable Markdown for the editor's supported nodes. Underlining uses a safe
 * inline HTML tag because CommonMark has no underline syntax. Merged tables,
 * column widths and other presentation details are intentionally not preserved.
 */
export function markdownBody(content: JSONContent): string {
  return renderBlock(content).trim() + '\n';
}

export function docToMarkdown(title: string, content: JSONContent): string {
  const body = renderBlock(content).trim();
  return `# ${escapeText(title.trim() || t('New note', 'Ghi chú mới'))}\n\n${body}\n`;
}

export function safeFilename(title: string, extension = 'md'): string {
  let basename =
    title
      .normalize('NFC')
      .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '-')
      .replace(/^\.+|[.\s]+$/g, '')
      .trim() || 'ghi-chu';
  const encoded = new TextEncoder();
  let size = 0;
  basename =
    Array.from(basename)
      .slice(0, 100)
      .filter((c) => (size += encoded.encode(c).length) <= 210)
      .join('')
      .replace(/[.\s]+$/g, '') || 'ghi-chu';
  return `${basename}.${extension.replace(/[^a-z0-9]/gi, '') || 'md'}`;
}

function escapeText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_[\]{}#!|~$])/g, '\\$1')
    .replace(/^(\s*\d+)[.)](?=\s)/gm, '$1\\.')
    .replace(/^(\s*)[-+](?=\s)/gm, '$1\\-');
}

function inline(node: JSONContent): string {
  if (node.type === 'mathInline') return '$' + node.attrs!.latex + '$';
  if (node.type === 'hardBreak') return '  \n';
  if(node.type==='fileLink')return escapeText(node.attrs!.label);
  if (node.type === 'noteLink')
    return (
      '[' +
      escapeText(node.attrs!.label) +
      '](#note-' +
      encodeURIComponent(node.attrs!.id).replace(/\(/g, '%28').replace(/\)/g, '%29') +
      ')'
    );
  if (node.type === 'noteImage')
    return (
      '![' + escapeText(node.attrs!.caption) + '](assets/' + node.attrs!.key + ' "' + node.attrs!.width + '%")'
    );
  if (node.type !== 'text') return (node.content ?? []).map(inline).join('');
  const raw = node.text ?? '';
  const marks = node.marks ?? [];
  const isCode = marks.some((mark) => mark.type === 'code');
  let value: string;
  if (isCode) {
    const ticks = Math.max(0, ...(raw.match(/`+/g) ?? []).map((m) => m.length));
    const fence = '`'.repeat(ticks + 1);
    const padding = raw.startsWith('`') || raw.endsWith('`') || (/^ .* $/.test(raw) && raw.trim()) ? ' ' : '';
    value = `${fence}${padding}${raw}${padding}${fence}`;
  } else {
    value = escapeText(raw);
  }
  for (const mark of marks) {
    switch (mark.type) {
      case 'ink':
      case 'highlight': {
        const color = Number(mark.attrs?.color);
        const style = mark.type === 'ink' ? 'color:' + palette[color][0] : 'background-color:' + palette[color][1];
        value = '<span data-' + mark.type + '="' + color + '" style="' + style + '">' + value + '</span>';
        break;
      }
      case 'bold':
        value = wrapInline(value, '**');
        break;
      case 'italic':
        value = wrapInline(value, '*');
        break;
      case 'strike':
        value = wrapInline(value, '~~');
        break;
      case 'underline':
        value = `<u>${value}</u>`;
        break;
      case 'link': {
        const href = typeof mark.attrs?.href === 'string' ? mark.attrs.href : '';
        // Export only web/mail links; never turn imported content into executable URLs.
        if (/^(https?:\/\/|mailto:)/i.test(href)) {
          const safeHref = href.replace(/[\s<>()\\]/g, (character: string) => encodeURIComponent(character));
          value = `[${value}](${safeHref})`;
        }
        break;
      }
    }
  }
  return value;
}

function wrapInline(text: string, mark: string): string {
  const [, start = '', body = '', end = ''] = /^(\s*)(.*?)(\s*)$/s.exec(text) ?? [];
  return body ? `${start}${mark}${body}${mark}${end}` : text;
}

function renderBlock(node: JSONContent): string {
  if (node.type === 'mathBlock') return '$$\n' + node.attrs!.latex + '\n$$';
  if(node.type==='diagram')return escapeText(diagramText(node.attrs?.scene));
  const children = node.content ?? [];
  switch (node.type) {
    case 'doc':
      return children.map(renderBlock).join('\n\n');
    case 'paragraph':
      return children.map(inline).join('');
    case 'heading':
      return `${'#'.repeat(Math.min(6, Math.max(1, Number(node.attrs?.level) || 1)))} ${children.map(inline).join('')}`;
    case 'blockquote':
      return children
        .map(renderBlock)
        .join('\n\n')
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n');
    case 'horizontalRule':
      return '---';
    case 'codeBlock': {
      const code = children.map((child) => child.text ?? '').join('');
      const longest = Math.max(2, ...(code.match(/`+/g) ?? []).map((m) => m.length));
      const fence = '`'.repeat(longest + 1);
      const language = String(node.attrs?.language ?? '').replace(/[^a-z0-9_+#.-]/gi, '');
      return `${fence}${language}\n${code}\n${fence}`;
    }
    case 'bulletList':
      return renderList(children, () => '- ');
    case 'orderedList':
      return renderList(children, (index) => `${(Number(node.attrs?.start) || 1) + index}. `);
    case 'taskList':
      return renderList(children, (_index, item) => (item.attrs?.checked ? '- [x] ' : '- [ ] '));
    case 'listItem':
    case 'taskItem':
      return children.map(renderBlock).join('\n\n');
    case 'table':
      return renderTable(children);
    case 'text':
      return inline(node);
    default:
      return children.map(renderBlock).join('\n\n');
  }
}

function renderList(items: JSONContent[], marker: (index: number, item: JSONContent) => string): string {
  return items
    .map((item, index) => {
      const prefix = marker(index, item);
      const lines = renderBlock(item).split('\n');
      return (
        prefix +
        lines.map((line, lineIndex) => (lineIndex === 0 ? line : `${' '.repeat(prefix.length)}${line}`)).join('\n')
      );
    })
    .join('\n');
}

function renderTable(rows: JSONContent[]): string {
  if (!rows.length) return '';
  const width = Math.max(...rows.map((row) => row.content?.length ?? 0));
  if (!width) return '';
  const line = (row?: JSONContent) => {
    const cells = (row?.content ?? []).map((cell) =>
      (cell.content ?? [])
        .map(renderBlock)
        .join('<br>')
        .replace(/\n/g, '<br>')
        // GFM still treats a pipe as a delimiter inside an inline code span.
        .replace(/\\*\|/g, (match) => (match.length % 2 === 1 ? `\\${match}` : match))
    );
    while (cells.length < width) cells.push('');
    return `| ${cells.join(' | ')} |`;
  };
  const separator = `| ${Array.from({ length: width }, () => '---').join(' | ')} |`;
  const hasHeader = rows[0].content?.every((cell) => cell.type === 'tableHeader');
  return hasHeader
    ? [line(rows[0]), separator, ...rows.slice(1).map((row) => line(row))].join('\n')
    : [line(), separator, ...rows.map((row) => line(row))].join('\n');
}
