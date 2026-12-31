import { NodeViewWrapper, type NodeViewProps } from '@tiptap/react';
import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import {
  Check,
  Expand,
  Minimize,
  MousePointer2,
  MoveUpRight,
  Redo2,
  Shapes,
  Trash2,
  Undo2,
  Type,
  Layers,
} from 'lucide-react';
import { t } from '../lib/i18n';
import {
  clamp,
  connector,
  distance,
  heads,
  isClass,
  labelPoint,
  palette,
  pathPoints,
  ports,
  relations,
  removeShapes,
  resolve,
  rotate,
  sceneHeight,
  shape,
  snap,
  WIDTH,
  type Point,
  type Scene,
  type Shape,
} from '../lib/diagram';
import { diagramSVG } from '../lib/diagram-svg';
import { ActionMenu } from './ActionMenu';
import { alignmentLabels, diagramActions, layerLabels, shapeName } from './diagram-actions';
import {
  bendAt,
  cloneSelection,
  followWith,
  linkTo,
  snapEnd,
  toward,
  translate,
} from '../lib/diagram-layout';
import './diagram.css';

type Context = { x: number; y: number; point: Point; bend?: number };
type LinkStart = { point: Point; source?: Shape };
const thumbnails = new Map<string, string>();
function previewIcon(kind: string) {
  if (!thumbnails.has(kind)) {
    const s = Object.hasOwn(relations, kind)
      ? connector({ x: 22, y: 45 }, { x: 126, y: 45 }, kind)
      : shape(kind, 74, 44);
    if (s.kind === 'Text') s.label = 'Aa';
    else s.label = '';
    if (!s.a) {
      s.w = Math.min(s.w, 108);
      s.h = Math.min(s.h, 66);
      s.x = (148 - s.w) / 2;
      s.y = (88 - s.h) / 2;
    }
    const markup = diagramSVG({ version: 1, items: [s] }, 0, 88).replace('0 0 720 88', '0 0 148 88');
    thumbnails.set(kind, markup);
  }
  return thumbnails.get(kind)!;
}
let clipboard: Shape[] = [];
type Drag = { origin: Point; base: Shape[]; ids: Set<string>; id?: string; part: string; moved: boolean };
const extendLines = (items: Shape[]) =>
  items.map((o) => {
    if (o.kind !== 'Lifeline') return o;
    const length = items.reduce(
      (h, s) =>
        s.kind === 'Activation' && Math.abs(s.x + s.w / 2 - o.x - o.w / 2) < 14
          ? Math.max(h, s.y + s.h + 20 - o.y)
          : h,
      o.h
    );
    return length === o.h ? o : { ...o, h: length };
  });
