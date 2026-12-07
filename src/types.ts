import type { JSONContent } from '@tiptap/core';

export interface Folder { id: string; name: string }

export interface Note {
  id: string;
  folderId: string;
  title: string;
  content: JSONContent;
  plainText: string;
  createdAt: string;
  updatedAt: string;
  pinned: boolean;
  deletedAt: string | null;
}

export interface Workspace {
  version: 1;
  folders: Folder[];
  notes: Note[];
}

export type View = 'all' | 'pinned' | 'trash' | `folder:${string}`;
export type SaveStatus = 'saved' | 'saving' | 'error';
