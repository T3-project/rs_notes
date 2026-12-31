import {
  AlignHorizontalJustifyCenter,
  ArrowLeftRight,
  BoxSelect,
  Check,
  ClipboardPaste,
  Copy,
  CopyPlus,
  Diamond,
  Circle,
  Expand,
  Group,
  Layers,
  Minimize,
  MoveUpRight,
  Paintbrush,
  Pencil,
  Plus,
  Redo2,
  Route,
  Scissors,
  Shapes,
  Square,
  Trash2,
  Type,
  Undo2,
  Ungroup,
  Workflow,
} from 'lucide-react';
import { t } from '../lib/i18n';
import { heads, palette, relations, type Shape } from '../lib/diagram';
import type { Action } from './ActionMenu';

const names: Record<string, string> = {
  Rectangle: 'Chữ nhật',
  Rounded: 'Bo góc',
  Ellipse: 'Elip',
  Triangle: 'Tam giác',
  Diamond: 'Hình thoi',
  Hexagon: 'Lục giác',
  Pentagon: 'Ngũ giác',
  Star: 'Ngôi sao',
  Cloud: 'Đám mây',
  Cylinder: 'Hình trụ',
  Text: 'Nhãn chữ',
  Terminator: 'Bắt đầu / Kết thúc',
  Process: 'Xử lý',
  Decision: 'Quyết định',
  InputOutput: 'Nhập / Xuất',
  Document: 'Tài liệu',
  MultipleDocuments: 'Nhiều tài liệu',
  Database: 'Cơ sở dữ liệu',
  Subprocess: 'Quy trình con',
  ManualInput: 'Nhập tay',
  Preparation: 'Chuẩn bị',
  Delay: 'Chờ',
  Connector: 'Điểm nối',
  OffPage: 'Sang trang',
  Annotation: 'Chú thích',
  none: 'Không',
  open: 'Mũi tên mở',
  arrow: 'Mũi tên đặc',
  triangle: 'Tam giác rỗng',
  circle: 'Tròn rỗng',
  dot: 'Tròn đặc',
  diamond: 'Thoi rỗng',
  filledDiamond: 'Thoi đặc',
};
export const shapeName = (kind: string) => t(kind.replace(/([a-z])([A-Z])/g, '$1 $2'), names[kind] || kind);

export const layerLabels = () => ({
  top: t('Bring to front', 'Lên trên cùng'),
  up: t('Bring forward', 'Lên một lớp'),
  down: t('Send backward', 'Xuống một lớp'),
  bottom: t('Send to back', 'Xuống dưới cùng'),
});
export const alignmentLabels = () => ({
  xmin: t('Left', 'Trái'),
  xmid: t('Center', 'Căn giữa'),
  xmax: t('Right', 'Phải'),
  ymin: t('Top', 'Trên'),
  ymid: t('Middle', 'Giữa dọc'),
  ymax: t('Bottom', 'Dưới'),
  xspace: t('Distribute horizontally', 'Dàn đều ngang'),
  yspace: t('Distribute vertically', 'Dàn đều dọc'),
});

function kinds(choose: (kind: string) => void, current?: string): Action[] {
  const entry = (kind: string): Action => ({
    label: shapeName(kind),
    checked: current === kind,
    run: () => choose(kind),
  });
  const categories = { General: t('General', 'Cơ bản'), Flowchart: t('Flowchart', 'Lưu đồ'), UML: 'UML' };
  return [
    { ...entry('Rectangle'), icon: Square },
    { ...entry('Rounded'), icon: Square },
    { ...entry('Diamond'), icon: Diamond },
    { ...entry('Ellipse'), icon: Circle },
    ...Object.entries(palette).map(([category, shapes], i) => ({
      label: categories[category as keyof typeof categories],
      group: i === 0,
      children: shapes.filter((k) => !Object.hasOwn(relations, k)).map(entry),
    })),
  ];
}

interface Commands {
  insert: (kind: string) => void;
  follow: (kind: string) => void;
  connect: () => void;
  edit: () => void;
  style: () => void;
  patch: (value: Partial<Shape>) => void;
  bend: () => void;
  layer: (key: string) => void;
  align: (key: string) => void;
  copy: () => void;
  paste?: () => void;
  duplicate: () => void;
  remove: () => void;
  selectAll?: () => void;
  undo?: () => void;
  redo?: () => void;
  expand: () => void;
  done: () => void;
}