function order(items: Shape[], ids: Set<string>, by: string) {
  const inside = items.filter((o) => ids.has(o.id)),
    outside = items.filter((o) => !ids.has(o.id));
  if (by === 'top') return [...outside, ...inside];
  if (by === 'bottom') return [...inside, ...outside];
  const list = by === 'up' ? [...items] : [...items].reverse();
  for (let i = list.length - 2; i >= 0; i--)
    if (ids.has(list[i].id) && !ids.has(list[i + 1].id)) [list[i], list[i + 1]] = [list[i + 1], list[i]];
  return by === 'up' ? list : list.reverse();
}
export default function Diagram({
  node,
  editor,
  updateAttributes,
  deleteNode,
  getPos,
  selected,
}: NodeViewProps) {
  const scene = node.attrs.scene as Scene;
  const [active, setActive] = useState(false),
    [large, setLarge] = useState(false);
  const [preview, setPreview] = useState<Shape[] | null>(null);
  const [ids, select] = useState(new Set<string>());
  const [tool, setTool] = useState('select');
  const [category, setCategory] = useState('General');
  const [panel, setPanel] = useState('');
  const [edit, setEdit] = useState<Shape | null>(null);
  const [context, setContext] = useState<Context | null>(null);
  const [ghost, setGhost] = useState<Shape | null>(null);
  const linkStart = useRef<LinkStart | null>(null);
  const [box, setBox] = useState<number[]>([]);
  const [guides, setGuides] = useState<number[]>([]);
  const stage = useRef<HTMLDivElement>(null),
    tools = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const lastHit = useRef<string | undefined>(undefined);
  const past = useRef<Shape[][]>([]),
    future = useRef<Shape[][]>([]);
  const items = preview ?? scene.items;
  const chosen = items.filter((o) => ids.has(o.id)),
    first = chosen[0];
  const height = active ? Math.max(300, sceneHeight(items) + 130) : sceneHeight(items);
  const previousTop = useRef<number | null>(null);
  useLayoutEffect(() => {
    const canvas = stage.current;
    if (!active || !canvas || previousTop.current === null) return;
    const scroll = canvas.closest<HTMLElement>('.editor-page-scroll');
    const scale = canvas.getBoundingClientRect().width / canvas.offsetWidth;
    if (scroll && scale) {
      // Keep the initial pointer over the same shape as the tools become visible.
      const top = previousTop.current;
      const delta = canvas.getBoundingClientRect().top - top;
      scroll.scrollTop += Math.min(delta, Math.max(0, top - scroll.getBoundingClientRect().top)) / scale;
      const rect = canvas.getBoundingClientRect();
      if (drag.current) drag.current.origin.y -= ((rect.top - top) * WIDTH) / rect.width;
    }
    previousTop.current = null;
  }, [active]);
  useLayoutEffect(() => {
    const bar = tools.current;
    const popup = bar?.querySelector<HTMLElement>('.diagram-popup');
    const scroll = bar?.closest<HTMLElement>('.diagram-block.expanded,.editor-page-scroll');
    if (!bar || !popup || !scroll) return;
    const fit = () => {
      const bounds = bar.getBoundingClientRect(),
        frame = scroll.getBoundingClientRect();
      const scale = bounds.width / bar.offsetWidth || 1;
      const below = (frame.bottom - bounds.bottom) / scale;
      const above = (bounds.top - frame.top) / scale;
      const opensAbove = below < Math.min(popup.scrollHeight, 460) && above > below;
      popup.classList.toggle('above', opensAbove);
      popup.style.maxHeight = Math.max(80, Math.min(460, (opensAbove ? above : below) - 8)) + 'px';
    };
    const observer = new ResizeObserver(fit);
    observer.observe(scroll);
    observer.observe(bar);
    fit();
    scroll.addEventListener('scroll', fit);
    return () => {
      observer.disconnect();
      scroll.removeEventListener('scroll', fit);
    };
  }, [panel, large]);
  const commit = (next: Shape[], record = true) => {
    if (!editor.isEditable || editor.isDestroyed) return;
    if (record) {
      past.current = [...past.current.slice(-79), scene.items];
      future.current = [];
    }
    updateAttributes({ scene: { version: 1, items: extendLines(next) } });
    setPreview(null);
  };
  const patch = (attrs: Partial<Shape>) => commit(items.map((o) => (ids.has(o.id) ? { ...o, ...attrs } : o)));
  const undo = (back: boolean) => {
    const src = back ? past : future,
      dst = back ? future : past,
      next = src.current.pop();
    if (next) {
      dst.current.push(scene.items);
      commit(next, false);
      select(new Set());
    }
  };
  const exit = (focus = false) => {
    setContext(null);
    setGhost(null);
    setLarge(false);
    setActive(false);
    setPanel('');
    setTool('select');
    setEdit(null);
    setPreview(null);
    drag.current = null;
    setBox([]);
    setGuides([]);
    const pos = getPos();
    if (pos == null || editor.isDestroyed) return;
    if (!scene.items.length) deleteNode();
    if (focus) {
      const after = Math.min(pos + (scene.items.length ? node.nodeSize : 0), editor.state.doc.content.size);
      if (after === editor.state.doc.content.size)
        editor.commands.insertContentAt(after, { type: 'paragraph' });
      editor
        .chain()
        .focus()
        .setTextSelection(Math.min(after + 1, editor.state.doc.content.size))
        .run();
    }
  };
  const moveSelected = (base: Shape[], selection: Set<string>, dx: number, dy: number) => {
    const parts = base.filter((o) => selection.has(o.id));
    const moved = new Map(translate(parts, dx, dy).map((o) => [o.id, o]));
    return base.map((o) => moved.get(o.id) ?? o);
  };
  const remove = () => {
    if (ids.size) {
      commit(removeShapes(items, ids));
      select(new Set());
      setPanel('');
    }
  };
  function snapshotSelection() {
    return chosen.map((o) =>
      o.a ? { ...o, a: { ...o.a, ...resolve(o.a, items) }, b: { ...o.b!, ...resolve(o.b!, items) } } : o
    );
  }
  function copy() {
    if (chosen.length) clipboard = snapshotSelection();
  }
  function paste(at?: Point, parts = clipboard) {
    const copies = cloneSelection(parts, at);
    if (copies.length) {
      commit([...items, ...copies]);
      select(new Set(copies.map((o) => o.id)));
    }
  }
  const duplicate = () => paste(undefined, snapshotSelection());
  const selectAll = () => select(new Set(items.map((o) => o.id)));
  const groupFor = (s: Shape) => items.filter((o) => o.id === s.id || (!!s.group && s.group === o.group));
  const hitShape = (e: { target: EventTarget }) => {
    const hit = (e.target as Element).closest<SVGElement>('[data-index]');
    return hit ? items[Number(hit.dataset.index)] : undefined;
  };
  const position = (e: { clientX: number; clientY: number }): Point => {
    const r = stage.current!.getBoundingClientRect(),
      factor = WIDTH / r.width;
    return {
      x: clamp((e.clientX - r.left) * factor, 0, WIDTH),
      y: Math.max(0, (e.clientY - r.top) * factor),
    };
  };
  const showMenu = (x: number, y: number, hit?: Shape, part?: string) => {
    if (!editor.isEditable || edit || drag.current) return;
    if (!active) previousTop.current = stage.current!.getBoundingClientRect().top;
    setActive(true);
    setPanel('');
    setTool('select');
    setGhost(null);
    if (!hit) select(new Set());
    else if (!ids.has(hit.id)) select(new Set(groupFor(hit).map((o) => o.id)));
    setContext({
      x,
      y,
      point: position({ clientX: x, clientY: y }),
      bend: part?.startsWith('bend') ? Number(part.slice(4)) : undefined,
    });
  };
  const menuAtSelection = () => {
    const bounds = stage.current!.getBoundingClientRect(),
      scale = bounds.width / WIDTH;
    const p = first
      ? first.a
        ? labelPoint(pathPoints(first, items), 0.5)
        : { x: first.x + first.w / 2, y: first.y + first.h / 2 }
      : { x: WIDTH / 2, y: height / 2 };
    showMenu(bounds.left + p.x * scale, bounds.top + p.y * scale, first);
  };
  const linkAt = (e: PointerEvent) => {
    const { source, point } = linkStart.current!;
    const hit = hitShape(e),
      target = hit && !hit.a && hit !== source ? hit : undefined;
    if (source) return linkTo(source, position(e), items, target);
    return connector(point, target ? toward(target, point) : snapEnd(position(e), point, items));
  };
  useEffect(() => {
    if (selected && !scene.items.length && editor.isEditable) setActive(true);
  }, [selected, editor, scene.items.length]);
  useEffect(() => {
    if (!active) return;
    const outside = (e: Event) => {
      const target = e.target as HTMLElement;
      if (target.closest('.diagram-context')) return;
      if (
        !target.closest('.diagram-stage, .diagram-tools, .diagram-label') ||
        (target.closest('.diagram-stage') && !stage.current?.contains(target))
      )
        exit();
    };
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229 || context) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (edit) setEdit(null);
        else if (panel) setPanel('');
        else if (tool !== 'select') {
          setTool('select');
          setGhost(null);
        } else exit(true);
        return;
      }
      if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
      const k = e.key.toLowerCase(),
        mod = e.metaKey || e.ctrlKey;
      if (tool === 'link' && (mod || k === 'delete' || k === 'backspace')) {
        setTool('select');
        setGhost(null);
      }
      if (!mod && !e.altKey && ids.size && ['arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        const step = e.shiftKey ? 10 : 1;
        commit(
          moveSelected(
            items,
            ids,
            k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0,
            k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0
          )
        );
      } else if (mod && k === 'g' && ids.size > 1)
        patch({ group: e.shiftKey ? undefined : crypto.randomUUID() });
      else if (k === 'delete' || k === 'backspace') remove();
      else if (mod && k === 'a') selectAll();
      else if (mod && k === 'z') undo(!e.shiftKey);
      else if (mod && k === 'y') undo(false);
      else if (mod && k === 'c') copy();
      else if (mod && k === 'x') {
        copy();
        remove();
      } else if (mod && k === 'v') paste();
      else if (mod && k === 'd') duplicate();
      else if (k === 'enter' && first) setEdit(first);
      else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', key, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', key, true);
    };
  });
  const begin = (e: PointerEvent<HTMLDivElement>) => {
    if (!editor.isEditable || e.button !== 0 || edit) return;
    e.preventDefault();
    e.stopPropagation();
    if (!active) previousTop.current = stage.current!.getBoundingClientRect().top;
    setActive(true);
    setPanel('');
    stage.current!.focus({ preventScroll: true });
    if (tool === 'link') {
      const edge = linkAt(e);
      if ((edge.a!.target && edge.a!.target === edge.b!.target) || distance(edge.a!, edge.b!) < 3) return;
      commit([...items, edge]);
      select(new Set([edge.id]));
      setGhost(null);
      setTool('select');
      return;
    }
    const origin = position(e);
    const target = e.target as Element;
    let s = hitShape(e);
    lastHit.current = s?.id;
    let part = target.closest<SVGElement>('[data-part]')?.dataset.part || (s ? 'move' : 'select');
    let base = items,
      next = new Set(ids);
    if (tool !== 'select') {
      if (tool === 'Arrow' || Object.hasOwn(relations, tool)) {
        const p = snap(origin, items);
        s = connector(p, p, tool);
        part = 'b';
      } else {
        s = shape(tool, origin.x, origin.y);
        part = 'create';
      }
      base = [...items, s];
      next = new Set([s.id]);
      setPreview(base);
    } else if (s) {
      if (e.detail === 2) {
        setEdit(s);
        return;
      }
      if (target.closest('[data-label]')) part = 'label';
      const group = groupFor(s);
      if (e.shiftKey) group.forEach((o) => (ids.has(s!.id) ? next.delete(o.id) : next.add(o.id)));
      else if (!ids.has(s.id)) next = new Set(group.map((o) => o.id));
    } else if (!e.shiftKey) next.clear();
    select(next);
    drag.current = { origin, base, part, id: s?.id, ids: next, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (tool === 'link') {
      setGhost(linkAt(e));
      return;
    }
    const d = drag.current;
    if (!d) return;
    const p = position(e),
      q = d.origin;
    if (!d.moved && distance(p, q) < 3) return;
    d.moved = true;
    let dx = p.x - q.x,
      dy = p.y - q.y;
    const left = Math.min(p.x, q.x),
      top = Math.min(p.y, q.y),
      w = Math.abs(dx),
      h = Math.abs(dy);
    if (d.part === 'select') {
      setBox([left, top, w, h]);
      const touched = d.base.filter((o) => {
        const ps = o.a
          ? pathPoints(o, d.base)
          : [
              { x: o.x, y: o.y },
              { x: o.x + o.w, y: o.y + o.h },
            ];
        return ps.every((v) => v.x >= left && v.x <= left + w && v.y >= top && v.y <= top + h);
      });
      select(
        new Set([
          ...d.ids,
          ...d.base
            .filter((o) => touched.some((s) => s === o || (s.group && s.group === o.group)))
            .map((o) => o.id),
        ])
      );
      return;
    }
    const base = d.base.find((o) => o.id === d.id);
    if (d.part === 'move' && base && !base.a && !e.altKey) {
      const guides = [-1, -1];
      for (const other of d.base)
        if (!d.ids.has(other.id) && !other.a) {
          for (const k of [0, 0.5, 1]) {
            const x = other.x + other.w * k,
              y = other.y + other.h * k;
            if (Math.abs(base.x + dx + base.w * k - x) < 4) {
              dx = x - base.x - base.w * k;
              guides[0] = x;
            }
            if (Math.abs(base.y + dy + base.h * k - y) < 4) {
              dy = y - base.y - base.h * k;
              guides[1] = y;
            }
          }
        }
      setGuides(guides);
    }
    const update =
      d.part === 'move'
        ? moveSelected(d.base, d.ids, dx, dy)
        : d.base.map((o) => {
            if (d.id !== o.id) return o;
            if (d.part === 'create')
              return { ...o, x: Math.min(left, WIDTH - 24), y: top, w: Math.max(24, w), h: Math.max(24, h) };
            if (d.part === 'size')
              return { ...o, w: clamp(o.w + dx, 16, WIDTH - o.x), h: Math.max(16, o.h + dy) };
            if (d.part === 'turn')
              return {
                ...o,
                angle: Math.round(
                  (Math.atan2(p.y - o.y - o.h / 2, p.x - o.x - o.w / 2) * 180) / Math.PI + 90
                ),
              };
            if (d.part === 'a' || d.part === 'b') {
              const fixed = resolve(d.part === 'a' ? o.b! : o.a!, d.base);
              return { ...o, [d.part]: e.altKey ? p : snapEnd(p, fixed, d.base) };
            }
            if (d.part === 'label') {
              const ps = pathPoints(o, d.base);
              let at = 0,
                best = Infinity;
              for (let j = 0; j <= 100; j++) {
                const diff = distance(p, labelPoint(ps, j / 100));
                if (diff < best) {
                  best = diff;
                  at = j / 100;
                }
              }
              return { ...o, labelAt: at };
            }
            if (d.part.startsWith('bend')) {
              const via = [...(o.via?.length ? o.via : [])];
              via[Number(d.part.slice(4))] = p;
              return { ...o, via };
            }
            return o;
          });
    setPreview(update);
    const scroller = stage.current!.closest('.diagram-block.expanded,.editor-page-scroll')!;
    if (e.clientY > scroller.getBoundingClientRect().bottom - 36) scroller.scrollTop += 16;
  };
  const finish = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // Keep the selection on drag. A plain click picks just the hit shape or its group.
    if (!d.moved && !e.shiftKey && d.part === 'move') {
      const hit = d.base.find((s) => s.id === d.id);
      if (hit) select(new Set(groupFor(hit).map((o) => o.id)));
    }
    if (preview && d.part !== 'select') {
      const last = preview.at(-1);
      if (tool !== 'select' && last?.a && !d.moved) {
        const b = { x: clamp(last.a.x + 110, 0, WIDTH), y: last.a.y + 50 };
        commit([...preview.slice(0, -1), { ...last, b }]);
      } else commit(preview);
      if (tool === 'Text' && last) setEdit(last);
    }
    setPreview(null);
    drag.current = null;
    setBox([]);
    setGuides([]);
    setTool('select');
  };
  const opened = (name: string) => setPanel(panel === name ? '' : name);
  const icon = (
    label: string,
    child: React.ReactNode,
    act: () => void,
    disabled = false,
    pressed = false
  ) => (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      aria-pressed={pressed}
      onClick={act}
    >
      {child}
    </button>
  );
  const align = (mode: string) => {
    const shapes = chosen.filter((o) => !o.a);
    if (shapes.length < 2) return;
    const axis = mode.startsWith('x') ? 'x' : 'y',
      len = axis === 'x' ? 'w' : 'h';
    shapes.sort((a, b) => a[axis] - b[axis]);
    const min = shapes[0][axis],
      max = Math.max(...shapes.map((o) => o[axis] + o[len]));
    const gap = (max - min - shapes.reduce((n, s) => n + s[len], 0)) / (shapes.length - 1);
    let cursor = min;
    const mapped = new Map(
      shapes.map((o) => {
        const n = mode.endsWith('space')
          ? cursor
          : mode.endsWith('min')
            ? min
            : mode.endsWith('max')
              ? max - o[len]
              : (min + max - o[len]) / 2;
        cursor += o[len] + gap;
        return [o.id, n];
      })
    );
    commit(items.map((o) => (mapped.has(o.id) ? { ...o, [axis]: mapped.get(o.id)! } : o)));
  };
  const shell = context && stage.current?.closest('.app-shell');
  const contextMenu =
    context &&
    shell &&
    stage.current &&
    createPortal(
      <div
        className="diagram-context"
        onContextMenu={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        onKeyDown={(e) => e.stopPropagation()}
      >
        <ActionMenu
          close={() => setContext(null)}
          popup={{
            x: context.x,
            y: context.y,
            trigger: stage.current,
            label: !first
              ? t('Diagram', 'Sơ đồ')
              : chosen.length > 1
                ? chosen.length + t(' selected', ' đối tượng')
                : first.a
                  ? t('Connector', 'Đường nối')
                  : shapeName(first.kind),
            items: diagramActions(
              chosen,
              {
                insert: (kind) => {
                  const item = shape(kind, context.point.x, context.point.y);
                  commit([...items, item]);
                  select(new Set([item.id]));
                  if (kind === 'Text') setEdit(item);
                },
                follow: (kind) => {
                  const next = followWith(first, kind, items);
                  commit(next);
                  select(new Set([next.at(-1)!.id]));
                },
                connect: () => {
                  linkStart.current = { source: first, point: context.point };
                  setTool('link');
                },
                edit: () => setEdit(first),
                style: () => setPanel('style'),
                patch,
                bend: () => patch({ via: bendAt(first, context.point, items) }),
                layer: (k) => commit(order(items, ids, k)),
                align,
                copy,
                duplicate,
                remove,
                paste: clipboard.length ? () => paste(context.point) : undefined,
                selectAll: items.length ? selectAll : undefined,
                undo: past.current.length ? () => undo(true) : undefined,
                redo: future.current.length ? () => undo(false) : undefined,
                expand: () => setLarge(!large),
                done: () => exit(true),
              },
              large,
              context.bend
            ),
          }}
        />
      </div>,
      shell
    );
  const controls = (
    <div
      ref={tools}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
      className="diagram-tools"
      role="toolbar"
      aria-label={t('Diagram tools', 'Công cụ sơ đồ')}
    >
      {icon(
        t('Select', 'Chọn'),
        <MousePointer2 />,
        () => {
          setTool('select');
          setPanel('');
        },
        false,
        tool === 'select'
      )}
      {icon(t('Shapes', 'Hình'), <Shapes />, () => opened('shapes'), false, panel === 'shapes')}
      {icon(
        t('Connector', 'Đường nối'),
        <MoveUpRight />,
        () => {
          setTool('Arrow');
          setPanel('');
        },
        false,
        tool === 'Arrow'
      )}
      {icon(
        t('Text', 'Chữ'),
        <Type />,
        () => {
          setTool('Text');
          setPanel('');
        },
        false,
        tool === 'Text'
      )}
      {icon(
        t('Style', 'Kiểu dáng'),
        <i style={{ background: first?.color || '#55458c' }} />,
        () => opened('style'),
        !first,
        panel === 'style'
      )}
      {icon(t('Arrange', 'Sắp xếp'), <Layers />, () => opened('order'), !first, panel === 'order')}
      {icon(t('Delete', 'Xóa'), <Trash2 />, remove, !ids.size)}
      {icon(t('Undo', 'Hoàn tác'), <Undo2 />, () => undo(true), !past.current.length)}
      {icon(t('Redo', 'Làm lại'), <Redo2 />, () => undo(false), !future.current.length)}
      {icon(t('Expand diagram', 'Phóng to sơ đồ'), large ? <Minimize /> : <Expand />, () => setLarge(!large))}
      {icon(
        t('Done', 'Xong'),
        <>
          <Check />
          {t('Done', 'Xong')}
        </>,
        () => exit(true)
      )}
      {panel && (
        <div className="diagram-popup">
          {panel === 'shapes' && (
            <>
              <div className="shape-tabs">
                {Object.keys(palette).map((name) => (
                  <button key={name} aria-pressed={category === name} onClick={() => setCategory(name)}>
                    {name}
                  </button>
                ))}
              </div>
              <div className="shape-grid">
                {palette[category as keyof typeof palette].map((kind) => (
                  <button
                    key={kind}
                    title={shapeName(kind)}
                    onClick={() => {
                      setTool(kind);
                      setPanel('');
                    }}
                  >
                    <span aria-hidden="true" dangerouslySetInnerHTML={{ __html: previewIcon(kind) }} />
                    {shapeName(kind)}
                  </button>
                ))}
              </div>
            </>
          )}
          {panel === 'order' && (
            <>
              {Object.entries(layerLabels()).map(([k, v]) => (
                <button key={k} onClick={() => commit(order(items, ids, k))}>
                  {v}
                </button>
              ))}
              <button disabled={ids.size < 2} onClick={() => patch({ group: crypto.randomUUID() })}>
                {t('Group', 'Gom nhóm')}
              </button>
              <button onClick={() => patch({ group: undefined })}>{t('Ungroup', 'Tách nhóm')}</button>
              {Object.entries(alignmentLabels()).map(([k, v]) => (
                <button disabled={ids.size < 2} key={k} onClick={() => align(k)}>
                  {v}
                </button>
              ))}
              <button onClick={duplicate}>{t('Duplicate', 'Nhân bản')}</button>
              <button onClick={deleteNode}>{t('Delete diagram', 'Xóa sơ đồ')}</button>
            </>
          )}
          {panel === 'style' && first && (
            <>
              <button
                onClick={() => {
                  setEdit(first);
                  setPanel('');
                }}
              >
                {t('Edit label', 'Sửa nhãn')}
              </button>
              {(['color', 'fill'] as const).map((key, i) => (
                <label key={key}>
                  {i ? t('Fill', 'Nền') : t('Stroke', 'Viền')}
                  <input
                    type="color"
                    value={first[key] === 'none' ? '#ffffff' : first[key]}
                    onChange={(e) => patch({ [key]: e.target.value })}
                  />
                </label>
              ))}
              <label>
                {t('Thickness', 'Độ dày')}
                <input
                  type="range"
                  min="1"
                  max="10"
                  value={first.line}
                  onChange={(e) => patch({ line: +e.target.value })}
                />
              </label>
              <label>
                {t('Opacity', 'Độ đục')}
                <input
                  type="range"
                  min=".1"
                  max="1"
                  step=".05"
                  value={first.opacity}
                  onChange={(e) => patch({ opacity: +e.target.value })}
                />
              </label>
              <label>
                {t('Line', 'Nét')}
                <select value={first.dash} onChange={(e) => patch({ dash: e.target.value as Shape['dash'] })}>
                  <option value="solid">━━━</option>
                  <option value="dash">┅┅┅</option>
                  <option value="dot">······</option>
                </select>
              </label>
              {first.a && chosen.length === 1 && (
                <>
                  <label>
                    {t('Routing', 'Kiểu nối')}
                    <select
                      value={first.route}
                      onChange={(e) => patch({ route: e.target.value as Shape['route'], via: [] })}
                    >
                      <option value="elbow">{t('Elbow', 'Gấp khúc')}</option>
                      <option value="straight">{t('Straight', 'Thẳng')}</option>
                      <option value="curve">{t('Curve', 'Cong')}</option>
                    </select>
                  </label>
                  {(['start', 'end'] as const).map((k, i) => (
                    <label key={k}>
                      {i ? t('End', 'Cuối') : t('Start', 'Đầu')}
                      <select value={first[k]} onChange={(e) => patch({ [k]: e.target.value })}>
                        {heads.map((v) => (
                          <option key={v} value={v}>
                            {shapeName(v)}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <button
                    disabled={(first.via?.length ?? 0) >= 500}
                    onClick={() =>
                      patch({ via: [...(first.via ?? []), labelPoint(pathPoints(first, items), 0.65)] })
                    }
                  >
                    {t('Add bend', 'Thêm điểm uốn')}
                  </button>
                  <button onClick={() => patch({ via: [] })}>{t('Reset route', 'Tự tìm đường')}</button>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
  return (
    <NodeViewWrapper
      className={'diagram-block' + (active ? ' editing' : '') + (large ? ' expanded' : '')}
      contentEditable={false}
    >
      {contextMenu}
      {active && controls}
      <div
        ref={stage}
        className="diagram-stage"
        tabIndex={0}
        role="group"
        aria-label={t('Diagram', 'Sơ đồ')}
        data-tool={tool}
        onContextMenu={(e) => {
          if (!editor.isEditable) return;
          e.preventDefault();
          e.stopPropagation();
          if (!e.clientX && !e.clientY) menuAtSelection();
          else
            showMenu(
              e.clientX,
              e.clientY,
              hitShape(e),
              (e.target as Element).closest<SVGElement>('[data-part]')?.dataset.part
            );
        }}
        onKeyDown={(e) => {
          if (editor.isEditable && (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10'))) {
            e.preventDefault();
            e.stopPropagation();
            menuAtSelection();
            return;
          }
          if (e.key === 'Enter' && editor.isEditable) setActive(true);
        }}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerLeave={() => {
          if (tool === 'link') setGhost(null);
        }}
        onPointerUp={finish}
        onPointerCancel={() => {
          drag.current = null;
          setPreview(null);
          setGuides([]);
          setBox([]);
        }}
        onDoubleClick={(e) => {
          const hit = (e.target as Element).closest<SVGElement>('[data-index]');
          const s = hit ? items[Number(hit.dataset.index)] : items.find((o) => o.id === lastHit.current);
          if (s && editor.isEditable) setEdit(s);
        }}
      >
        {active && tool !== 'select' && (
          <div className="draw-hint">
            {tool === 'link'
              ? t('Click a destination · Esc to cancel', 'Bấm vào đích · Esc để hủy')
              : tool === 'Arrow'
                ? t('Drag between two ports', 'Kéo giữa hai điểm nối')
                : shapeName(tool) + ' · ' + t('Click or drag to place', 'Bấm hoặc kéo để đặt hình')}
          </div>
        )}
        <div
          className="diagram-svg"
          dangerouslySetInnerHTML={{ __html: diagramSVG({ version: 1, items }, 0, height) }}
        />
        {active && (
          <svg className="diagram-handles" viewBox={'0 0 720 ' + height}>
            {tool === 'link' && ghost && (
              <polyline
                points={pathPoints(ghost, items)
                  .map((p) => [p.x, p.y].join(','))
                  .join(' ')}
                fill="none"
                strokeDasharray="6 4"
              />
            )}
            {(tool === 'link' ||
              tool === 'Arrow' ||
              Object.hasOwn(relations, tool) ||
              drag.current?.part === 'a' ||
              drag.current?.part === 'b') &&
              items.map(
                (o) =>
                  !o.a && (
                    <g key={o.id}>
                      {ports(o).map((p, j) => (
                        <circle key={j} cx={p.x} cy={p.y} r="4" />
                      ))}
                    </g>
                  )
              )}
            {chosen.map((s) => {
              const handle = (p: Point, part: string) => (
                <circle
                  key={part}
                  data-part={part}
                  cx={p.x}
                  cy={p.y}
                  r="6"
                  style={{ pointerEvents: 'all' }}
                />
              );
              return (
                <g key={s.id} data-index={items.indexOf(s)}>
                  {s.a ? (
                    <>
                      {handle(resolve(s.a, items), 'a')}
                      {handle(resolve(s.b!, items), 'b')}
                      {(s.via?.length ? s.via : [labelPoint(pathPoints(s, items), 0.5)]).map((p, i) =>
                        handle(p, 'bend' + i)
                      )}
                    </>
                  ) : (
                    <>
                      <rect
                        x={s.x - 3}
                        y={s.y - 3}
                        width={s.w + 6}
                        height={s.h + 6}
                        fill="none"
                        strokeDasharray="5 3"
                      />
                      {handle(rotate({ x: s.x + s.w, y: s.y + s.h }, s), 'size')}
                      {handle(rotate({ x: s.x + s.w / 2, y: Math.max(5, s.y - 15) }, s), 'turn')}
                    </>
                  )}
                </g>
              );
            })}
            {!!box.length && (
              <rect
                x={box[0]}
                y={box[1]}
                width={box[2]}
                height={box[3]}
                fill="currentColor"
                fillOpacity=".1"
              />
            )}
            {guides[0] >= 0 && <path d={'M' + guides[0] + ' 0V' + height} />}
            {guides[1] >= 0 && <path d={'M0 ' + guides[1] + 'H720'} />}
          </svg>
        )}
      </div>
      {edit && (
        <LabelEditor
          item={edit}
          cancel={() => setEdit(null)}
          save={(o) => {
            commit(items.map((s) => (s.id === o.id ? o : s)));
            setEdit(null);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

function LabelEditor({ item, save, cancel }: { item: Shape; save: (s: Shape) => void; cancel: () => void }) {
  const structured = isClass(item.kind),
    [lines, set] = useState(item.label.split('\n'));
  return (
    <form
      className="diagram-label"
      onSubmit={(e) => {
        e.preventDefault();
        save({
          ...item,
          label: lines.join('\n'),
          h: structured ? Math.max(item.h, lines.length * 18 + 42) : item.h,
        });
      }}
    >
      <strong>{structured ? item.kind : t('Label', 'Nhãn')}</strong>
      {structured ? (
        <>
          {lines.map((line, i) => (
            <div key={i}>
              {i > 0 && (
                <select
                  aria-label={t('Visibility', 'Phạm vi')}
                  value={/^[+#~-]/.test(line) ? line[0] : '+'}
                  onChange={(e) =>
                    set(
                      lines.map((l, j) => (j === i ? e.target.value + ' ' + l.replace(/^[+#~-]\s*/, '') : l))
                    )
                  }
                >
                  {['+', '-', '#', '~'].map((v) => (
                    <option key={v}>{v}</option>
                  ))}
                </select>
              )}
              <input
                autoFocus={!i}
                value={i ? line.replace(/^[+#~-]\s*/, '') : line}
                onChange={(e) =>
                  set(
                    lines.map((l, j) =>
                      i === j ? (i ? (/^[+#~-]/.test(l) ? l[0] : '+') + ' ' : '') + e.target.value : l
                    )
                  )
                }
              />
              {!!i && (
                <>
                  <button
                    type="button"
                    disabled={i === 1}
                    onClick={() => {
                      const a = [...lines];
                      [a[i], a[i - 1]] = [a[i - 1], a[i]];
                      set(a);
                    }}
                  >
                    ↑
                  </button>
                  <button type="button" onClick={() => set(lines.filter((_, j) => j !== i))}>
                    ×
                  </button>
                </>
              )}
            </div>
          ))}
          <button
            type="button"
            onClick={() => {
              const l = [...lines],
                i = l.findIndex((s) => s.includes('('));
              l.splice(i < 0 ? l.length : i, 0, '+ field: Type');
              set(l);
            }}
          >
            + {t('Field', 'Thuộc tính')}
          </button>
          <button type="button" onClick={() => set([...lines, '+ method(): void'])}>
            + {t('Method', 'Phương thức')}
          </button>
        </>
      ) : (
        <textarea autoFocus value={lines.join('\n')} onChange={(e) => set(e.target.value.split('\n'))} />
      )}
      <div>
        <button type="button" onClick={cancel}>
          {t('Cancel', 'Hủy')}
        </button>
        <button type="submit">{t('Save', 'Lưu')}</button>
      </div>
    </form>
  );
}
