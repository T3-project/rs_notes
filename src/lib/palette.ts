import type { Tag } from '../types';
import { t } from './i18n';

export const palette = [
  ['#a92239', '#ff9b99', 'Red', 'Đỏ'],
  ['#9c4708', '#ffb479', 'Orange', 'Cam'],
  ['#785900', '#f5d46d', 'Yellow', 'Vàng'],
  ['#18683e', '#8dd99d', 'Green', 'Lục'],
  ['#006867', '#77d9d6', 'Teal', 'Ngọc'],
  ['#1858aa', '#91bdff', 'Blue', 'Lam'],
  ['#6739b6', '#c2a5ff', 'Violet', 'Tím'],
  ['#a12975', '#ff9cce', 'Pink', 'Hồng'],
] as const;
export const colorName = (i: number) => t(palette[i][2], palette[i][3]);
export const tone = (i: number) =>
  palette[i] ? `light-dark(${palette[i][0]}, ${palette[i][1]})` : 'currentColor';

// Tags keep the existing SQLite codes. The first eight are also used by
// editor marks, so extended shades store a basic color for older readers.
function swatch(code: number, light: string, dark: string, en: string, vi: string, color = code) {
  return {
    code,
    value: { color, shade: code < 8 ? undefined : code },
    tone: `light-dark(${light}, ${dark})`,
    name: () => t(en, vi),
  };
}

export const tagPalette = [
  swatch(8,  '#eb6570', '#ffb5ba', 'Light Red', 'Đỏ nhạt', 0),
  swatch(11, '#ef8944', '#ffc399', 'Light Orange', 'Cam nhạt', 1),
  swatch(13, '#d9af23', '#ffe590', 'Light Yellow', 'Vàng nhạt', 2),
  swatch(15, '#48b47d', '#9ce5bc', 'Light Green', 'Xanh lá nhạt', 3),
  swatch(16, '#629ff2', '#afcfff', 'Light Blue', 'Xanh dương nhạt', 5),
  swatch(19, '#ac85ed', '#d9bdff', 'Light Purple', 'Tím nhạt', 6),
  swatch(21, '#989da8', '#d3d6df', 'Light Gray', 'Xám nhạt', 5),

  swatch(0,  '#d32f40', '#ff747e', 'Red', 'Đỏ'),
  swatch(1,  '#cf5a0b', '#ff974d', 'Orange', 'Cam'),
  swatch(2,  '#b98900', '#f6c935', 'Yellow', 'Vàng'),
  swatch(3,  '#18864f', '#56cd8d', 'Green', 'Xanh lá'),
  swatch(5,  '#266bd8', '#70a9ff', 'Blue', 'Xanh dương'),
  swatch(6,  '#8347d6', '#b38aff', 'Purple', 'Tím'),
  swatch(22, '#686e7b', '#a9afbd', 'Gray', 'Xám', 5),

  swatch(9,  '#941c32', '#e64957', 'Dark Red', 'Đỏ đậm', 0),
  swatch(10, '#943b06', '#e66c1b', 'Dark Orange', 'Cam đậm', 1),
  swatch(12, '#805e00', '#c4990b', 'Dark Yellow', 'Vàng đậm', 2),
  swatch(14, '#105b36', '#279b61', 'Dark Green', 'Xanh lá đậm', 3),
  swatch(17, '#184795', '#4580e0', 'Dark Blue', 'Xanh dương đậm', 5),
  swatch(18, '#56279a', '#935dee', 'Dark Purple', 'Tím đậm', 6),
  swatch(23, '#424752', '#7b8291', 'Dark Gray', 'Xám đậm', 5),
];

const byCode = new Map(tagPalette.map((entry) => [entry.code, entry]));
export const defaultTagColor = (index: number) => tagPalette[(index + 7) % tagPalette.length].value;

export function tagSwatch({ color, shade }: Pick<Tag, 'color' | 'shade'>) {
  // Match legacy teal, pink, rose and brown without rewriting saved tags.
  const code = shade ?? color;
  if (code === 4) return byCode.get(3)!;
  if (code === 7 || code === 20) return byCode.get(8)!;
  if (code === 21 && color === 1) return byCode.get(10)!;
  return byCode.get(code) ?? byCode.get(22)!;
}
