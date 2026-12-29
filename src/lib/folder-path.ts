import { t } from './i18n';

export function segment(name: string) {
  const clean = name.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim().replace(/^\.+|[. ]+$/g, '');
  const stem = Array.from(clean).slice(0, 60).join('').trim().replace(/\.+$/, '') || t('New note', 'Ghi chú mới');
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(stem) ? '_' + stem : stem;
}

export function validFolderName(name: string) {
  const parts = name.split('/');
  return name.length <= 120 && parts.length <= 32 && parts.every(part =>
    part.length > 0 && part === part.trim() && !part.startsWith('.') && !part.endsWith('.') &&
    !/[<>:"\\|?*\u0000-\u001f\u007f-\u009f]/.test(part) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(part));
}

export function directory(name: string) {
  return name.split('/').map(segment).join('/');
}

export function folderNameKey(name: string) {
  return name.normalize('NFC').trim().toLocaleLowerCase('vi');
}

export function directoryKey(name: string) {
  return folderNameKey(directory(name));
}
