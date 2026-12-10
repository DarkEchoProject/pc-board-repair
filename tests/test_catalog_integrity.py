import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch


path = Path(__file__).resolve().parents[1] / "scripts/audit-catalog-integrity.py"
spec = importlib.util.spec_from_file_location("catalog_audit", path)
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class CatalogAuditTests(unittest.TestCase):
    def test_path_must_stay_under_the_declared_root(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            self.assertEqual(audit.relative_file(root, r"Brand\part.zip"), root / "Brand" / "part.zip")
            for candidate in (r"..\part.zip", r"C:\part.zip", r"Brand\part.zip:stream"):
                with self.subTest(candidate=candidate), self.assertRaises(ValueError):
                    audit.relative_file(root, candidate)

    def test_remote_metadata_checks_more_than_name(self):
        digest = "a" * 64
        record = dict(release_tag="tag", asset="file.zip", size=5, sha256=digest,
                      download_url=audit.GITHUB + "tag/file.zip")
        asset = dict(name=record["asset"], size=5, state="uploaded", digest="sha256:" + digest,
                     browser_download_url=record["download_url"])
        release = dict(tag_name="tag", draft=False, assets=[asset])
        self.assertEqual(audit.bios_metadata_state(record, release), "verified_remote_metadata")
        self.assertEqual(audit.bios_metadata_state(record, {**release, "assets": []}), "missing_remote_asset")
        for field, value, status in (("digest", "sha256:" + "b" * 64, "remote_sha256_mismatch"),
                                     ("size", 4, "remote_size_mismatch")):
            altered = {**release, "assets": [{**asset, field: value}]}
            self.assertEqual(audit.bios_metadata_state(record, altered), status)

    def test_archive_reports_members_and_corruption_separately(self):
        listing = subprocess.CompletedProcess([], 0,
            "\n----------\nPath = file.fz\nFolder = -\n\nPath = drawing.pdf\nFolder = -\n", "")
        tested = subprocess.CompletedProcess([], 2, "", "ERROR: CRC Failed")
        with patch.object(audit, "run_7z", side_effect=[listing, tested]):
            state, types, _ = audit.inspect_archive(Path("7z"), Path("example.zip"))
        self.assertEqual(state, "damaged_archive")
        self.assertEqual(types, {"boardview_extension": 1, "pdf": 1})

    def test_url_equivalence_preserves_path_boundaries(self):
        base = audit.GITHUB + "tag/"
        self.assertTrue(audit.same_asset_url(base + "BİOS.rar", base + "B%C4%B0OS.rar"))
        self.assertFalse(audit.same_asset_url(base + "a%2Fb.rar", base + "a/b.rar"))
        self.assertFalse(audit.same_asset_url(base + "file.rar?other=1", base + "file.rar"))

    def test_empty_hashes_are_not_duplicates(self):
        rows = [{"hash": ""}, {"hash": ""}, {"hash": "a"}, {"hash": "a"}, {"hash": "b"}]
        self.assertEqual(audit.duplicates(rows, "hash"), {"a": rows[2:4]})


if __name__ == "__main__":
    unittest.main()
