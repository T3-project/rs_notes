import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const source = readFileSync(new URL('../../src-tauri/src/window_chrome.css', import.meta.url), 'utf8')
  .replace(/\/\*[\s\S]*?\*\//g, '');

function declaration(selector: string, property: string): string | undefined {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+');
  const rule = source.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`));
  expect(rule, `Missing GTK rule: ${selector}`).not.toBeNull();
  return rule![1].match(new RegExp(`(?:^|;)\\s*${property}\\s*:\\s*([^;]+)`))?.[1].trim();
}

function shadowGeometry(value: string | undefined): string[] {
  expect(value).toBeDefined();
  expect(value).not.toBe('none');
  // Remove colors before splitting layers, including commas inside rgba().
  // Layer geometry and order must match, while active/backdrop alpha may vary.
  return value!.replace(/rgba?\([^)]*\)|#[\da-f]{3,8}\b|\btransparent\b/gi, '')
    .split(',').map(layer => layer.trim().replace(/\s+/g, ' '));
}

test('focus changes preserve GTK shadow extents and do not animate native frame geometry', () => {
  const active = 'window.moc-notes-csd > decoration';
  const backdrop = 'window.moc-notes-csd:backdrop > decoration';
  const geometry = shadowGeometry(declaration(active, 'box-shadow'));
  expect(geometry.every(layer => /\d/.test(layer))).toBe(true);
  expect(shadowGeometry(declaration(backdrop, 'box-shadow'))).toEqual(geometry);
  expect(declaration(active, 'transition')).toBe('none');
  expect(declaration(backdrop, 'transition') ?? declaration(active, 'transition')).toBe('none');
});
