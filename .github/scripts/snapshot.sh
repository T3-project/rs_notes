#!/usr/bin/env bash
# Also usable locally with an isolated directory containing signed packages.
set -euo pipefail
cd "${1:?site directory}/x86_64"
version=${2:?expected Arch version}-1
current="rs-notes-$version-x86_64.pkg.tar.zst"
test -s "$current"
GNUPGHOME=$(mktemp -d)
export GNUPGHOME
trap 'rm -rf "$GNUPGHOME"' EXIT
gpg --batch --dearmor --output "$GNUPGHOME/trustedkeys.gpg" ../rs-notes.asc
for pkg in *.pkg.tar.zst; do
  gpgv --keyring "$GNUPGHOME/trustedkeys.gpg" "$pkg.sig" "$pkg"
  read -r name actual < <(pacman -Qp "$pkg")
  [[ $name == rs-notes && $pkg == "rs-notes-$actual-x86_64.pkg.tar.zst" ]]
  if [[ $pkg != "$current" ]]; then
    [[ $(vercmp "$version" "$actual") == 1 ]]
  fi
done

repo-add --include-sigs rs-notes.db.tar.gz "$current"
for kind in db files; do
  file="rs-notes.$kind"
  rm -f "$file"
  cp "$file.tar.gz" "$file"
  [[ -s $file && ! -L $file ]]
  desc=$(bsdtar -xOf "$file" "rs-notes-$version/desc")
  field() { awk -v key="%$1%" '$0 == key {getline; print}' <<< "$desc"; }
  [[ $(field FILENAME) == "$current" && $(field VERSION) == "$version" ]]
  [[ $(field SHA256SUM) == "$(sha256sum < "$current" | cut -d' ' -f1)" ]]
  field PGPSIG | base64 -d | cmp - "$current.sig"
done
bsdtar -xOf rs-notes.files "rs-notes-$version/files" | grep -Fx usr/bin/rs_notes
[[ -z $(find . -type l -print -quit) ]]
