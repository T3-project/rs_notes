import hashlib
import unittest
from unittest.mock import patch

import update_sdk as sdk


class Updates(unittest.TestCase):
    def test_versions(self):
        self.assertGreater(sdk.number("0.10.0"), sdk.number("0.2.9"))
        for bad in ("01.0.0", "1.0", "0.2.0-rc1", "1.0.0/path"):
            with self.assertRaises(ValueError):
                sdk.number(bad)

    def test_wrong_release_identity(self):
        with patch.object(sdk, "api", return_value=dict(id=0)), self.assertRaises(ValueError):
            sdk.latest()

    def test_digest(self):
        data = b"example"
        asset = dict(name="file", state="uploaded", uploader={"login": sdk.BOT},
                     id=42, size=len(data), digest="sha256:" + hashlib.sha256(data).hexdigest())
        with patch.object(sdk, "gh", return_value=data):
            self.assertEqual(sdk.download(dict(assets=[asset]), "file"), data)
            for item in (dict(asset, uploader={"login": "other"}), dict(asset, digest="invalid")):
                with self.assertRaises(ValueError):
                    sdk.download(dict(assets=[item]), "file")


if __name__ == "__main__":
    unittest.main()