function styleActions(selection: Shape[], cmd: Commands): Action[] {
  const colors = [
    [t('Violet', 'Tím'), '#55458c', '#f1eefe'],
    [t('Blue', 'Xanh dương'), '#215da1', '#e3f0ff'],
    [t('Green', 'Xanh lá'), '#176b52', '#dcf8eb'],
    [t('Orange', 'Cam'), '#ac4c13', '#fff0d8'],
    [t('Red', 'Đỏ'), '#aa3a46', '#ffe5ea'],
    [t('Gray', 'Xám'), '#535960', '#edf0f3'],
  ];
  const canFill = selection.some((o) => !o.a && o.kind !== 'Text');
  const options: Action[] = colors.map(([label, color, fill]) => ({
    label,
    color: canFill ? 'linear-gradient(135deg,' + color + ' 50%,' + fill + ' 50%)' : color,
    checked: selection.every((o) => o.color === color && (!canFill || o.fill === fill)),
    run: () => cmd.patch(canFill ? { color, fill } : { color }),
  }));
  if (canFill)
    options.push({
      label: t('Transparent fill', 'Nền trong suốt'),
      checked: selection.every((o) => o.fill === 'none'),
      run: () => cmd.patch({ fill: 'none' }),
    });
  return [
    ...options,
    {
      label: t('Stroke width', 'Độ dày'),
      group: true,
      children: [1, 2, 3, 4, 6, 8, 10].map((line) => ({
        label: line + ' px',
        checked: selection.every((o) => o.line === line),
        run: () => cmd.patch({ line }),
      })),
    },
    {
      label: t('Line style', 'Kiểu nét'),
      children: (['solid', 'dash', 'dot'] as const).map((dash, i) => ({
        label: [t('Solid', 'Liền'), t('Dashed', 'Đứt'), t('Dotted', 'Chấm')][i],
        checked: selection.every((o) => o.dash === dash),
        run: () => cmd.patch({ dash }),
      })),
    },
    { label: t('Customize…', 'Tùy chỉnh…'), icon: Paintbrush, run: cmd.style },
  ];
}

