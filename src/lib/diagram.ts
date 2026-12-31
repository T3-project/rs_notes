export const palette = {
  General: [
    'Rectangle',
    'Rounded',
    'Ellipse',
    'Triangle',
    'Diamond',
    'Hexagon',
    'Pentagon',
    'Star',
    'Cloud',
    'Cylinder',
    'Text',
  ],
  Flowchart: [
    'Terminator',
    'Process',
    'Decision',
    'InputOutput',
    'Document',
    'MultipleDocuments',
    'Database',
    'Subprocess',
    'ManualInput',
    'Preparation',
    'Delay',
    'Connector',
    'OffPage',
    'Annotation',
  ],
  UML: [
    'Class',
    'Interface',
    'Object',
    'Enumeration',
    'AbstractClass',
    'Actor',
    'UseCase',
    'Package',
    'Component',
    'Node',
    'State',
    'Activity',
    'Initial',
    'Final',
    'Fork',
    'Join',
    'Lifeline',
    'Activation',
    'Fragment',
    'Note',
    'Port',
    'Artifact',
    'Association',
    'Dependency',
    'Inheritance',
    'Realization',
    'Aggregation',
    'Composition',
    'Message',
    'Return',
  ],
};
export const relations: Record<string, [Head, Head, Dash]> = {
  Association: ['none', 'none', 'solid'],
  Dependency: ['none', 'open', 'dash'],
  Inheritance: ['none', 'triangle', 'solid'],
  Realization: ['none', 'triangle', 'dash'],
  Aggregation: ['diamond', 'none', 'solid'],
  Composition: ['filledDiamond', 'none', 'solid'],
  Message: ['none', 'arrow', 'solid'],
  Return: ['none', 'open', 'dash'],
};
export const heads = [
  'none',
  'open',
  'arrow',
  'triangle',
  'circle',
  'dot',
  'diamond',
  'filledDiamond',
] as const;
export type Head = (typeof heads)[number];
export type Dash = 'solid' | 'dash' | 'dot';
export type Point = { x: number; y: number };
export type End = Point & { target?: string; port?: number };
export type Shape = Point & {
  id: string;
  kind: string;
  w: number;
  h: number;
  angle: number;
  label: string;
  color: string;
  fill: string;
  line: number;
  opacity: number;
  dash: Dash;
  group?: string;
  a?: End;
  b?: End;
  start?: Head;
  end?: Head;
  route?: 'straight' | 'elbow' | 'curve';
  via?: Point[];
  labelAt?: number;
};
export type Scene = { version: 1; items: Shape[] };
export const emptyScene = (): Scene => ({ version: 1, items: [] });
export const WIDTH = 720;
export const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));
export const isClass = (kind: string) =>
  ['Class', 'AbstractClass', 'Interface', 'Enumeration', 'Object'].includes(kind);
const ellipse = (kind: string) =>
  ['Ellipse', 'Initial', 'Final', 'UseCase', 'Connector', 'Terminator'].includes(kind);
