import {
  isClass,
  labelPoint,
  pathPoints,
  sceneHeight,
  validScene,
  WIDTH,
  type Point,
  type Scene,
  type Shape,
  type Head,
} from './diagram';

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const text = (s: string, x: number, y: number, anchor = 'middle', size = 14) =>
  '<text x="' +
  x +
  '" y="' +
  y +
  '" text-anchor="' +
  anchor +
  '" font-size="' +
  size +
  '" font-family="sans-serif" fill="currentColor" stroke="none">' +
  escape(s) +
  '</text>';
const path = (d: string, fill = 'none') => '<path d="' + d + '" fill="' + fill + '"/>';
function head(kind: Head, p: Point, other: Point, color: string) {
  const outline = kind === 'circle' || kind === 'triangle' || kind === 'diamond';
  const fill = outline ? '#ffffff' : color;
  const body =
    kind === 'none'
      ? ''
      : kind === 'open'
        ? path('M-12 -6L0 0L-12 6')
        : kind === 'circle' || kind === 'dot'
          ? '<circle cx="-5" r="5" fill="' + fill + '"/>'
          : path(
              kind === 'diamond' || kind === 'filledDiamond'
                ? 'M0 0L-10 6L-20 0L-10 -6Z'
                : 'M0 0L-13 6L-13 -6Z',
              fill
            );
  return (
    '<g transform="translate(' +
    p.x +
    ' ' +
    p.y +
    ') rotate(' +
    (Math.atan2(p.y - other.y, p.x - other.x) * 180) / Math.PI +
    ')" stroke-dasharray="none">' +
    body +
    '</g>'
  );
}
function renderItem(s: Shape, items: Shape[], i: number) {
  const { kind: k, w, h, label, fill } = s;
  const dash = s.dash === 'dot' ? '2 5' : s.dash === 'dash' ? '8 5' : 'none';
  const common =
    '<g data-index="' +
    i +
    '" stroke="' +
    s.color +
    '" stroke-width="' +
    s.line +
    '" stroke-dasharray="' +
    dash +
    '" stroke-linejoin="round" opacity="' +
    s.opacity +
    '" color="' +
    (s.fill === 'none' ? s.color : '#211d33') +
    '">';
  if (s.a) {
    const ps = pathPoints(s, items);
    if (ps.length < 2) return '';
    const p = labelPoint(ps, s.labelAt ?? 0.5);
    const d = 'M' + ps.map((q) => q.x + ' ' + q.y).join('L');
    return (
      common +
      path(d) +
      '<path d="' +
      d +
      '" stroke-width="15" stroke="transparent" fill="none"/>' +
      head(s.start!, ps[0], ps[1], s.color) +
      head(s.end!, ps.at(-1)!, ps.at(-2)!, s.color) +
      (label
        ? '<g data-label="1"><rect x="' +
          (p.x - label.length * 4 - 5) +
          '" y="' +
          (p.y - 10) +
          '" width="' +
          (label.length * 8 + 10) +
          '" height="20" rx="4" fill="#fff" stroke="none"/>' +
          text(label, p.x, p.y + 5) +
          '</g>'
        : '') +
      '</g>'
    );
  }
  const rect = (width = w, height = h, r = 0, x = 0, y = 0) =>
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    width +
    '" height="' +
    height +
    '" rx="' +
    r +
    '" fill="' +
    fill +
    '"/>';
  const poly = (pts: string) => '<polygon points="' + pts + '" fill="' + fill + '"/>';
  const oval =
    '<ellipse cx="' +
    w / 2 +
    '" cy="' +
    h / 2 +
    '" rx="' +
    w / 2 +
    '" ry="' +
    h / 2 +
    '" fill="' +
    fill +
    '"/>';
  let body = rect(),
    lx = w / 2,
    ly = h / 2 + 5;
  switch (k) {
    case 'Text':
      body = '<rect width="' + w + '" height="' + h + '" fill="transparent" stroke="none"/>';
      break;
    case 'Initial':
    case 'UseCase':
    case 'Ellipse':
    case 'Connector':
      body = oval;
      break;
    case 'Final':
      body =
        oval +
        '<ellipse cx="' +
        w / 2 +
        '" cy="' +
        h / 2 +
        '" rx="' +
        w * 0.36 +
        '" ry="' +
        h * 0.36 +
        '" fill="' +
        s.color +
        '"/>';
      break;
    case 'Rounded':
    case 'Activity':
    case 'State':
      body = rect(w, h, 14);
      break;
    case 'Terminator':
      body = rect(w, h, h / 2);
      break;
    case 'Decision':
    case 'Diamond':
      body = poly([w / 2, 0, w, h / 2, w / 2, h, 0, h / 2].join(' '));
      break;
    case 'Triangle':
      body = poly([w / 2, 0, w, h, 0, h].join(' '));
      ly = h * 0.67;
      break;
    case 'Hexagon':
    case 'Preparation':
      body = poly([0, h / 2, w * 0.2, 0, w * 0.8, 0, w, h / 2, w * 0.8, h, w * 0.2, h].join(' '));
      break;
    case 'Star':
    case 'Pentagon': {
      const n = k === 'Star' ? 10 : 5;
      body = poly(
        Array.from({ length: n }, (_, j) => {
          const a = (j * 2 * Math.PI) / n,
            r = n === 10 && j % 2 ? 0.22 : 0.5;
          return [w * (0.5 + r * Math.sin(a)), h * (0.5 - r * Math.cos(a))].join(' ');
        }).join(' ')
      );
      break;
    }
    case 'InputOutput':
      body = poly([w * 0.2, 0, w, 0, w * 0.8, h, 0, h].join(' '));
      break;
    case 'OffPage':
      body = poly([0, 0, w, 0, w, h * 0.7, w / 2, h, 0, h * 0.7].join(' '));
      break;
    case 'ManualInput':
      body = poly([0, h * 0.24, w, 0, w, h, 0, h].join(' '));
      break;
    case 'Delay':
      body = path('M0 0H' + w * 0.65 + 'C' + [w * 1.1, 0, w * 1.1, h, w * 0.65, h].join(' ') + 'H0Z', fill);
      break;
    case 'Cloud':
      body =
        '<g transform="scale(' +
        w / 100 +
        ' ' +
        h / 100 +
        ')">' +
        path(
          'M18 82C-7 80 0 35 18 36C12 3 50 -7 56 19C80 3 92 20 87 42C107 45 101 86 79 82C64 102 35 99 29 82Z',
          fill
        ) +
        '</g>';
      break;
    case 'Cylinder':
    case 'Database':
      body =
        path(
          'M0 10Q' +
            w / 2 +
            ' -8 ' +
            w +
            ' 10V' +
            (h - 10) +
            'Q' +
            w / 2 +
            ' ' +
            (h + 8) +
            ' 0 ' +
            (h - 10) +
            'Z',
          fill
        ) + path('M0 10Q' + w / 2 + ' 28 ' + w + ' 10');
      ly += 4;
      break;
    case 'Document':
    case 'MultipleDocuments':
      body =
        (k === 'MultipleDocuments' ? rect(w - 5, h - 8, 0, 7, -5) : '') +
        path(
          'M0 0H' + w + 'V' + (h - 9) + 'C' + [w * 0.6, h - 34, w * 0.35, h + 16, 0, h - 9].join(' ') + 'Z',
          fill
        );
      ly -= 6;
      break;
    case 'Subprocess':
      body += path('M10 0V' + h + 'M' + (w - 10) + ' 0V' + h);
      break;
    case 'Actor':
      body =
        '<g transform="scale(' +
        w / 60 +
        ' ' +
        h / 100 +
        ')"><circle cx="30" cy="14" r="12" fill="' +
        fill +
        '"/>' +
        path('M30 26V56L8 78M30 56L52 78M2 40H58') +
        '</g>';
      ly = h - 3;
      break;
    case 'Lifeline':
      body = rect(w, 32) + '<path stroke-dasharray="6 4" d="M' + lx + ' 32V' + h + '"/>';
      ly = 21;
      break;
    case 'Fragment':
      body = rect() + path('M0 26H' + w * 0.4 + 'l12 -12V0');
      lx = w * 0.2;
      ly = 18;
      break;
    case 'Package':
      body = rect(w * 0.45, 14) + rect(w, h - 14, 0, 0, 14);
      ly += 7;
      break;
    case 'Node':
      body =
        rect(w - 12, h - 12, 0, 0, 12) +
        path('M0 12L12 0H' + w + 'V' + (h - 12) + 'L' + (w - 12) + ' ' + h + 'M' + (w - 12) + ' 12l12 -12');
      break;
    case 'Component':
      body += rect(17, 12, 0, -7, 10) + rect(17, 12, 0, -7, 32);
      break;
    case 'Note':
    case 'Artifact':
    case 'Annotation':
      body = poly([0, 0, w - 15, 0, w, 15, w, h, 0, h].join(' ')) + path('M' + (w - 15) + ' 0v15h15');
      break;
  }
  const lines = label.split('\n');
  if (isClass(k)) {
    const boundary = lines.findIndex((l, j) => j > 0 && l.includes('('));
    const title = k === 'Interface' || k === 'Enumeration' ? '«' + k + '» ' + lines[0] : lines[0];
    body +=
      text(title, lx, 19) +
      path('M0 27H' + w + 'M0 ' + (boundary < 0 ? h * 0.6 : Math.max(48, 15 + boundary * 18)) + 'H' + w);
    lines
      .slice(1)
      .forEach(
        (l, j) =>
          (body += text(l, 8, 44 + j * 18 + (boundary > 0 && j + 1 >= boundary ? 13 : 0), 'start', 13))
      );
  } else lines.forEach((l, j) => (body += text(l, lx, ly + 17 * (j - (lines.length - 1) / 2))));
  return (
    common +
    '<g transform="translate(' +
    s.x +
    ' ' +
    s.y +
    ') rotate(' +
    s.angle +
    ' ' +
    w / 2 +
    ' ' +
    h / 2 +
    ')">' +
    body +
    '</g></g>'
  );
}
export function diagramSVG(scene: Scene, top = 0, height?: number) {
  if (!validScene(scene)) throw new Error('Invalid diagram');
  height ??= sceneHeight(scene.items);
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 ' +
    top +
    ' ' +
    WIDTH +
    ' ' +
    height +
    '" width="' +
    WIDTH +
    '" height="' +
    height +
    '">' +
    scene.items.map((s, i) => renderItem(s, scene.items, i)).join('') +
    '</svg>'
  );
}
