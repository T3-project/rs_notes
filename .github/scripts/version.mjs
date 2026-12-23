import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';

// Run in a disposable checkout. Keep the full SemVer string, including numeric
// metadata (npm version may normalize it away).
const read = path => readFileSync(path, 'utf8');
const [mode = 'check', value] = process.argv.slice(2);
const pkg = JSON.parse(read('package.json'));
const base = pkg.version;
assert.match(base, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert(base.split('.').every(n => Number(n) <= 65535), 'Windows version component overflow');
const lock = JSON.parse(read('package-lock.json'));
const tauri = JSON.parse(read('src-tauri/tauri.conf.json'));
const manifest = read('src-tauri/Cargo.toml');
const cargoLock = read('src-tauri/Cargo.lock');
const entry = /(^name = "rs_notes"\r?\nversion = ")([^"]+)"/m;
for (const value of [lock.version, lock.packages[''].version, tauri.version,
  manifest.match(entry)?.[2], cargoLock.match(entry)?.[2]]) {
  assert(value, 'Missing project version');
  if (mode !== 'sync') assert.equal(value, base, 'Version mismatch with package.json');
}

let version = base;
if (mode === 'rolling') {
  assert.match(value, /^[1-9]\d{0,4}$/);
  assert(Number(value) <= 65535, 'Windows build number overflow');
  version += '+' + value;
} else if (mode === 'stable') {
  assert.equal(value, 'v' + base, 'Stable tag must match package.json exactly');
} else {
  assert(['check', 'sync'].includes(mode));
}

if (mode === 'rolling' || mode === 'sync') {
  pkg.version = lock.version = lock.packages[''].version = tauri.version = version;
  for (const [path, data] of Object.entries({
    'package.json': pkg, 'package-lock.json': lock, 'src-tauri/tauri.conf.json': tauri,
  })) writeFileSync(path, JSON.stringify(data, null, 2) + '\n');
  for (const [path, data] of [['Cargo.toml', manifest], ['Cargo.lock', cargoLock]]) {
    writeFileSync('src-tauri/' + path, data.replace(entry, (_, prefix) => prefix + version + '"'));
  }
}
console.log(version);
