// Keep exactly one URL per visible asset. A request already sent to Tauri can
// finish after a note switch, but must not retain a detached node or its bytes.
type Listener = (url?: string) => void;
type Entry = { listeners: Set<Listener>; url?: string; loading?: boolean; failed?: boolean };

export class VisibleImages {
  private readonly assets = new Map<string, Entry>();
  private readonly waiting = new Set<string>();
  private running = 0;

  constructor(private readonly read: (key: string) => Promise<Blob>) {}

  watch(key: string, listener: Listener) {
    let entry = this.assets.get(key);
    if (!entry) {
      entry = { listeners: new Set() };
      this.assets.set(key, entry);
      this.waiting.add(key);
    }
    entry.listeners.add(listener);
    if (entry.url || entry.failed) listener(entry.url);
    this.pump();
    return () => {
      if (!entry.listeners.delete(listener) || entry.listeners.size) return;
      this.waiting.delete(key);
      if (entry.url) URL.revokeObjectURL(entry.url);
      if (!entry.loading) this.assets.delete(key);
    };
  }

  private pump() {
    // Limit simultaneous BLOB transfers when scrolling through image-heavy notes.
    while (this.running < 2 && this.waiting.size) {
      const key = this.waiting.values().next().value!;
      this.waiting.delete(key);
      void this.load(key, this.assets.get(key)!);
    }
  }

  private async load(key: string, entry: Entry) {
    this.running++;
    entry.loading = true;
    try {
      const blob = await this.read(key);
      if (entry.listeners.size) entry.url = URL.createObjectURL(blob);
    } catch {
      entry.failed = true;
    } finally {
      this.running--;
      entry.loading = false;
      if (!entry.listeners.size) this.assets.delete(key);
      this.pump();
    }
    for (const listener of entry.listeners) listener(entry.url);
  }
}
