import { invoke, isTauri } from '@tauri-apps/api/core';
import { t } from './i18n';

export const imagePattern = /^[a-f0-9]{64}\.(png|jpg|gif|webp)$/;
const mime = (key: string) => 'image/' + key.split('.')[1].replace('jpg', 'jpeg');
const native = isTauri();

async function webImage(key: string, file?: Blob): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('rs-notes-images', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('assets');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('assets', file ? 'readwrite' : 'readonly');
      const store = tx.objectStore('assets');
      const op = file ? store.put(file, key) : store.get(key);
      tx.oncomplete = () => {
        db.close();
        if (file || op.result) resolve(file || op.result);
        else reject(Error('Missing image'));
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}

export async function saveImage(file: Blob) {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 12 * 1024 * 1024)
    throw Error(t('Use PNG, JPEG, GIF or WebP up to 12 MiB.', 'Chọn PNG, JPEG, GIF hoặc WebP tối đa 12 MiB.'));
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
  } finally {
    URL.revokeObjectURL(url);
  }
  const bytes = await file.arrayBuffer();
  if (native) return invoke<string>('store_image', new Uint8Array(bytes));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const key =
    Array.from(new Uint8Array(digest), (v) => v.toString(16).padStart(2, '0')).join('') +
    '.' +
    file.type.slice(6).replace('jpeg', 'jpg');
  await webImage(key, file);
  return key;
}

export async function loadImage(key: string) {
  if (!imagePattern.test(key)) throw Error('Invalid image');
  return native
    ? new Blob([await invoke<ArrayBuffer>('load_image', { key })], { type: mime(key) })
    : webImage(key);
}

export async function exportImage(key: string) {
  if (native) return invoke('exchange',{request:{op:'image',key}});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await loadImage(key));
  a.download = 'image.' + key.split('.')[1];
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export async function copyImage(key: string) {
  const bitmap = await createImageBitmap(await loadImage(key));
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0);
  bitmap.close();
  const png = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(Error('PNG'))))
  );
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}
