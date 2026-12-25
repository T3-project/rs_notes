import { describe, expect, it } from 'vitest';
import { normalizeZoom, stepZoom } from '@pleiades/desktop';

describe('app zoom', () => {
  it('normalizes stored preferences and clamps the selectable levels', () => {
    expect([undefined, '1.25', NaN, Infinity, null].map(normalizeZoom)).toEqual([1, 1, 1, 1, 1]);
    expect(normalizeZoom(-4)).toBe(0.75);
    expect(normalizeZoom(10)).toBe(1.5);
    expect(normalizeZoom(1.24)).toBe(1.25);
    expect(stepZoom(0.75, -1)).toBe(0.75);
    expect(stepZoom(1.5, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBe(0.9);
  });
});
