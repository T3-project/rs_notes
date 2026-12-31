import type { JSONContent } from '@tiptap/core';
import type { LibraryInfo, NoteDocument } from '../types';
import type { PrintOptions } from '../components/ExportPanel';
import { isMath } from './math-nodes';
import { diagramSVG } from './diagram-svg';
import { sceneHeight } from './diagram';
import { palette } from './palette';
import { loadImage } from './images';
import { t } from './i18n';
import './print.css';

function el(name: string, text?: string) {
  const e = document.createElement(name);
  if (text != null) e.textContent = text;
  return e;
}
export async function renderNote(
  note: NoteDocument,
  info: LibraryInfo,
  options: PrintOptions,
  dark: boolean,
  offset = 0
) {
  const urls = new Map<string, string>();
  const root = el('div');
  root.className = 'print-source';
  const night = options.paper === 'dark' || (options.paper === 'auto' && dark);
  const [w, h] = options.letter ? [215.9, 279.4] : [210, 297];
  const width = options.landscape ? h : w,
    height = options.landscape ? w : h;
  const style = el('style', '@page {size:' + width + 'mm ' + height + 'mm;margin:0}');
  root.append(style);
  root.style.setProperty('--sheet-width', width + 'mm');
  root.style.setProperty('--sheet-height', height + 'mm');
  root.dataset.mode = night ? 'dark' : options.paper === 'white' ? 'white' : 'light';
  const cleanup = () => {
    root.remove();
    for (const src of urls.values()) URL.revokeObjectURL(src);
  };
  const block = async (n: JSONContent): Promise<HTMLElement> => {
    const a = n.attrs ?? {};
    if (isMath(n.type)) {
      const display = n.type === 'mathBlock';
      const formula = el(display ? 'div' : 'span');
      const { renderFormula } = await import('./math-render');
      renderFormula(formula, a.latex, display);
      return formula;
    }
    if(n.type==='fileLink')return el('span',a.label);
    if(n.type==='diagram'){
      const section=el('div');
      const total=sceneHeight(a.scene.items);
      for(let i=0;i<total;i+=390){
        const part=el('div');
        part.className='print-diagram';
        part.innerHTML=diagramSVG(a.scene,i,Math.min(390,total-i));
        part.querySelector('svg')!.style.cssText='width:100%;height:auto;display:block';
        section.append(part);
      }
      return section;
    }
    if (n.type === 'noteImage') {
      const figure = el('span');
      figure.className = 'picture';
      figure.style.width = a.width + '%';
      if (!urls.has(a.key)) urls.set(a.key, URL.createObjectURL(await loadImage(a.key)));
      const img = document.createElement('img');
      img.src = urls.get(a.key)!;
      figure.append(img);
      if (a.caption) figure.append(el('small', a.caption));
      return figure;
    }
    if (n.type === 'noteLink') {
      const link = el('a', a.label);
      link.dataset.to = a.id;
      return link;
    }
    const tags: Record<string, string> = {
      paragraph: 'p',
      heading: 'h' + Math.min(3, Math.max(1, a.level || 1)),
      bulletList: 'ul',
      orderedList: 'ol',
      listItem: 'li',
      taskList: 'ul',
      taskItem: 'li',
      table: 'table',
      tableCell: 'td',
      tableHeader: 'th',
      tableRow: 'tr',
      codeBlock: 'pre',
      blockquote: 'blockquote',
      horizontalRule: 'hr',
      hardBreak: 'br',
    };
    let element = el(tags[n.type!] ?? 'span', n.text);
    if (n.type === 'taskItem') {
      element.className = 'task';
      element.dataset.check = a.checked ? '✓' : '';
    }
    if (n.type === 'orderedList') element.setAttribute('start', String(a.start ?? 1));
    if (['tableCell', 'tableHeader'].includes(n.type!)) {
      element.setAttribute('colspan', String(a.colspan ?? 1));
      element.setAttribute('rowspan', String(a.rowspan ?? 1));
    }
    for (const child of n.content ?? []) element.append(await block(child));
    for (const m of n.marks ?? []) {
      const mark = el(
        (
          { bold: 'strong', italic: 'em', strike: 's', underline: 'u', code: 'code', link: 'a' } as Record<
            string,
            string
          >
        )[m.type] ?? 'span'
      );
      if (m.type === 'link') mark.dataset.to = m.attrs?.href;
      const color = palette[m.attrs?.color as number];
      if (m.type === 'ink' && color) mark.style.color = color[Number(night)];
      if (m.type === 'highlight' && color) mark.style.backgroundColor = color[Number(night)] + '55';
      mark.append(element);
      element = mark;
    }
    return element;
  };
  try {
    const draft = el('div');
    draft.className = 'sheet-body';
    const title = el('h1', note.title.trim() || t('New note', 'Ghi chú mới'));
    title.className = 'sheet-title';
    draft.append(title);
    const meta = [
      options.created && t('Created ', 'Ngày tạo ') + new Date(note.createdAt).toLocaleString(),
      options.updated && t('Modified ', 'Ngày sửa ') + new Date(note.updatedAt).toLocaleString(),
      options.folder && info.folders.find((f) => f.id === note.folderId)?.name,
      options.tags &&
        info.tags
          .filter((t) => note.tagIds.includes(t.id))
          .map((t) => '#' + t.name)
          .join(' '),
    ]
      .filter(Boolean)
      .join('  ·  ');
    if (meta) draft.append(el('small', meta));
    for (const n of note.content.content ?? []) {
      const printed=await block(n);
      if(n.type==='diagram')draft.append(...Array.from(printed.children));
      else draft.append(printed);
    }
    root.append(draft);
    document.body.append(root);
    await Promise.all([...draft.querySelectorAll('img')].map((img) => img.decode()));
    await document.fonts.ready;
    const sheets: HTMLElement[] = [];
    const page = () => {
      const paper = el('section');
      paper.className = 'sheet';
      const body = el('div');
      body.className = 'sheet-body';
      paper.append(body);
      sheets.push(paper);
      if (options.numbers) paper.append(el('footer', String(offset + sheets.length)));
      root.append(paper);
      return body;
    };
    let body = page();
    const overflow = () => body.scrollHeight > body.clientHeight + 1;
    // Split overlong text at DOM boundaries. Range preserves all nested marks.
    function split(node: HTMLElement) {
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      const edge = body.getBoundingClientRect().bottom;
      const range = document.createRange();
      let last: Range | undefined;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        range.selectNodeContents(n);
        if (range.getBoundingClientRect().bottom <= edge) {
          last = range.cloneRange();
          continue;
        }
        let lo = 0,
          hi = n.textContent?.length ?? 0;
        while (lo < hi) {
          const mid = Math.ceil((lo + hi) / 2);
          range.setEnd(n, mid);
          if (range.getBoundingClientRect().bottom <= edge) lo = mid;
          else hi = mid - 1;
        }
        if (lo && /[\uD800-\uDBFF]/.test(n.textContent![lo - 1])) lo--;
        if (lo) {
          range.setEnd(n, lo);
          last = range.cloneRange();
        }
        break;
      }
      if (!last) throw Error(t('A block is too tall for this page', 'Một khối quá cao so với khổ giấy'));
      const tail = node.cloneNode(false) as HTMLElement;
      range.selectNodeContents(node);
      range.setStart(last.endContainer, last.endOffset);
      const length = node.textContent?.length;
      tail.append(range.extractContents());
      if (tail.textContent?.length === length)
        throw Error(t('Unable to paginate this block', 'Không thể chia trang cho khối này'));
      if (!tail.textContent && !tail.querySelector('img')) return;
      body = page();
      place(tail);
    }
    function place(node: HTMLElement) {
      body.append(node);
      const heading = /^H\d$/.test(node.tagName);
      const splittable = ['TABLE', 'OL', 'UL'].includes(node.tagName);
      if (
        ((overflow() &&
          (!splittable || node.getBoundingClientRect().top > body.getBoundingClientRect().bottom - 120)) ||
          (heading && node.getBoundingClientRect().bottom > body.getBoundingClientRect().bottom - 42)) &&
        body.children.length > 1
      ) {
        node.remove();
        body = page();
        body.append(node);
      }
      if (!overflow()) return;
      if (!['TABLE', 'OL', 'UL'].includes(node.tagName)) {
        split(node);
        return;
      }
      const rows = Array.from(node.children) as HTMLElement[];
      const header = node.tagName === 'TABLE' && rows[0]?.querySelector('th') ? rows[0] : null;
      let group = node;
      group.replaceChildren();
      for (const [i, row] of rows.entries()) {
        group.append(row);
        if (!overflow()) continue;
        row.remove();
        if (!group.children.length || (group.children.length === 1 && header))
          throw Error(t('Table row exceeds page height', 'Hàng trong bảng cao hơn trang giấy'));
        body = page();
        group = node.cloneNode(false) as HTMLElement;
        if (header) group.append(header.cloneNode(true));
        if (node.tagName === 'OL')
          group.setAttribute('start', String(i + Number(node.getAttribute('start') || 1)));
        body.append(group);
        group.append(row);
        if (overflow()) throw Error(t('List item or row too tall', 'Mục hoặc hàng cao hơn trang giấy'));
      }
    }
    for (const node of Array.from(draft.children)) {
      // Inline images in Tiptap are laid out as figures in print. Make each
      // figure a page-break boundary, including adjacent captionless images.
      if (node.tagName !== 'P' || !node.querySelector(':scope > .picture')) {
        place(node as HTMLElement);
        continue;
      }
      let line = el('p');
      for (const child of Array.from(node.childNodes)) {
        if (child instanceof HTMLElement && child.classList.contains('picture')) {
          if (line.childNodes.length) place(line);
          place(child);
          line = el('p');
        } else line.append(child);
      }
      if (line.childNodes.length) place(line);
    }
    draft.remove();
    const links = sheets.flatMap((s, page) => {
      const box = s.getBoundingClientRect();
      return [...s.querySelectorAll<HTMLElement>('[data-to]')].flatMap((a) =>
        [...a.getClientRects()].map((rect) => ({
          page,
          to: a.dataset.to,
          x: (rect.left - box.left) / box.width,
          right: (rect.right - box.left) / box.width,
          y: (box.bottom - rect.bottom) / box.height,
          top: (box.bottom - rect.top) / box.height,
        }))
      );
    });
    return { root, cleanup, links, pages: sheets.length };
  } catch (e) {
    cleanup();
    throw e;
  }
}
