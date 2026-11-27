import tempfile
import unittest
from pathlib import Path
from io import BytesIO
from unittest.mock import patch
from PIL import Image
from scripts import sync_instagram as s


def post(i, kind="IMAGE"):
    return {"id": str(i), "media_type": kind, "media_url": "https://example.com/image", "thumbnail_url": "https://example.com/thumb", "permalink": "https://www.instagram.com/p/test/"}


def sample(*args):
    b = BytesIO()
    Image.new("RGB", (1440, 1422)).save(b, "JPEG")
    return b


class SyncTests(unittest.TestCase):
    def test_types(self):
        self.assertEqual(s.image_url(post(1, "VIDEO")), "https://example.com/thumb")
        for kind in ("IMAGE", "CAROUSEL_ALBUM"):
            self.assertEqual(s.image_url(post(1, kind)), "https://example.com/image")
        with self.assertRaises(RuntimeError):
            s.image_url(post(1, "UNKNOWN"))

    def test_conversion(self):
        with Image.open(s.convert_to_webp(sample())) as im:
            self.assertEqual(im.size, (1080, 1067))
            self.assertEqual(im.format, "WEBP")

    def test_sync_reuse_failure_cleanup(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            with patch.object(s, "IMAGE_DIR", root / "images"), patch.object(s, "DATA_FILE", root / "data.json"), patch.object(s, "fetch_posts", return_value=[post(1), post(2)]) as fetch, patch.object(s, "download_image", side_effect=sample) as download:
                s.sync()
                old = s.DATA_FILE.read_bytes()
                self.assertEqual(download.call_count, 2)
                s.sync()
                self.assertEqual(download.call_count, 2)
                self.assertEqual(s.DATA_FILE.read_bytes(), old)
                fetch.return_value = [post(2), post(3)]
                download.side_effect = RuntimeError("failure")
                with self.assertRaises(RuntimeError):
                    s.sync()
                self.assertEqual(s.DATA_FILE.read_bytes(), old)
                self.assertTrue((s.IMAGE_DIR / "1.webp").exists())
                download.side_effect = sample
                s.sync()
                self.assertFalse((s.IMAGE_DIR / "1.webp").exists())
                self.assertTrue((s.IMAGE_DIR / "3.webp").exists())


if __name__ == "__main__":
    unittest.main()
