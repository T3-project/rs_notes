import type { VaultData, VaultIndex } from './vault';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Workspace } from '../types';
import { t } from './i18n';
import { MAX_SNAPSHOT_BYTES, validateWorkspace } from './model';

export const native = isTauri();
export const STORAGE_KEY = 'moc-notes.workspace.v1';
export const PREFERENCES_KEY = 'moc-notes.preferences.v1';

let current: VaultIndex | null = null;

export interface BackupInfo { path: string; bytes: number }

export async function loadWorkspace(onBackup: (backup: BackupInfo) => void): Promise<Workspace | null> {
  if (native) {
    const { readVault } = await import('./vault');
    const data = await invoke<VaultData>('load_workspace');
    // Validate Tiptap and prepare reconciliation before allowing any native write.
    const preview = readVault(data);
    if (preview && new TextEncoder().encode(JSON.stringify(preview.workspace)).length > MAX_SNAPSHOT_BYTES) {
      throw new Error(t('Workspace exceeds 64 MiB.', 'Thư viện vượt 64 MiB.'));
    }
    const preferences = JSON.stringify({
      [PREFERENCES_KEY]: localStorage.getItem(PREFERENCES_KEY),
      'rs_notes.language': localStorage.getItem('rs_notes.language'),
    });
    onBackup(await invoke<BackupInfo>('confirm_workspace', { preferences }));
    current = preview;
    if (current && (!data.index || JSON.stringify(current.documents) !== JSON.stringify(data.index.documents))) {
      await saveWorkspace(current.workspace);
    }
    await invoke('finish_open');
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
