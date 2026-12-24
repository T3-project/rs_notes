"""Publish only validated artifacts. The rolling release also stores Pages history."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

repo = os.environ["GITHUB_REPOSITORY"]
sha = os.environ["GITHUB_SHA"]
version = os.environ["VERSION"]
rolling = os.environ["GITHUB_REF"] == "refs/heads/main"
tag = "rolling" if rolling else "v" + version
out = Path("out")
arch = f"rs-notes-{version.replace('+', '.')}-1-x86_64.pkg.tar.zst"
site = Path("site/x86_64")
signature = re.compile(r"rs-notes-(\d+\.\d+\.\d+\.\d+)-1-x86_64\.pkg\.tar\.zst\.sig")


def gh(*args):
    return subprocess.check_output(["gh", *args], text=True).strip()


def require(condition, message):
    if not condition:
        raise SystemExit(message)


def check_head():
    ref = "main" if rolling else tag
    require(gh("api", f"repos/{repo}/commits/{ref}", "--jq", ".sha") == sha,
            f"Superseded build or moved ref {ref}, refusing publication")


def number(value):
    return tuple(map(int, value.replace("+", ".").split(".")))


def state():
    check_head()
    # A failed API request must never be interpreted as an empty history.
    data = gh("api", "--paginate", f"repos/{repo}/releases?per_page=100",
              "--jq", f'.[] | select(.tag_name == "{tag}") | @json')
    if not data:
        return None
    release = json.loads(data)
    require(rolling and release["prerelease"] and not release["draft"],
            "Existing stable or draft release is protected")
    previous = release["name"].removeprefix("Rolling ")
    require(number(previous) <= number(version), "Rolling version regression")
    return release


def history(release):
    site.mkdir(parents=True)
    (site.parent / "rs-notes.asc").write_bytes((out / "rs-notes.asc").read_bytes())
    names = [a["name"] for a in release["assets"]] if release else []
    signed = sorted((s for s in names if signature.fullmatch(s)),
                    key=lambda s: number(signature.fullmatch(s)[1]), reverse=True)
    # Reuse the exact bytes of a previously published package on retry.
    retry = arch + ".sig" in signed
    if not retry:
        for name in (arch, arch + ".sig"):
            (site / name).write_bytes((out / name).read_bytes())
    for sig in signed[:4 if retry else 3]:
        gh("release", "download", tag, "-D", site, "-p", sig, "-p", sig[:-4])


def publish(release):
    signed = (out / (arch + ".sig")).exists()
    notes = f"Source commit {sha}\n\nBuild version {version}\n\n"
    digest = hashlib.sha256((out / arch).read_bytes()).hexdigest()
    notes += f"Source repository https://github.com/{repo}\n\nArch SHA256 {digest}\n\n"
    notes += "Arch package signed with OpenPGP." if signed else "Unsigned build. Pages unchanged."
    assets = sorted(out.iterdir())
    require((out / "SHA256SUMS").is_file(), "Missing checksums")
    if not release:
        flags = ["--prerelease", "--latest=false", "--target", sha] if rolling else ["--verify-tag"]
        title = "Rolling " + version if rolling else tag
        gh("release", "create", tag, *assets, "--title", title, "--notes", notes, *flags)
        return

    names = {a["name"] for a in release["assets"]}
    if release["name"] == "Rolling " + version and arch + ".sig" in names:
        print("Signed rolling release already published.")
        return
    if release["name"] == "Rolling " + version and arch in names:
        current = next(a for a in release["assets"] if a["name"] == arch)
        require(current["digest"] == "sha256:" + digest, "Rolling binary changed at same version")
        if not signed:
            return
    gh("release", "upload", tag, *assets, "--clobber")
    gh("api", "--method", "PATCH", f"repos/{repo}/git/refs/tags/rolling",
       "-f", "sha=" + sha, "-F", "force=true")
    gh("release", "edit", tag, "--title", "Rolling " + version,
       "--notes", notes, "--prerelease", "--latest=false")
    keep = {p.name for p in assets}
    for name in names:
        if signature.fullmatch(name):
            if not signed or (site / name).exists():
                keep.update([name, name[:-4], "rs-notes.asc"])
    for name in sorted(names - keep):
        if name.endswith((".deb", ".rpm", ".exe", ".pkg.tar.zst", ".pkg.tar.zst.sig")):
            gh("release", "delete-asset", tag, name, "--yes")


if __name__ == "__main__":
    if sys.argv[1] == "history":
        history(state())
    elif sys.argv[1] == "publish":
        publish(state())
    else:
        raise SystemExit("Expected history or publish")
