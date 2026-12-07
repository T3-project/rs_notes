import type { SaveStatus } from '../types';

/** One writer at a time, latest pending snapshot wins; failed writes stay retryable. */
export class SaveQueue<T> {
  private pending: T | undefined;
  private running: Promise<void> | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private write: (value: T) => Promise<void>, private status: (status: SaveStatus, error?: string) => void, private delay = 350) {}

  schedule(value: T) {
    this.pending = value;
    this.status('saving');
    clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.flush().catch(() => {}); }, this.delay);
  }

  get hasPending() { return this.pending !== undefined || this.running !== null; }

  flush(): Promise<void> {
    clearTimeout(this.timer);
    if (this.running) return this.running;
    if (this.pending === undefined) return Promise.resolve();
    this.running = this.drain().finally(() => { this.running = null; });
    return this.running;
  }

  private async drain() {
    while (this.pending !== undefined) {
      const snapshot = this.pending;
      this.pending = undefined;
      try { await this.write(snapshot); }
      catch (error) {
        if (this.pending === undefined) this.pending = snapshot;
        this.status('error', error instanceof Error ? error.message : String(error));
        throw error;
      }
    }
    this.status('saved');
  }
}
