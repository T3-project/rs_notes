import {
  clamp,
  connector,
  distance,
  pathPoints,
  ports,
  resolve,
  shape,
  snap,
  WIDTH,
  type End,
  type Point,
  type Shape,
} from './diagram';

// Alignment only affects a free end. A snapped port must keep its exact position.
export function snapEnd(p: Point, fixed: Point, items: Shape[]): End {
  const end = snap(p, items);
  if (end.target || distance(end, fixed) < 18) return end;
  if (Math.abs(end.x - fixed.x) < 12) end.x = fixed.x;
  if (Math.abs(end.y - fixed.y) < 12) end.y = fixed.y;
  return end;
}

export function toward(s: Shape, point: Point): End {
  const options = ports(s);
  const sides = s.kind === 'Lifeline' ? options.map((_, i) => i) : [1, 3, 5, 7];
  const port = sides.reduce((best, i) =>
    distance(options[i], point) < distance(options[best], point) ? i : best
  );
  return { ...options[port], port, target: s.id };
}

const center = (s: Shape) => ({ x: s.x + s.w / 2, y: s.y + s.h / 2 });

export function linkTo(source: Shape, p: Point, items: Shape[], hit?: Shape) {
  const a = toward(source, hit ? center(hit) : p);
  const b = hit ? toward(hit, center(source)) : snapEnd(p, a, items);
  return connector(a, b);
}

// Continue a flow in one edit. For a loose connector put the incoming port
// at its tip. For a shape prefer the free space below, then its other sides.
export function followWith(source: Shape, kind: string, items: Shape[]) {
  const node = shape(kind, 0, 0);
  const anchor = source.a ? resolve(source.b!, items) : center(source);
  const directions = [
    [0, 1],
    [1, 0],
    [-1, 0],
    [0, -1],
  ];
  if (source.a) {
    const prev = pathPoints(source, items).at(-2) ?? resolve(source.a, items);
    const dot = ([x, y]: number[]) => x * (anchor.x - prev.x) + y * (anchor.y - prev.y);
    directions.sort((a, b) => dot(b) - dot(a));
  }
  const blocks = items.filter((o) => !o.a);
  let placed = false;
  for (const [x, y] of directions) {
    node.x = anchor.x - node.w / 2 + x * (node.w / 2 + (source.a ? 0 : source.w / 2 + 64));
    node.y = anchor.y - node.h / 2 + y * (node.h / 2 + (source.a ? 0 : source.h / 2 + 64));
    if (node.x < 0 || node.y < 0 || node.x + node.w > WIDTH) continue;
    if (
      blocks.some(
        (o) =>
          node.x < o.x + o.w + 8 &&
          node.x + node.w + 8 > o.x &&
          node.y < o.y + o.h + 8 &&
          node.y + node.h + 8 > o.y
      )
    )
      continue;
    placed = true;
    break;
  }
  if (!placed) {
    node.x = clamp(anchor.x - node.w / 2, 0, WIDTH - node.w);
    node.y = blocks.reduce((bottom, o) => Math.max(bottom, o.y + o.h + 64), anchor.y);
  }
  if (source.a) {
    const b = toward(node, anchor);
    return [...items.map((o) => (o.id === source.id ? { ...o, b } : o)), node];
  }
  return [...items, linkTo(source, center(node), items, node), node];
}

// Use one translation for the whole selection so groups keep their spacing
// against an edge. Attached ends follow their hosts via resolve().
export function translate(parts: Shape[], dx: number, dy: number, at?: Point): Shape[] {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity;
  const include = (p: Point) => {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  };
  for (const s of parts) {
    if (s.a) {
      if (!s.a.target) include(s.a);
      if (!s.b!.target) include(s.b!);
      s.via?.forEach(include);
    } else {
      include(s);
      include({ x: s.x + s.w, y: s.y + s.h });
    }
  }
  if (!Number.isFinite(left)) return parts;
  if (at) {
    dx = at.x - (left + right) / 2;
    dy = at.y - (top + bottom) / 2;
  }
  dx = clamp(dx, -left, WIDTH - right);
  dy = Math.max(-top, dy);
  const shift = (p: Point) => ({ x: p.x + dx, y: p.y + dy });
  return parts.map((s) =>
    s.a
      ? { ...s, a: s.a.target ? s.a : shift(s.a), b: s.b!.target ? s.b : shift(s.b!), via: s.via?.map(shift) }
      : { ...s, ...shift(s) }
  );
}

export function cloneSelection(parts: Shape[], at?: Point) {
  const ids = new Map(parts.map((o) => [o.id, crypto.randomUUID()]));
  const groups = new Map<string, string>();
  const end = (e: End): End => ({ ...e, target: ids.get(e.target ?? '') });
  const copies = parts.map((o) => {
    if (o.group && !groups.has(o.group)) groups.set(o.group, crypto.randomUUID());
    const copy = { ...o, id: ids.get(o.id)!, group: o.group ? groups.get(o.group) : undefined };
    return o.a ? { ...copy, a: end(o.a), b: end(o.b!) } : copy;
  });
  return translate(copies, 16, 16, at);
}

export function bendAt(s: Shape, point: Point, items: Shape[]) {
  const via = [...s.via!];
  const path = [resolve(s.a!, items), ...via, resolve(s.b!, items)];
  let index = 0,
    best = Infinity;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    const cost = distance(a, point) + distance(point, b) - distance(a, b);
    if (cost < best) {
      best = cost;
      index = i - 1;
    }
  }
  via.splice(index, 0, point);
  return via;
}
