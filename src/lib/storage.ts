import type { Relocation, VaultData, VaultIndex } from './vault';
import { invoke, isTauri } from '@tauri-apps/api/core';
import type { Workspace } from '../types';
import { t } from './i18n';
import { MAX_SNAPSHOT_BYTES, validateWorkspace, type ChooseHome } from './model';

export const native = isTauri();
export const STORAGE_KEY = 'notes.workspace.v2';
export const PREFERENCES_KEY = 'notes.preferences.v2';

let current: VaultIndex | null = null;

export interface BackupInfo { path: string; bytes: number }

export async function loadWorkspace(onBackup: (backup: BackupInfo) => void, resolve: (item: Relocation) => Promise<string>, choose: ChooseHome, preferences: string): Promise<Workspace | null> {
  if (native) {
    const { readVault, findRelocations, prepareUpgrade } = await import('./vault');
    const data = await invoke<VaultData>('load_workspace');
    await prepareUpgrade(data, choose);
    // Validate Tiptap and prepare reconciliation before allowing any native write.
    const moves = new Map<string,string>();
    const taken = new Set<string>();
    for (const item of findRelocations(data)) {
      const choices = item.choices.filter(path => !taken.has(path));
      if (!choices.length) continue;
      const match = await resolve({ ...item, choices });
      if (match) { moves.set(item.id, match); taken.add(match); }
    }
    const preview = readVault(data, moves);
    if (preview && new TextEncoder().encode(JSON.stringify(preview.workspace)).length > MAX_SNAPSHOT_BYTES) {
      throw new Error(t('Workspace exceeds 64 MiB.', 'Thư viện vượt 64 MiB.'));
    }
    if (data.upgrading && data.index) {
      const retained = new Set(preview.workspace.notes.map(n => n.id));
      if (data.index.workspace.notes.some(n => !retained.has(n.id))) {
        throw Error(t('Missing Markdown files. Restore them before upgrading.', 'Thiếu tệp Markdown. Hãy khôi phục trước khi nâng cấp.'));
      }
    }
    onBackup(await invoke<BackupInfo>('confirm_workspace', { preferences }));
    current = preview;
    if (data.upgrading || !data.index || JSON.stringify(current.documents) !== JSON.stringify(data.index.documents)) {
      await saveWorkspace(current.workspace);
    }
    await invoke('save_preferences', { preferences });
    await invoke('finish_open');
    return current?.workspace ?? null;
  }
  const raw = localStorage.getItem(STORAGE_KEY);
  return raw === null ? null : validateWorkspace(JSON.parse(raw));
}

export async function saveWorkspace(workspace: Workspace): Promise<void> {
  await persist(workspace);
}

// A false result means the workspace was committed but the directory
// could not be safely removed. Never replay an acknowledged deletion.
export async function persist(workspace: Workspace, removeFolderId?: string): Promise<boolean> {
  if (native) {
    const { planVault } = await import('./vault');
    const next = planVault(workspace, current);
    const base = current?.workspace;
    // Compare against the last acknowledged snapshot, never the last keystroke.
    let removed = true;
    if (!removeFolderId && base && workspace !== base && base.tags === workspace.tags && base.folders === workspace.folders &&
        workspace.notes.length === base.notes.length &&
        workspace.notes.every((note, i) => note.id === base.notes[i].id)) {
      const notes = workspace.notes.filter((note, i) => note !== base.notes[i]);
      const ids = new Set(notes.map(note => note.id));
      await invoke('save_changes', { notes, documents: next.documents.filter(doc => ids.has(doc.id)) });
    } else {
      removed = await invoke<boolean>('save_workspace', { workspace, documents: next.documents, removeFolderId });
    }
    current = next;
    return removed;
  }
  saveBrowserSnapshot(workspace);
  return true;
}

export function saveBrowserSnapshot(workspace: Workspace) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(workspace));
}

export async function exportFile(name: string, content: string, kind: 'markdown' | 'json' | 'text'): Promise<boolean> {
  const safeName = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').replace(/^\.+/, '').slice(0, 100) || 'Notes';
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
