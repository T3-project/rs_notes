"""Publish application binaries. T3 Packages signs and distributes Arch packages."""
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


def digest(path):
    with path.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def artifacts():
    files = {}
    for platform, pattern in {"arch": arch, "deb": "*.deb", "rpm": "*.rpm",
                              "windows": "*-setup.exe"}.items():
        candidates = list(out.glob(pattern))
        require(len(candidates) == 1, f"Expected one {platform} package")
        path = candidates[0]
        require(path.is_file() and not path.is_symlink() and path.stat().st_size > 0 and
                re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9._+-]+", path.name), "Invalid artifact")
        files[platform] = {"name": path.name, "sha256": digest(path), "bytes": path.stat().st_size}
    return files


def manifest():
    data = {"schema": 1, "repository": repo, "commit": sha, "version": version,
            "channel": tag if rolling else "stable", "artifacts": artifacts()}
    (out / "release-manifest.json").write_text(json.dumps(data, sort_keys=True, indent=2) + "\n")


def verify_assets(release, expected):
    remote = {a["name"]: a["digest"] for a in release["assets"] if a["state"] == "uploaded"}
    require(all(remote.get(name) == value for name, value in expected.items()),
            "Release assets differ from validated build")


def publish(release):
    files = artifacts()
    expected = {a["name"]: "sha256:" + a["sha256"] for a in files.values()}
    for name in ("release-manifest.json", "SHA256SUMS"):
        expected[name] = "sha256:" + digest(out / name)
    require({p.name for p in out.iterdir()} == expected.keys(), "Unexpected release assets")
    title = "Rolling " + version if rolling else tag
    notes = (f"Source commit {sha}\n\nBuild version {version}\n\n"
             f"Source repository https://github.com/{repo}\n\nArch SHA256 {files['arch']['sha256']}\n\n"
             "For signed Arch rolling packages use https://t3-project.github.io/packages/.\n\n"
             "**Notes dùng thư viện SQLite.** Giữ bản sao kho Markdown cũ trước khi nâng cấp. "
             "Notes không tự chuyển dữ liệu từ kho cũ. Có thể nhập tệp `.md` thành ghi chú mới. "
             f"[Hướng dẫn sao lưu và khôi phục](https://github.com/{repo}/blob/{sha}/docs/RECOVERY.md)")
    assets = sorted(out.iterdir())
    if not release:
        flags = ["--prerelease", "--latest=false", "--target", sha] if rolling else ["--verify-tag"]
        gh("release", "create", tag, *assets, "--title", title, "--notes", notes, *flags)
    elif release["name"] == title:
        verify_assets(release, expected)
        require(release["body"].replace("\r\n", "\n").strip() == notes, "Release metadata mismatch")
        return
    else:
        require(rolling, "Cannot replace stable release")
        gh("release", "upload", tag, *assets, "--clobber")
        check_head()
        gh("api", "--method", "PATCH", f"repos/{repo}/git/refs/tags/rolling",
           "-f", "sha=" + sha, "-F", "force=true")
        gh("release", "edit", tag, "--title", title, "--notes", notes,
           "--prerelease", "--latest=false")
    current = json.loads(gh("api", f"repos/{repo}/releases/tags/{tag}"))
    require(current["name"] == title and current["body"].replace("\r\n", "\n").strip() == notes,
            "Release metadata mismatch")
    verify_assets(current, expected)
    if release:
        names = {a["name"] for a in release["assets"]}
        for name in sorted(names - expected.keys()):
            # Preserve previously signed pairs and the public key for rollback.
            if name.endswith((".deb", ".rpm", "-setup.exe")) or (
                    name.endswith(".pkg.tar.zst") and name + ".sig" not in names):
                gh("release", "delete-asset", tag, name, "--yes")


if __name__ == "__main__":
    if sys.argv[1:] == ["manifest"]:
        manifest()
    elif sys.argv[1:] == ["publish"]:
        publish(state())
    else:
        raise SystemExit("Expected manifest or publish")
