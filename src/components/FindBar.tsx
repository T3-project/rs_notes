import { Extension } from '@tiptap/core';
import type { Editor } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { foldText, normalizeSearch } from '../lib/model';
import { t } from '../lib/i18n';
import { request } from '../lib/storage';
import { diagramText } from '../lib/diagram';

type Hit = { from: number; to: number; atom?: boolean };
export function findHits(doc: Node, query: string) {
  const term = normalizeSearch(query);
  const hits: Hit[] = [];
  if (!term) return hits;
  // Marks split adjacent text nodes without occupying a document position.
  // Only allocate an offset table for a run whose folded UTF-16 length changes.
  let raw = '',
    base = 0;
  const finish = () => {
    if (!raw) return;
    const text = foldText(raw);
    const positions: number[] = [];
    if (text.length !== raw.length && text.includes(term)) {
      let offset = 0;
      for (let i = 0; i < raw.length; i++) {
        const ch = foldText(raw[i]);
        for (let j = 0; j < ch.length; j++) positions[offset++] = base + i;
        positions[offset] = base + i + 1;
      }
    }
    for (let i = text.indexOf(term); i >= 0; i = text.indexOf(term, i + term.length)) {
      hits.push({ from: positions[i] ?? base + i, to: positions[i + term.length] ?? base + i + term.length });
    }
    raw = '';
  };
  doc.descendants((node, pos) => {
    if (node.isText) {
      if (!raw) base = pos;
      raw += node.text!;
    } else {
      finish();
      if (node.isLeaf) {
        const a = node.attrs;
        const label = node.type.name === 'diagram' ? diagramText(a.scene) : a.label || a.caption || a.latex;
        if (label && normalizeSearch(label).includes(term))
          hits.push({ from: pos, to: pos + node.nodeSize, atom: true });
      }
    }
  });
  finish();
  return hits;
}
const key = new PluginKey<DecorationSet>('note-find');
export const FindMarks = Extension.create({
  name: 'noteFind',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, old) => tr.getMeta(key) ?? (tr.docChanged ? old.map(tr.mapping, tr.doc) : old),
        },
        props: { decorations: (state) => key.getState(state) },
      }),
    ];
  },
});
export interface FindRequest {
  id: string;
  term: string;
  passive?: boolean;
}
export function FindBar({ editor, initial, close }: { editor: Editor; initial: FindRequest; close: () => void }) {
  const [query, setQuery] = useState(initial.term);
  const [index, select] = useState(0);
  const [hits, setHits] = useState<Hit[]>([]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!initial.passive) {
      input.current?.focus();
      input.current?.select();
    }
    setQuery(initial.term);
    select(0);
  }, [initial]);
  useEffect(() => {
    const refresh = () => {
      if (editor.view.composing) return;
      setHits(findHits(editor.state.doc, query));
    };
    const dom = editor.view.dom;
    refresh();
    editor.on('update', refresh);
    let frame = 0;
    const composed = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(refresh);
    };
    dom.addEventListener('compositionend', composed);
    return () => {
      editor.off('update', refresh);
      dom.removeEventListener('compositionend', composed);
      cancelAnimationFrame(frame);
    };
  }, [editor, query]);
  const active = hits.length ? (index + hits.length) % hits.length : 0;
  useEffect(() => {
    if (editor.isDestroyed || editor.view.composing) return;
    const { state, view } = editor;
    const marks = hits.map(({ from, to, atom }, i) =>
      (atom ? Decoration.node : Decoration.inline)(from, to, {
        class: i === active ? 'find-hit find-current' : 'find-hit',
      })
    );
    view.dispatch(state.tr.setMeta(key, DecorationSet.create(state.doc, marks)).setMeta('addToHistory', false));
    const frame = requestAnimationFrame(() =>
      view.dom.querySelector('.find-current')?.scrollIntoView({ block: 'center', inline: 'nearest' })
    );
    return () => cancelAnimationFrame(frame);
  }, [editor, hits, active]);
  useEffect(
    () => () => {
      if (!editor.isDestroyed)
        editor.view.dispatch(editor.state.tr.setMeta(key, DecorationSet.empty).setMeta('addToHistory', false));
    },
    [editor]
  );
  const exit = () => {
    close();
    editor.view.focus();
  };
  return (
    <div
      className="find-bar"
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing || e.keyCode === 229) return;
        if (e.key === 'Escape') {
          e.stopPropagation();
          exit();
        }
        if (e.key === 'Enter' && e.target === input.current) {
          e.preventDefault();
          select(active + (e.shiftKey ? -1 : 1));
        }
      }}
    >
      <input
        ref={input}
        value={query}
        placeholder={t('Find in note', 'Tìm trong ghi chú')}
        aria-label={t('Find in note', 'Tìm trong ghi chú')}
        onChange={(e) => {
          setQuery(e.target.value);
          select(0);
        }}
      />
      <small aria-live="polite">
        {hits.length ? active + 1 : 0}/{hits.length}
      </small>
      <button
        disabled={!hits.length}
        aria-label={t('Previous match', 'Kết quả trước')}
        onClick={() => select(active - 1)}
      >
        <ChevronUp size={16} />
      </button>
      <button
        disabled={!hits.length}
        aria-label={t('Next match', 'Kết quả sau')}
        onClick={() => select(active + 1)}
      >
        <ChevronDown size={16} />
      </button>
      <button aria-label={t('Close find', 'Đóng tìm trong bài')} onClick={exit}>
        <X size={15} />
      </button>
    </div>
  );
}

export function Excerpt({ id, term, revision }: { id: string; term: string; revision: number }) {
  const [text, set] = useState('');
  useEffect(() => {
    let live = true;
    set('');
    const timer = setTimeout(
      () =>
        void request<string>({ op: 'excerpt', id, term })
          .then((s) => {
            if (live) set(s.normalize());
          })
          .catch(() => {}),
      50
    );
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [id, term, revision]);
  const start = foldText(text).indexOf(normalizeSearch(term));
  const end = start + term.normalize().length;
  return (
    <span className="result-text">
      {start < 0 ? (
        text
      ) : (
        <>
          {text.slice(0, start)}
          <mark>{text.slice(start, end)}</mark>
          {text.slice(end)}
        </>
      )}
    </span>
  );
}
