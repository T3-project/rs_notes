import { Mark, Node, type JSONContent } from '@tiptap/core';
import { tone } from './palette';
import { imagePattern, loadImage } from './images';
import { t } from './i18n';

export let imageDimensions:Record<string,[number,number]>={};
export function setImageDimensions(value:typeof imageDimensions){imageDimensions=value}
export const ink = (name: 'ink' | 'highlight') =>
  Mark.create({
    name,
    addAttributes: () => ({ color: { default: 0 } }),
    parseHTML: () => [
      {
        tag: 'span[data-' + name + ']',
        getAttrs: (el: HTMLElement) => {
          const color = Number(el.getAttribute('data-' + name));
          return Number.isInteger(color) && color >= 0 && color < 8 ? { color } : false;
        },
      },
    ],
    renderHTML({ mark }) {
      const c = tone(mark.attrs.color);
      return [
        'span',
        {
          ['data-' + name]: mark.attrs.color,
          style: name === 'ink' ? 'color:' + c : 'background-color:color-mix(in srgb, ' + c + ' 22%, transparent)',
        },
        0,
      ];
    },
  });

export const noteLink = Node.create({
  name: 'noteLink',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ id: { default: '' }, label: { default: '' } }),
  parseHTML: () => [
    {
      tag: 'a[data-note-id]',
      getAttrs: (el: HTMLElement) => {
        const id = el.dataset.noteId;
        return id && id.length <= 128 ? { id, label: el.textContent?.slice(0, 1000) ?? '' } : false;
      },
    },
  ],
  renderHTML: ({ node }) => [
    'a',
    { 'data-note-id': node.attrs.id, href: '#note-' + encodeURIComponent(node.attrs.id) },
    node.attrs.label,
  ],
  renderText: ({ node }) => node.attrs.label,
});

const outgoing = new WeakMap<JSONContent,string[]>();
export function linkTargets(doc: JSONContent): string[] {
  const cached = outgoing.get(doc);
  if (cached) return cached;
  const result: string[] = [];
  const visit = (node: JSONContent) => {
    if (node.type === 'noteLink' && node.attrs) result.push(node.attrs.id);
    node.content?.forEach(visit);
  };
  visit(doc);
  outgoing.set(doc, result);
  return result;
}

export function linksTo(node: JSONContent, id: string): boolean {
  return linkTargets(node).includes(id);
}

export const noteImage = Node.create({
  name: 'noteImage',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes: () => ({ key: { default: '' }, caption: { default: '' }, width: { default: 100 } }),
  parseHTML: () => [
    {
      tag: 'span[data-asset]',
      getAttrs: (el: HTMLElement) => {
        const key = el.dataset.asset;
        const width = Number(el.dataset.width);
        if (!key || !imagePattern.test(key) || !Number.isInteger(width) || width < 10 || width > 100) return false;
        return { key, width, caption: el.textContent?.slice(0, 1000) ?? '' };
      },
    },
  ],
  renderText: ({ node }) => node.attrs.caption,
  renderHTML: ({ node }) => [
    'span',
    { 'data-asset': node.attrs.key, 'data-width': node.attrs.width },
    node.attrs.caption,
  ],
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('span');
      dom.className = 'note-image';
      dom.dataset.asset = node.attrs.key;
      dom.style.width = node.attrs.width + '%';
      const img = document.createElement('img');
      img.alt = node.attrs.caption || t('Image', 'Hình ảnh');
      dom.append(img);
      if (node.attrs.caption) {
        const caption = document.createElement('span');
        caption.textContent = node.attrs.caption;
        dom.append(caption);
      }
      const size=imageDimensions[node.attrs.key];
      if(size)img.style.aspectRatio=size.join(' / ');
      let url='',version=0;
      const clear=()=>{version++;if(url){img.removeAttribute('src');URL.revokeObjectURL(url);url=''}};
      const observer=new IntersectionObserver(([entry])=>{
        if(!entry.isIntersecting){clear();return}
        const v=++version;
        loadImage(node.attrs.key).then(blob=>{
          if(v===version)img.src=url=URL.createObjectURL(blob);
        }).catch(()=>{img.alt=t('Missing image','Thiếu ảnh')});
      },{rootMargin:'600px'});
      observer.observe(img);
      return {dom,destroy(){observer.disconnect();clear()} };
    };
  },
});
