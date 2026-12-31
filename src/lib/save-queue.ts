import type { EditorDocument, NoteEdit, SaveStatus } from '../types';

// Keep immutable ProseMirror snapshots until a write commits, even on failure.
export class SaveQueue {
  private dirty = new Map<string, { note: EditorDocument; edit: NoteEdit }>();
  private timer?: ReturnType<typeof setTimeout>;
  private limit?: ReturnType<typeof setTimeout>;
  private running?: Promise<void>;
  composing = false;
  dragging = false;
  constructor(
    private write: (note: EditorDocument) => Promise<number>,
    private status: (state: SaveStatus, error?: string) => void,
    private saved: (note: EditorDocument) => void
  ) {}
  edit(note: EditorDocument, patch: NoteEdit) {
    const prev = this.dirty.get(note.id);
    this.dirty.set(note.id, {
      note: { ...(prev?.note ?? note), updatedAt: new Date().toISOString() },
      edit: { ...prev?.edit, ...patch },
    });
    this.status('saving');
    this.schedule();
  }
  schedule() {
    if (!this.dirty.size) return;
    clearTimeout(this.timer);
    const save = () => void this.flush().catch(() => {});
    this.timer = setTimeout(save, 350);
    this.limit ??= setTimeout(save, 5000);
  }
  private clear() {
    clearTimeout(this.timer);
    clearTimeout(this.limit);
    this.limit = undefined;
  }
  async flush(): Promise<void> {
    if (this.composing || this.dragging) throw Error('Editing in progress');
    this.clear();
    if (this.running) {
      await this.running;
      if (this.dirty.size) await this.flush();
      return;
    }
    if (!this.dirty.size) return;
    this.running = this.commit();
    try {
      await this.running;
    } finally {
      this.running = undefined;
    }
  }
  private async commit() {
    try {
      for (const [id, snapshot] of this.dirty) {
        if (this.composing || this.dragging) break;
        const { note, edit } = snapshot;
        const data = { ...note, tagIds: edit.tagIds ?? note.tagIds, title: edit.title ?? note.title, content: edit.content?.() ?? note.content };
        data.revision = await this.write({ ...data });
        const latest = this.dirty.get(id);
        if (latest === snapshot) this.dirty.delete(id);
        else if (latest) latest.note.revision = data.revision;
        this.saved(data);
      }
      if (!this.dirty.size) this.status('saved');
    } catch (err) {
      this.status('error', String(err));
      throw err;
    }
  }
  get pending() {
    return this.dirty.size > 0;
  }
}
