#!/usr/bin/env bash
set -euo pipefail
if [[ -z ${ARCH_GPG_PRIVATE_KEY:-} || -z ${ARCH_GPG_PASSPHRASE:-} ]]; then
  echo "::warning::Arch signing unavailable. Skipping Pages."
  exit 0
fi

# Never place secret material in argv, the workspace, or the exported child environment.
set +x
key=$ARCH_GPG_PRIVATE_KEY
passphrase=$ARCH_GPG_PASSPHRASE
unset ARCH_GPG_PRIVATE_KEY ARCH_GPG_PASSPHRASE
umask 077
GNUPGHOME=$(mktemp -d)
export GNUPGHOME
trap 'gpgconf --kill gpg-agent || true; rm -rf "$GNUPGHOME"' EXIT
printf '%s\n' "$key" | gpg --batch --quiet --import
unset key
fingerprint=$(gpg --batch --with-colons --list-secret-keys | awk -F: '
  $1=="sec" { primary=1 }
  primary && $1=="fpr" { print $10; primary=0 }')
[[ $fingerprint == EB2A222EDC43DDBF276A0DAF99BBEA16A5241423 ]] || { echo 'Expected one OpenPGP primary key'; exit 1; }
echo "Signing fingerprint $fingerprint"
pkg="out/rs-notes-${VERSION/+/.}-1-x86_64.pkg.tar.zst"
test -s "$pkg"
printf '%s\n' "$passphrase" | gpg --batch --pinentry-mode loopback --passphrase-fd 0 \
  --local-user "$fingerprint" --detach-sign "$pkg"
unset passphrase
gpg --batch --verify "$pkg.sig" "$pkg"
gpg --batch --armor --export "$fingerprint" > out/rs-notes.asc
echo "signed=true" >> "$GITHUB_OUTPUT"
