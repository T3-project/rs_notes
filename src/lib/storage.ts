import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Workspace } from '../types';
import { validateWorkspace } from './model';

export const native = isTauri();
export const STORAGE_KEY = 'moc-notes.workspace.v1';
export const PREFERENCES_KEY = 'moc-notes.preferences.v1';

export async function loadWorkspace(): Promise<Workspace | null> {
  if (native) {
    const data: unknown = await invoke('load_workspace');
    return data === null ? null : validateWorkspace(data);
  }
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw === null ? null : validateWorkspace(JSON.parse(raw));
}

export async function saveWorkspace(workspace: Workspace): Promise<void> {
  if (native) return invoke('save_workspace', { workspace });
  saveBrowserSnapshot(workspace);
}

export function saveBrowserSnapshot(workspace: Workspace) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
}

export async function exportFile(name: string, content: string, kind: 'markdown' | 'json'): Promise<boolean> {
  const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/^\.+/, '').slice(0, 100) || 'moc-notes';
  if (native) return (await invoke<string | null>('export_document', { suggestedName: safeName, content, kind })) !== null;
  const blob = new Blob([content], { type: kind === 'json' ? 'application/json;charset=utf-8' : 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.${kind === 'json' ? 'json' : 'md'}`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