export function shape(kind: string, x: number, y: number): Shape {
  const block = isClass(kind),
    bar = kind === 'Activation',
    long = kind === 'Lifeline';
  const w = bar ? 18 : kind === 'Actor' ? 60 : block ? 200 : 128;
  const h = long
    ? 260
    : bar || kind === 'Actor'
      ? 100
      : block
        ? 116
        : ['Fork', 'Join'].includes(kind)
          ? 10
          : 68;
  return {
    id: crypto.randomUUID(),
    kind,
    x: clamp(x - w / 2, 0, WIDTH - w),
    y: Math.max(0, y - h / 2),
    w,
    h,
    angle: 0,
    color: '#55458c',
    fill: ['Fork', 'Join', 'Initial'].includes(kind) ? '#55458c' : kind === 'Text' ? 'none' : '#f1eefe',
    line: 2,
    opacity: 1,
    dash: 'solid',
    label: block ? kind + '\n+ field: Type\n+ method(): void' : long ? 'Object' : '',
  };
}
export function connector(a: End, b: End, kind = 'Arrow'): Shape {
  const [start, end, dash] = relations[kind] ?? ['none', 'arrow', 'solid'];
  return {
    ...shape(kind, 0, 0),
    x: 0,
    y: 0,
    w: 0,
    h: 0,
    a,
    b,
    start,
    end,
    dash,
    route: kind === 'Arrow' ? 'elbow' : 'straight',
    labelAt: 0.5,
    via: [],
  };
}
const finite = (v: number) => Number.isFinite(v) && Math.abs(v) <= 1e7;
const point = (p: Point) => !!p && finite(p.x) && finite(p.y);
const kinds = new Set(Object.values(palette).flat().concat('Arrow'));
export function validScene(scene: Scene) {
  if (!scene || scene.version !== 1 || !Array.isArray(scene.items) || scene.items.length > 10000)
    return false;
  const ids = new Set<string>();
  for (const s of scene.items) {
    if (
      !s ||
      typeof s.kind !== 'string' ||
      typeof s.id !== 'string' ||
      ids.has(s.id) ||
      !point(s) ||
      ![s.w, s.h, s.angle, s.line, s.opacity].every(finite) ||
      s.w < 0 ||
      s.h < 0 ||
      s.w > WIDTH ||
      typeof s.label !== 'string' ||
      s.label.length > 32000 ||
      !kinds.has(s.kind) ||
      !s.id ||
      s.opacity < 0 ||
      s.opacity > 1 ||
      s.line < 0 ||
      s.line > 100 ||
      !!(s.a || s.b) !== (s.kind === 'Arrow' || Object.hasOwn(relations, s.kind)) ||
      ![s.fill, s.color].every((v) => typeof v === 'string' && /^(none|#[\da-f]{6})$/i.test(v))
    )
      return false;
    ids.add(s.id);
    if (s.a || s.b) {
      if (
        ![s.a, s.b].every(
          (e) =>
            e &&
            (e.port == null || Number.isInteger(e.port)) &&
            (e.target == null || typeof e.target === 'string')
        )
      )
        return false;
      if (
        !s.a ||
        !s.b ||
        !point(s.a) ||
        !point(s.b) ||
        !Array.isArray(s.via) ||
        s.via.length > 500 ||
        !s.via.every(point) ||
        !['curve', 'elbow', 'straight'].includes(s.route!) ||
        !heads.includes(s.start!) ||
        !heads.includes(s.end!) ||
        !finite(s.labelAt!) ||
        s.labelAt! < 0 ||
        s.labelAt! > 1
      )
        return false;
    }
  }
  return true;
}
export function rotate(p: Point, s: Shape, angle = s.angle): Point {
  const a = (angle * Math.PI) / 180,
    x = s.x + s.w / 2,
    y = s.y + s.h / 2;
  return {
    x: x + (p.x - x) * Math.cos(a) - (p.y - y) * Math.sin(a),
    y: y + (p.x - x) * Math.sin(a) + (p.y - y) * Math.cos(a),
  };
}
export function ports(s: Shape): Point[] {
  if (s.kind === 'Lifeline')
    return Array.from({ length: Math.max(2, Math.min(500, Math.floor(s.h / 20))) }, (_, i) => ({
      x: s.x + s.w / 2,
      y: s.y + 20 * (i + 1),
    }));
  return [
    [0, 0],
    [0.5, 0],
    [1, 0],
    [1, 0.5],
    [1, 1],
    [0.5, 1],
    [0, 1],
    [0, 0.5],
  ].map(([u, v]) => {
    const f =
      u !== 0.5 && v !== 0.5
        ? ellipse(s.kind)
          ? Math.SQRT1_2
          : ['Diamond', 'Decision'].includes(s.kind)
            ? 0.5
            : 1
        : 1;
    return rotate({ x: s.x + s.w * (0.5 + (u - 0.5) * f), y: s.y + s.h * (0.5 + (v - 0.5) * f) }, s);
  });
}
export function resolve(end: End, items: Shape[]): Point {
  const s = end.target && items.find((o) => o.id === end.target && !o.a);
  return (s && ports(s)[end.port ?? 0]) || { x: end.x, y: end.y };
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function snap(p: Point, items: Shape[]): End {
  let best = 16,
    end: End = { x: clamp(p.x, 0, WIDTH), y: Math.max(0, p.y) };
  for (const s of items)
    if (!s.a)
      ports(s).forEach((q, port) => {
        const d = distance(p, q);
        if (d < best) {
          best = d;
          end = { ...q, target: s.id, port };
        }
      });
  return end;
}
// Test orthogonal corridors at the midpoint and just beyond each obstacle.
export function route(s: Shape, items: Shape[]): Point[] {
  const a = resolve(s.a!, items),
    b = resolve(s.b!, items);
  if (s.via?.length) {
    if (s.route !== 'elbow') return [a, ...s.via, b];
    const result = [a];
    for (const p of [...s.via, b]) {
      const last = result.at(-1)!;
      if (p.x !== last.x && p.y !== last.y) result.push({ x: p.x, y: last.y });
      if (p.x !== last.x || p.y !== last.y) result.push(p);
    }
    return result;
  }
  if (s.route === 'straight') return [a, b];
  const mid = (a.x + b.x) / 2,
    cy = (a.y + b.y) / 2;
  if (s.route === 'curve') return [a, { x: mid, y: Math.max(0, cy - 55) }, b];
  const blocks = items.filter((o) => !o.a && o.kind !== 'Fragment');
  const xs = [mid, a.x, b.x],
    ys = [cy, a.y, b.y];
  for (const o of blocks.slice(0, 100)) {
    xs.push(Math.max(0, o.x - 12), Math.min(WIDTH, o.x + o.w + 12));
    ys.push(Math.max(0, o.y - 12), o.y + o.h + 12);
  }
  const score = (path: Point[]) => {
    let cost = 0;
    for (let i = 1; i < path.length; i++) {
      const p = path[i - 1],
        q = path[i];
      cost += distance(p, q);
      for (const o of blocks) {
        if (
          Math.max(p.x, q.x) > o.x + 0.1 &&
          Math.min(p.x, q.x) < o.x + o.w - 0.1 &&
          Math.max(p.y, q.y) > o.y + 0.1 &&
          Math.min(p.y, q.y) < o.y + o.h - 0.1
        )
          cost += 100000;
      }
    }
    return cost;
  };
  // Prefer an approach along the main axis. A tiny last leg would turn
  // an otherwise vertical arrow sideways and bury its head in the shaft.
  const horizontal = [...new Set(xs)].map((x) => [a, { x, y: a.y }, { x, y: b.y }, b]);
  const vertical = [...new Set(ys)].map((y) => [a, { x: a.x, y }, { x: b.x, y }, b]);
  const candidates =
    Math.abs(a.y - b.y) > Math.abs(a.x - b.x) ? vertical.concat(horizontal) : horizontal.concat(vertical);
  let best: Point[] = [a, b],
    min = Infinity;
  for (const candidate of candidates) {
    const path = candidate.filter((p, i) => !i || distance(p, candidate[i - 1]) > 0.01);
    let n = score(path);
    if (path.length > 2) {
      if (s.start !== 'none' && distance(path[0], path[1]) < 15) n += 30;
      if (s.end !== 'none' && distance(path.at(-1)!, path.at(-2)!) < 15) n += 30;
    }
    if (n < min) {
      min = n;
      best = path;
    }
    if (n <= Math.abs(a.x - b.x) + Math.abs(a.y - b.y)) break;
  }
  return best;
}
export function pathPoints(s: Shape, items: Shape[]) {
  const list = route(s, items);
  if (s.route !== 'curve' || list.length < 3) return list;
  const points = [list[0]];
  // Join quadratic spans at the midpoint between successive control points.
  for (let j = 1; j < list.length - 1; j++) {
    const a = points.at(-1)!,
      c = list[j],
      next = list[j + 1];
    const b = j === list.length - 2 ? next : { x: (c.x + next.x) / 2, y: (c.y + next.y) / 2 };
    for (let i = 1; i <= 24; i++) {
      const t = i / 24,
        u = 1 - t;
      points.push({
        x: u * u * a.x + 2 * u * t * c.x + t * t * b.x,
        y: u * u * a.y + 2 * u * t * c.y + t * t * b.y,
      });
    }
  }
  return points;
}
export function labelPoint(points: Point[], at: number) {
  const lengths = points.map((p, i) => (i ? distance(p, points[i - 1]) : 0));
  let left = at * lengths.reduce((a, b) => a + b, 0);
  for (let i = 1; i < points.length; i++) {
    if (left <= lengths[i]) {
      const p = points[i - 1],
        q = points[i],
        t = left / (lengths[i] || 1);
      return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) };
    }
    left -= lengths[i];
  }
  return points.at(-1)!;
}
export function removeShapes(items: Shape[], ids: Set<string>) {
  const detach = (e: End): End => (e.target && ids.has(e.target) ? resolve(e, items) : e);
  return items
    .filter((o) => !ids.has(o.id))
    .map((o) => (o.a ? { ...o, a: detach(o.a), b: detach(o.b!) } : o));
}
export function sceneHeight(items: Shape[]) {
  let y = 40;
  for (const s of items) {
    const points = s.a
      ? route(s, items)
      : [
          { x: s.x, y: s.y },
          { x: s.x + s.w, y: s.y },
          { x: s.x, y: s.y + s.h },
          { x: s.x + s.w, y: s.y + s.h },
        ].map((p) => rotate(p, s));
    for (const p of points) y = Math.max(y, p.y + (s.a ? 12 : 0));
  }
  return Math.ceil(y + 24);
}
export function diagramText(scene?: Scene) {
  return (
    scene?.items
      ?.map((s) => s.label)
      .filter(Boolean)
      .join(' · ') || ''
  );
}
