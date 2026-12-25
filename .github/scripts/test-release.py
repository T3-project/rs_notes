"""Exercise release guards with no network, token, or private key."""
import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("release", Path(__file__).with_name("release.py"))
release = importlib.util.module_from_spec(spec)
with patch.dict(os.environ, GITHUB_REPOSITORY="example/test", VERSION="0.1.7+42",
                GITHUB_SHA="abc", GITHUB_REF="refs/heads/main"):
    spec.loader.exec_module(release)


def previous(version="0.1.7+41"):
    return {"name": "Rolling " + version, "prerelease": True, "draft": False,
            "assets": [{"name": f"rs-notes-0.1.7.{n}-1-x86_64.pkg.tar.zst.sig"}
                       for n in [9, 41, 39, 40]]}


class ReleaseTests(unittest.TestCase):
    def test_reject_superseded_sha(self):
        with patch.object(release, "gh", return_value="other"), self.assertRaises(SystemExit):
            release.state()

    def test_reject_newer_version_and_protect_stable(self):
        for record in [previous("0.1.7+43"), previous("0.2.0+1"),
                       dict(previous(), prerelease=False)]:
            with patch.object(release, "gh", side_effect=["abc", json.dumps(record)]):
                with self.assertRaises(SystemExit):
                    release.state()

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name)
        self.enterContext(patch.object(release, "out", self.out))
        for name in [release.arch, "app.deb", "app.rpm", "app-setup.exe"]:
            (self.out / name).write_bytes(name.encode())
        release.manifest()
        (self.out / "SHA256SUMS").write_text("fixture")
        self.assets = [{"name": p.name, "state": "uploaded", "digest": "sha256:" + release.digest(p)}
                       for p in self.out.iterdir()]

    def test_manifest_and_retry(self):
        manifest = json.loads((self.out / "release-manifest.json").read_text())
        self.assertEqual(set(manifest["artifacts"]), {"arch", "deb", "rpm", "windows"})
        self.assertEqual(manifest["commit"], release.sha)
        self.assertEqual(manifest["version"], release.version)
        self.assertEqual(manifest["channel"], "rolling")
        record = previous(release.version)
        record["assets"] = self.assets
        def request(*args):
            if args[:2] == ("release", "create"):
                record["body"] = args[args.index("--notes") + 1]
                self.assertIn("Source repository https://github.com/example/test", record["body"])
                self.assertIn("Arch SHA256 " + release.digest(self.out / release.arch), record["body"])
            else:
                return json.dumps(record)
        with patch.object(release, "gh", side_effect=request) as gh:
            release.publish(None)
            gh.reset_mock()
            release.publish(record)
            (self.out / release.arch).write_bytes(b"changed")
            with self.assertRaises(SystemExit):
                release.publish(record)
            gh.assert_not_called()

    def test_reject_incomplete_and_extra_assets(self):
        with self.assertRaises(SystemExit):
            release.verify_assets({"assets": []}, {"app.deb": "sha256:123"})
        (self.out / "extra.sig").touch()
        with self.assertRaises(SystemExit):
            release.publish(None)
        (self.out / "app.rpm").unlink()
        with self.assertRaises(SystemExit):
            release.manifest()

    def test_rolling_keeps_signed_history(self):
        signed = "rs-notes-0.1.7.41-1-x86_64.pkg.tar.zst"
        old = previous()
        old["assets"].extend({"name": n} for n in [signed, "rs-notes.asc", "old.deb", "old.pkg.tar.zst"])
        current = dict(name="Rolling " + release.version, assets=self.assets)
        def request(*args):
            if args[:2] == ("release", "edit"):
                current["body"] = args[args.index("--notes") + 1]
            if args[0] == "api":
                return json.dumps(current)
        with patch.object(release, "gh", side_effect=request) as gh, patch.object(release, "check_head"):
            release.publish(old)
            removed = {call.args[3] for call in gh.call_args_list if call.args[:2] == ("release", "delete-asset")}
            self.assertEqual(removed, {"old.deb", "old.pkg.tar.zst"})


if __name__ == "__main__":
    unittest.main()
