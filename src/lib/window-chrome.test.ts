import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

const read = (file: string) => readFileSync(new URL('../../' + file, import.meta.url), 'utf8');

// The active/backdrop geometry itself is tested by the SDK in tests/window-shadow.test.ts.
test('Notes pins the matching native window frame and desktop frontend', () => {
  const lock = JSON.parse(read('package-lock.json'));
  const desktop = lock.packages['node_modules/@pleiades/desktop'];
  expect(desktop.resolved).toBe('https://github.com/T3-project/pleiadesUIKit/releases/download/v'
    + desktop.version + '/pleiades-desktop-' + desktop.version + '.tgz');
  const cargo = read('src-tauri/Cargo.toml');
  const revision = cargo.match(/pleiades-desktop = \{ git = "https:\/\/github.com\/T3-project\/pleiadesUIKit", rev = "([a-f0-9]{40})"/)?.[1];
  expect(revision).toBeDefined();
  expect(cargo).toContain('version = "=' + desktop.version + '"');
  expect(read('src-tauri/Cargo.lock')).toContain('?rev=' + revision + '#' + revision);
  expect(read('src-tauri/src/lib.rs')).toContain('.plugin(pleiades_desktop::with_options(');
});

test('only managed local windows may answer close requests and cannot bypass the save guard', () => {
  const capability = JSON.parse(read('src-tauri/capabilities/default.json'));
  expect(capability.windows).toEqual(['main', 'note-*', 'settings']);
  expect(capability.permissions).toEqual(expect.arrayContaining([
    'pleiades-desktop:allow-close-ready', 'pleiades-desktop:allow-close-response',
    'pleiades-desktop:allow-frame-state', 'core:window:allow-close',
  ]));
  expect(capability.permissions).not.toContain('core:window:allow-destroy');
});
