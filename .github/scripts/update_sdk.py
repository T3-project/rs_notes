"""Resolve one immutable Balanced SDK and verify the bytes locked by npm."""
import base64
import hashlib
import io
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import tempfile
import tomllib

SDK = "T3-project/pleiadesUIKit"
SDK_ID = 1488792601
BOT = "github-actions[bot]"
RELEASE = re.compile(r"v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)")
MODULES = {"theme", "desktop", "ui", "design", "editor"}


def require(value, message):
    if not value:
        raise ValueError(message)


def gh(path, *flags):
    return subprocess.check_output(["gh", "api", "repos/" + SDK + path, *flags], timeout=90)


def api(path):
    return json.loads(gh(path))


def download(release, name):
    asset, = [item for item in release["assets"] if item["name"] == name]
    require(asset["state"] == "uploaded" and asset["uploader"]["login"] == BOT and
            0 < asset["size"] <= 64 * 1024**2 and type(asset["id"]) is int, "Invalid SDK asset")
    data = gh("/releases/assets/" + str(asset["id"]), "-H", "Accept: application/octet-stream")
    require(len(data) == asset["size"] and "sha256:" + hashlib.sha256(data).hexdigest() == asset["digest"],
            "Unexpected SDK asset digest")
    return data


def latest():
    repo = api("")
    require(repo["id"] == SDK_ID and repo["full_name"] == SDK and not repo["private"], "SDK source mismatch")
    release = api("/releases/latest")
    tag = release["tag_name"]
    require(RELEASE.fullmatch(tag) and not release["prerelease"] and not release["draft"] and
            release["author"]["login"] == BOT, "Untrusted SDK release")
    manifest = json.loads(download(release, "release-manifest.json"))
    commit = api("/commits/" + tag)
    require(manifest["schema"] == 1 and manifest["tier"] == "balanced" and
            manifest["version"] == tag[1:] and manifest["commit"] == commit["sha"] and
            manifest["source"] == commit["parents"][0]["sha"], "SDK manifest mismatch")
    runs = api("/actions/workflows/release.yml/runs?branch=main&event=push&head_sha=" + manifest["source"])
    require(any(run["head_repository"]["id"] == SDK_ID and run["head_sha"] == manifest["source"]
                and run["conclusion"] == "success" and run["path"] == ".github/workflows/release.yml"
                for run in runs["workflow_runs"]), "SDK release workflow has not succeeded")
    return release, manifest


def verified_module(release, manifest, module):
    require(module in MODULES, "Unknown SDK package")
    name = "@pleiades/" + module
    version = manifest["version"]
    file = f"pleiades-{module}-{version}.tgz"
    data = download(release, file)
    item = manifest["artifacts"][name]
    require(item["name"] == file and item["sha256"] == hashlib.sha256(data).hexdigest()
            and item["bytes"] == len(data), "SDK manifest contains wrong digest")
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        meta = json.load(archive.extractfile("package/package.json"))
        require(meta["name"] == name and meta["version"] == version and
                meta["license"] == "Apache-2.0" and not meta.get("scripts"), "Unexpected package metadata")
        license_text = archive.extractfile("package/dist/LICENSE").read()
    url = f"https://github.com/{SDK}/releases/download/v{version}/{file}"
    integrity = "sha512-" + base64.b64encode(hashlib.sha512(data).digest()).decode()
    return url, integrity, license_text


def number(version):
    match = RELEASE.fullmatch("v" + version)
    require(match, "Expected a stable SDK version")
    return tuple(map(int, match.groups()))


