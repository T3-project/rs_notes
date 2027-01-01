import type { JSONContent } from '@tiptap/core';
import type { Filters, SortOrder } from './lib/model';

export interface Folder {
  id: string;
  name: string;
  count?: number;
  description?: string;
}
export interface Tag extends Folder {
  group?: string | null;
  color: number;
  shade?: number;
}
export type TagKind = 'static' | 'dynamic' | 'temporal';
export interface TagGroup {
  key: string;
  kind: TagKind;
  cycle: boolean;
  cycleStartTagId?: string | null;
  countSprints?: boolean;
  order: string[];
}
export interface Deadline {
  dueAt: number;
  mode: 'deadline' | 'countdown';
  finishTag?: string | null;
  completedAt?: number | null;
}
export interface LibraryInfo {
  tagGroups?: TagGroup[];
  folders: Folder[];
  tags: Tag[];
  live: number;
  pinned: number;
  archived: number;
}
export interface Timer { started:number; ended:number|null }
export interface Milestone { id:string; at:number; name:string }
export interface Session extends Timer { tag:string; current:boolean; markers:Milestone[] }
export interface NoteSummary {
  timers?:Record<string,Timer>;
  sprints?:Record<string,number>;
  id: string;
  folderId: string;
  title: string;
  tagIds: string[];
  deadlines?: Record<string, Deadline>;
  preview: string;
  pinned: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  revision: number;
}
export interface NoteDocument extends NoteSummary {
  content: JSONContent;
}
// Templates share the editor and write queue, but never participate in library queries.
export interface EditorDocument extends NoteDocument {
  template?: { customName?: string };
}
export interface NoteEdit {
  tagIds?: string[];
  title?: string;
  content?: () => JSONContent;
}
export interface OpenNote {
  note: NoteDocument;
  dimensions: Record<string, [number, number]>;
}
export type View = 'templates' | 'all' | 'pinned' | 'archive' | `folder:${string}`;
export type SaveStatus = 'saved' | 'saving' | 'error';
export interface NoteQuery {
  view: View;
  sort: SortOrder;
  query: string;
  filters: Filters;
  linksTo?: string;
}
export interface NotePage {
  items: NoteSummary[];
  total: number;
  offset: number;
  index?: number | null;
}
export interface Move {
  id: string;
  from: string;
  token: number;
}
export type BatchOperation =
  | { op: 'move'; ids: string[]; target: string }
  | { op: 'undo'; moves: Move[] }
  | { op: 'pin'; ids: string[]; value: boolean }
  | { op: 'assign'; ids: string[]; deadline?: Deadline; add?: string; remove?: string }
  | { op: 'duplicate' | 'delete' | 'archive' | 'unarchive'; ids: string[] };
