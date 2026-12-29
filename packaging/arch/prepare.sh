#!/usr/bin/env bash
# Read only tracked build inputs (including the CI-stamped manifests).
set -euo pipefail
dest=${1:?Usage: packaging/arch/prepare.sh OUTPUT_DIRECTORY}
mkdir -p "$dest"
version=$(node -p "require('./package.json').version.replace('+', '.')")
[[ $version =~ ^[0-9]+(\.[0-9]+){2,3}$ ]]
archive="$dest/rs-notes-$version.tar"
git ls-files -z -- package.json package-lock.json '*.config.ts' tsconfig.json \
  src tests/seed.ts src-tauri index.html public .npmrc packaging/PLEIADES-LICENSE packaging/NOTICE packaging/arch/rs-notes.desktop |
  LC_ALL=C sort -z | tar --format=gnu --mtime=@0 --owner=0 --group=0 --numeric-owner \
    --mode=0644 --transform='s,^,rs-notes/,' -cf "$archive" --null -T -
hash=$(sha256sum < "$archive")
sed -e "s/^pkgver=.*/pkgver=$version/" -e "s/^sha256sums=.*/sha256sums=('${hash%% *}')/" \
  packaging/arch/PKGBUILD > "$dest/PKGBUILD"
