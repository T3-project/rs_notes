#!/usr/bin/env bash
# Runs exclusively in the disposable official Arch container.
set -euo pipefail
pacman -Syu --needed --noconfirm base-devel rust nodejs npm webkit2gtk-4.1 \
  namcap desktop-file-utils
useradd --create-home --user-group builder
cp -R /input /home/builder/build
cd /home/builder/build
chown -R builder:builder .
runuser -u builder -- makepkg --printsrcinfo > .SRCINFO
runuser -u builder -- makepkg --noconfirm
pkg="rs-notes-$1-1-x86_64.pkg.tar.zst"
[[ -s $pkg ]]
pacman -Qip "$pkg"
pacman -Qlp "$pkg"
[[ $(pacman -Qp "$pkg") == "rs-notes $1-1" ]]
runuser -u builder -- namcap PKGBUILD "$pkg"
pacman -U --noconfirm "$pkg"
pacman -Qk rs-notes
desktop-file-validate /usr/share/applications/rs-notes.desktop
grep -Fxq "Name=Notes" /usr/share/applications/rs-notes.desktop
grep -Fxq "StartupWMClass=rs_notes" /usr/share/applications/rs-notes.desktop
test -x /usr/bin/rs_notes
for size in 32 128 256; do
  test -s "/usr/share/icons/hicolor/${size}x${size}/apps/rs-notes.png"
done
ldd /usr/bin/rs_notes | tee /tmp/libraries
if grep -q 'not found' /tmp/libraries; then exit 1; fi
cp "$pkg" /output/
