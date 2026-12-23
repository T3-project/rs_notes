import type { VaultData, VaultIndex } from './vault';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Workspace } from '../types';
import { validateWorkspace } from './model';

export const native = isTauri();
export const STORAGE_KEY = 'moc-notes.workspace.v1';
export const PREFERENCES_KEY = 'moc-notes.preferences.v1';

let current: VaultIndex | null = null;

export async function loadWorkspace(): Promise<Workspace | null> {
  if (native) {
    const { readVault } = await import('./vault');
    const data = await invoke<VaultData>('load_workspace');
    current = readVault(data);
    if (current && (!data.index || JSON.stringify(current.documents) !== JSON.stringify(data.index.documents))) {
      await saveWorkspace(current.workspace);
    }
    return current?.workspace ?? null;
  }
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw === null ? null : validateWorkspace(JSON.parse(raw));
}

export async function saveWorkspace(workspace: Workspace): Promise<void> {
  if (native) {
    const { planVault } = await import('./vault');
    const next = planVault(workspace, current);
    await invoke('save_workspace', { workspace, documents: next.documents });
    current = next;
    return;
  }
  saveBrowserSnapshot(workspace);
}

export function saveBrowserSnapshot(workspace: Workspace) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
}

export async function exportFile(name: string, content: string, kind: 'markdown' | 'json' | 'text'): Promise<boolean> {
  const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/^\.+/, '').slice(0, 100) || 'rs_notes';
  if (native) return (await invoke<string | null>('export_document', { suggestedName: safeName, content, kind })) !== null;
  const blob = new Blob([content], { type: kind === 'json' ? 'application/json;charset=utf-8' : kind === 'text' ? 'text/plain;charset=utf-8' : 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName}.${kind === 'json' ? 'json' : kind === 'text' ? 'txt' : 'md'}`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
