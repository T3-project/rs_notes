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