def update_native(release, manifest, current):
    """Pin Rust to the exact commit attested by the packaged crate."""
    version, commit = manifest["version"], manifest["commit"]
    require(re.fullmatch(r"[0-9a-f]{40}", commit), "Unexpected SDK revision")
    name = f"pleiades-desktop-{version}"
    asset = manifest["artifacts"]["pleiades-desktop"]
    require(asset["name"] == name + ".crate", "Unexpected crate name")
    data = download(release, asset["name"])
    require(len(data) == asset["bytes"] and hashlib.sha256(data).hexdigest() == asset["sha256"],
            "Crate digest mismatch")
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        source = json.load(archive.extractfile(name + "/.cargo_vcs_info.json"))
        require(source["git"]["sha1"] == commit, "Crate revision mismatch")
        require(archive.extractfile(name + "/LICENSE").read() == Path("packaging/PLEIADES-LICENSE").read_bytes(),
                "Review changed SDK license before upgrading")
    path = Path("src-tauri/Cargo.toml")
    old = path.read_text()
    url = "https://github.com/" + SDK
    def entry(rev, ver):
        return f'pleiades-desktop = {{ git = "{url}", rev = "{rev}", version = "={ver}" }}'
    previous = tomllib.loads(old)["dependencies"]["pleiades-desktop"]
    marker = entry(previous["rev"], current)
    require(old.count(marker) == 1, "Unexpected Cargo SDK dependency")
    path.write_text(old.replace(marker, entry(commit, version)))
    subprocess.run(["cargo", "update", "-p", "rs_notes"], cwd="src-tauri", check=True)
    lock = tomllib.loads(Path("src-tauri/Cargo.lock").read_text())
    native, = [p for p in lock["package"] if p["name"] == "pleiades-desktop"]
    require(native["version"] == version and native["source"] == f"git+{url}?rev={commit}#{commit}",
            "Incorrect Rust revision")


def refresh_arch():
    with tempfile.TemporaryDirectory() as directory:
        subprocess.run(["bash", "packaging/arch/prepare.sh", directory], check=True)
        generated = Path(directory, "PKGBUILD").read_text()
    build = Path("packaging/arch/PKGBUILD")
    info = Path("packaging/arch/.SRCINFO")
    def checksum(text):
        return re.search(r"sha256sums=\('([a-f0-9]{64})'\)", text)[1]
    old = checksum(build.read_text())
    new = checksum(generated)
    require(build.read_text().replace(old, new) == generated and info.read_text().count(old) == 1,
            "Refresh Arch packaging metadata before upgrading")
    build.write_text(generated)
    info.write_text(info.read_text().replace(old, new))


def update():
    catalog = subprocess.check_output(["gh", "api", "-H", "Accept: application/vnd.github.raw+json",
        "repos/T3-project/packages/contents/config/applications.json"], timeout=60)
    registered, = [app for app in json.loads(catalog) if app["repository_id"] == 1483866282]
    require(registered["repository"] == "T3-project/rs_notes", "Wrong consumer")
    if registered.get("paused") or not registered["enabled"] or registered.get("tier") != "balanced":
        return ""
    release, manifest = latest()
    version = manifest["version"]
    package = Path("package.json")
    lock = Path("package-lock.json")
    config = json.loads(package.read_text())
    before = json.loads(lock.read_text())["packages"]
    names = sorted(k for k in config["dependencies"] if k.startswith("@pleiades/"))
    require(names, "Missing SDK dependencies")
    installed = {before["node_modules/" + name]["version"] for name in names}
    require(len(installed) == 1, "Mixed SDK versions")
    current = installed.pop()
    require(number(version) >= number(current), "Refusing an SDK downgrade")
    if current == version:
        return ""
    verified = {}
    for name in names:
        url, integrity, license_text = verified_module(release, manifest, name.split("/")[1])
        require(license_text.startswith(b"Apache License") and b"Version 2.0" in license_text, "Missing SDK license")
        config["dependencies"][name] = url
        verified[name] = integrity
    package.write_text(json.dumps(config, indent=2, ensure_ascii=False) + "\n")
    subprocess.run(["npm", "install", "--package-lock-only", "--ignore-scripts",
                    "--no-audit", "--no-fund"], check=True)
    after = json.loads(lock.read_text())["packages"]
    for name, integrity in verified.items():
        item = after["node_modules/" + name]
        require(item["version"] == version and item["integrity"] == integrity and
                item["resolved"] == config["dependencies"][name], "Unexpected lockfile entry for " + name)
    for path in before.keys() & after.keys():
        if path and not path.startswith("node_modules/@pleiades/"):
            require(before[path].get("integrity") == after[path].get("integrity"),
                    "Unexpected unrelated dependency change")
    update_native(release, manifest, current)
    refresh_arch()
    return version


if __name__ == "__main__":
    result = update()
    if os.getenv("GITHUB_OUTPUT"):
        with open(os.environ["GITHUB_OUTPUT"], "a") as output:
            print("version=" + result, file=output)
    print("Balanced SDK " + (result or "already current"))
