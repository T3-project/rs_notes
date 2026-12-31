import { test, expect } from 'vitest';
import { connector, pathPoints, ports, removeShapes, route, shape, snap, validScene } from './diagram';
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