export function diagramActions(chosen: Shape[], cmd: Commands, large: boolean, bendIndex?: number): Action[] {
  const [first] = chosen;
  const single = chosen.length === 1;
  if (!first)
    return [
      { label: t('Insert shape', 'Chèn hình'), icon: Shapes, children: kinds(cmd.insert) },
      { label: t('Insert text', 'Chèn chữ'), icon: Type, run: () => cmd.insert('Text') },
      { label: t('Start connector here', 'Nối từ đây'), icon: MoveUpRight, run: cmd.connect },
      {
        label: t('Paste here', 'Dán tại đây'),
        icon: ClipboardPaste,
        group: true,
        disabled: !cmd.paste,
        run: cmd.paste,
      },
      {
        label: t('Select all', 'Chọn tất cả'),
        icon: BoxSelect,
        shortcut: 'Ctrl+A',
        disabled: !cmd.selectAll,
        run: cmd.selectAll,
      },
      {
        label: t('Undo', 'Hoàn tác'),
        icon: Undo2,
        group: true,
        shortcut: 'Ctrl+Z',
        disabled: !cmd.undo,
        run: cmd.undo,
      },
      { label: t('Redo', 'Làm lại'), icon: Redo2, shortcut: 'Ctrl+Y', disabled: !cmd.redo, run: cmd.redo },
      {
        label: large ? t('Collapse diagram', 'Thu nhỏ sơ đồ') : t('Expand diagram', 'Phóng to sơ đồ'),
        icon: large ? Minimize : Expand,
        group: true,
        run: cmd.expand,
      },
      { label: t('Done', 'Xong'), icon: Check, shortcut: 'Esc', run: cmd.done },
    ];
  const actions: Action[] = [];
  if (single) {
    actions.push({ label: t('Edit label', 'Sửa nhãn'), icon: Pencil, shortcut: 'Enter', run: cmd.edit });
    if (!first.a) {
      actions.push(
        { label: t('Connect to…', 'Nối đến…'), icon: MoveUpRight, run: cmd.connect },
        {
          label: t('Add connected shape', 'Thêm hình nối tiếp'),
          icon: Workflow,
          children: kinds(cmd.follow),
        },
        {
          label: t('Change shape', 'Đổi hình'),
          icon: Shapes,
          children: kinds((kind) => cmd.patch({ kind }), first.kind),
        }
      );
    } else {
      if (!first.b?.target)
        actions.push({
          label: t('Add shape at end', 'Gắn hình vào cuối'),
          icon: Workflow,
          children: kinds(cmd.follow),
        });
      const headOptions = (key: 'start' | 'end') =>
        heads.map((head) => ({
          label: shapeName(head),
          checked: first[key] === head,
          run: () => cmd.patch({ [key]: head }),
        }));
      actions.push(
        {
          label: t('Reverse arrow', 'Đảo chiều mũi tên'),
          icon: ArrowLeftRight,
          disabled: first.start === first.end,
          run: () => cmd.patch({ start: first.end, end: first.start }),
        },
        {
          label: t('Routing', 'Kiểu nối'),
          icon: Route,
          children: (['straight', 'elbow', 'curve'] as const).map((route, i) => ({
            label: [t('Straight', 'Thẳng'), t('Elbow', 'Gấp khúc'), t('Curve', 'Cong')][i],
            checked: first.route === route,
            run: () => cmd.patch({ route, via: [] }),
          })),
        },
        {
          label: t('Arrowheads', 'Đầu mũi tên'),
          icon: MoveUpRight,
          children: [
            { label: t('Start', 'Đầu'), children: headOptions('start') },
            { label: t('End', 'Cuối'), children: headOptions('end') },
          ],
        },
        bendIndex !== undefined && first.via?.[bendIndex]
          ? {
              label: t('Remove bend', 'Bỏ điểm uốn'),
              icon: Trash2,
              run: () => cmd.patch({ via: first.via!.filter((_, i) => i !== bendIndex) }),
            }
          : {
              label: t('Add bend here', 'Thêm điểm uốn tại đây'),
              icon: Plus,
              disabled: (first.via?.length ?? 0) >= 500,
              run: cmd.bend,
            }
      );
      if (first.via?.length)
        actions.push({ label: t('Reset route', 'Tự tìm đường'), run: () => cmd.patch({ via: [] }) });
    }
  } else {
    const grouped = !!first.group && chosen.every((s) => s.group === first.group);
    if (!grouped)
      actions.push({
        label: t('Group', 'Gom nhóm'),
        icon: Group,
        shortcut: 'Ctrl+G',
        run: () => cmd.patch({ group: crypto.randomUUID() }),
      });
    if (chosen.some((s) => s.group))
      actions.push({
        label: t('Ungroup', 'Tách nhóm'),
        icon: Ungroup,
        shortcut: 'Ctrl+Shift+G',
        run: () => cmd.patch({ group: undefined }),
      });
    const count = chosen.filter((s) => !s.a).length;
    if (count >= 2)
      actions.push({
        label: t('Align and distribute', 'Căn và dàn đều'),
        icon: AlignHorizontalJustifyCenter,
        children: Object.entries(alignmentLabels()).map(([k, label]) => ({
          label,
          disabled: k.endsWith('space') && count < 3,
          run: () => cmd.align(k),
        })),
      });
  }
  actions.push(
    { label: t('Style', 'Kiểu dáng'), icon: Paintbrush, group: true, children: styleActions(chosen, cmd) },
    {
      label: t('Layer order', 'Thứ tự lớp'),
      icon: Layers,
      children: Object.entries(layerLabels()).map(([k, label]) => ({ label, run: () => cmd.layer(k) })),
    },
    {
      label: t('Cut', 'Cắt'),
      icon: Scissors,
      group: true,
      shortcut: 'Ctrl+X',
      run: () => {
        cmd.copy();
        cmd.remove();
      },
    },
    { label: t('Copy', 'Sao chép'), icon: Copy, shortcut: 'Ctrl+C', run: cmd.copy },
    { label: t('Duplicate', 'Nhân bản'), icon: CopyPlus, shortcut: 'Ctrl+D', run: cmd.duplicate },
    { label: t('Delete', 'Xóa'), icon: Trash2, danger: true, shortcut: 'Del', run: cmd.remove }
  );
  return actions;
}
