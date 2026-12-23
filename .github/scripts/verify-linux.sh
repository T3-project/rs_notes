#!/usr/bin/env bash
set -euo pipefail
version=${1:?version}
cd "${2:-src-tauri/target/release/bundle}"
debs=(deb/*.deb)
rpms=(rpm/*.rpm)
[[ ${#debs[@]} == 1 && ${#rpms[@]} == 1 ]]
deb=${debs[0]}
rpmfile=${rpms[0]}
[[ -s $deb && -s $rpmfile ]]

dpkg-deb --info "$deb"
dpkg-deb --contents "$deb"
[[ $(dpkg-deb -f "$deb" Package) == rs-notes ]]
[[ $(dpkg-deb -f "$deb" Architecture) == amd64 ]]
[[ $(dpkg-deb -f "$deb" Version) == "$version" ]]
deps=$(dpkg-deb -f "$deb" Depends)
[[ $deps == *libwebkit2gtk-4.1-0* && $deps == *libgtk-3-0* && $deps == *libdbus-1-3* ]]

rpm -qip "$rpmfile"
rpm -qpR "$rpmfile"
rpm -qpl "$rpmfile"
[[ $(rpm -qp --qf '%{NAME} %{VERSION}-%{RELEASE} %{ARCH}' "$rpmfile") == "rs-notes $version-1 x86_64" ]]
requires=$(rpm -qpR "$rpmfile")
for so in libwebkit2gtk-4.1.so.0 libgtk-3.so.0 libdbus-1.so.3; do
  grep -Fxq "$so()(64bit)" <<< "$requires"
done

debfiles=$(dpkg-deb --fsys-tarfile "$deb" | tar tf - | sed -E 's,^\./,,;s,^/,,')
rpmfiles=$(rpm -qpl "$rpmfile" | sed 's,^/,,')
for files in "$debfiles" "$rpmfiles"; do
  grep -Fxq usr/bin/rs_notes <<< "$files"
  grep -Fxq usr/share/applications/rs_notes.desktop <<< "$files"
  grep -Fxq usr/share/icons/hicolor/128x128/apps/rs_notes.png <<< "$files"
done
