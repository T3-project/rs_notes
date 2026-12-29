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

// Keep the original eight codes for marks and older readers. Extra
// swatches carry a separate shade and a visually close legacy color.
export const tagPalette = [
  ...palette,
  ['#be1349','#ff8db4','Ruby','Ruby'],
  ['#842343','#ff98aa','Wine','Đỏ rượu'],
  ['#a54330','#ffa490','Terracotta','Cam đất'],
  ['#925500','#ffc66e','Amber','Hổ phách'],
  ['#806100','#dfcd73','Mustard','Vàng mù tạt'],
  ['#586500','#d0df6c','Lime','Vàng chanh'],
  ['#00704a','#6cdda8','Emerald','Ngọc lục bảo'],
  ['#007460','#9ae5cf','Mint','Bạc hà'],
  ['#126686','#86d4fc','Sky','Xanh da trời'],
  ['#0a6081','#64d9ee','Cyan','Xanh lơ'],
  ['#4137a3','#a9a7ff','Indigo','Chàm'],
  ['#745299','#d4bbff','Lavender','Oải hương'],
  ['#b53064','#ff97bf','Rose','Hồng đậm'],
  ['#7b4936','#dbb4a1','Brown','Nâu'],
  ['#55555d','#c4c4cf','Gray','Xám'],
  ['#455d75','#a8bdd2','Slate','Xám xanh'],
] as const;
const fallback = [0,0,1,1,2,2,3,4,5,4,6,6,7,1,5,5];
export function tagColor(index: number) {
  return index < palette.length ? {color:index, shade:undefined} : {color:fallback[index-palette.length],shade:index};
}
export const tagColorName = (index: number) => t(tagPalette[index][2],tagPalette[index][3]);
export function tagTone(index: number) {
  const color = tagPalette[index];
  return color ? 'light-dark(' + color[0] + ', ' + color[1] + ')' : 'currentColor';
}
