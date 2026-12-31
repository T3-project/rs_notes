import { cloneSelection, followWith, linkTo, snapEnd, translate } from './diagram-layout';
import { test, expect } from 'vitest';
import {
  connector,
  pathPoints,
  ports,
  removeShapes,
  resolve,
  route,
  shape,
  snap,
  validScene,
} from './diagram';
import { diagramSVG } from './diagram-svg';
test('ports follow shapes, detaching a removed target keeps the last endpoint and label', () => {
  const left = shape('Rectangle', 100, 100),
    right = shape('Diamond', 420, 80);
  const edge = connector(snap(ports(left)[3], [left]), snap(ports(right)[7], [right]));
  edge.label = 'Gửi';
  left.y += 55;
  const items = [left, right, edge];
  expect(route(edge, items)[0]).toEqual(ports(left)[3]);
  const next = removeShapes(items, new Set([left.id]));
  expect(next[1].a).toEqual(ports(left)[3]);
  expect(next[1].label).toBe('Gửi');
  expect(next[1].b?.target).toBe(right.id);
});
test('labels are escaped and malformed drawing payloads fail before display', () => {
  const item = shape('Class', 200, 120);
  item.label = '<script>alert(1)</script>';
  const scene = { version: 1 as const, items: [item] };
  expect(diagramSVG(scene)).toContain('&lt;script&gt;');
  item.color = 'url(https://example.org)';
  expect(validScene(scene)).toBe(false);
  expect(() => diagramSVG(scene)).toThrow();
});

test('manual elbow segments stay orthogonal and curves follow all bends', () => {
  const s = connector({ x: 0, y: 0 }, { x: 200, y: 80 });
  s.via = [
    { x: 45, y: 40 },
    { x: 100, y: 180 },
  ];
  const lines = pathPoints(s, []);
  expect(lines.every((p, i) => !i || p.x === lines[i - 1].x || p.y === lines[i - 1].y)).toBe(true);
  s.route = 'curve';
  const curve = pathPoints(s, []);
  expect(curve.some((p) => p.y > 100)).toBe(true);
  expect(curve.at(-1)).toEqual(s.b);
});

test('near-vertical elbow arrows have a full downward final leg, even on existing diagrams', () => {
  const diamond = shape('Diamond', 230, 100);
  const from = snap(ports(diamond)[5], [diamond]);
  const loose = { x: from.x - 8, y: from.y + 120 };
  const arrow = connector(from, loose);
  const path = route(arrow, [diamond, arrow]);
  expect(path.at(-2)!.x).toBe(loose.x);
  expect(path.at(-2)!.y).toBeLessThan(loose.y - 14);
  expect(path.at(-1)).toEqual(loose);
  expect(snapEnd(loose, from, [diamond])).toEqual({ ...loose, x: from.x });
  const next = shape('Rectangle', loose.x, loose.y + 34);
  expect(snapEnd(loose, from, [diamond, next]).target).toBe(next.id);
  const horizontal = route(connector({ x: 310, y: 20 }, { x: 90, y: 29 }), []);
  expect(horizontal.at(-2)!.y).toBe(29);
  expect(horizontal.at(-2)!.x).toBeGreaterThan(104);
});

test('a new shape takes the free end of the same arrow and follows later edits', () => {
  const start = shape('Diamond', 260, 70);
  const edge = linkTo(start, { x: 260, y: 230 }, [start]);
  edge.label = 'Có';
  const result = followWith(edge, 'Process', [start, edge]);
  const [, connected, node] = result;
  expect(connected.id).toBe(edge.id);
  expect(connected.label).toBe('Có');
  expect(connected.b!.target).toBe(node.id);
  expect(resolve(connected.b!, result)).toEqual({ x: 260, y: 230 });
  node.x += 60;
  expect(resolve(connected.b!, result).x).toBe(320);
  expect(validScene({ version: 1, items: result })).toBe(true);
});

test('paste and group translation preserve spacing and internal connection identities near an edge', () => {
  const first = shape('Rectangle', 100, 60);
  const flow = followWith(first, 'Diamond', [first]);
  const copies = cloneSelection(flow, { x: 717, y: 20 });
  expect(copies[1].a?.target).toBe(copies[0].id);
  expect(copies[1].b?.target).toBe(copies[2].id);
  expect(copies[1].a?.target).not.toBe(first.id);
  const moved = translate(copies, 200, -200);
  expect(moved[0].y).toBe(0);
  expect(moved[0].x + moved[0].w).toBe(720);
  expect(moved[2].y).toBe(flow[2].y - first.y);
});
