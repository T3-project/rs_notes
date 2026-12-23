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

    def test_signed_history_and_retry(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(release, "gh") as gh:
            out = Path(tmp) / "out"
            out.mkdir()
            for name in [release.arch, release.arch + ".sig", "rs-notes.asc", "SHA256SUMS"]:
                (out / name).touch()
            with patch.object(release, "out", out), patch.object(release, "site", Path(tmp) / "site/x86_64"):
                release.history(previous())
                self.assertEqual(gh.call_count, 3)
                self.assertFalse(any(".9-1-" in str(call) for call in gh.call_args_list))
                self.assertTrue((release.site / release.arch).exists())
                gh.reset_mock()
                published = previous(release.version)
                published["assets"].append({"name": release.arch + ".sig"})
                release.publish(published)
                gh.assert_not_called()


if __name__ == "__main__":
    unittest.main()
