export const APP_ZOOM_LEVELS = [0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5] as const;

export function normalizeZoom(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return APP_ZOOM_LEVELS.reduce<number>((nearest, level) =>
    Math.abs(level - value) < Math.abs(nearest - value) ? level : nearest, 1);
}

export function stepZoom(current: number, direction: -1 | 1): number {
  const index = APP_ZOOM_LEVELS.indexOf(normalizeZoom(current) as typeof APP_ZOOM_LEVELS[number]);
  return APP_ZOOM_LEVELS[Math.max(0, Math.min(APP_ZOOM_LEVELS.length - 1, index + direction))];
}

/** Serializes native calls so a slow old request cannot replace the newest zoom. */
export class AppZoomController {
  private applied = 1;
  private target = 1;
  private running = false;
  private disposed = false;

  constructor(
    private readonly apply: (level: number) => Promise<void>,
    private readonly onApplied: (level: number) => void,
    private readonly onError: (error: unknown) => void,
    private readonly onSettled: () => void = () => {},
  ) {}

  get requested(): number { return this.target; }

  request(level: number): void {
    if (this.disposed) return;
    this.target = normalizeZoom(level);
    if (!this.running) void this.drain();
  }

  dispose(): void { this.disposed = true; }

  private async drain(): Promise<void> {
    this.running = true;
    while (!this.disposed && this.target !== this.applied) {
      const next = this.target;
      try {
        await this.apply(next);
        this.applied = next;
        if (!this.disposed) this.onApplied(next);
      } catch (error) {
        // A newer request still gets its chance; only report failure of the
        // currently requested level and keep the last successful preference.
        if (!this.disposed && this.target === next) {
          this.target = this.applied;
          this.onError(error);
        }
      }
    }
    this.running = false;
    if (!this.disposed) this.onSettled();
  }
}
