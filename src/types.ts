import type { JSONContent } from '@tiptap/core';

export interface Folder { id: string; name: string }

export interface Tag { id: string; name: string; color: number; shade?: number }

export interface Note {
  tagIds?: string[];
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
  tags?: Tag[];
  version: 1;
  folders: Folder[];
  notes: Note[];
}

export type View = 'untagged' | `tag:${string}` | 'all' | 'pinned' | 'trash' | `folder:${string}`;
export type SaveStatus = 'saved' | 'saving' | 'error';
