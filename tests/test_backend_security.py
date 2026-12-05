import base64
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

os.environ.setdefault("HA_ADDON_MODE", "true")
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "baby-buddy-dashboard"))

from backend import server


class StaticFileSecurityTests(unittest.TestCase):
    def test_static_resolution_accepts_only_files_below_static_root(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory) / "static"
            root.mkdir()
            asset = root / "app.js"
            asset.write_text("ok", encoding="utf-8")
            outside = Path(directory) / "secret.txt"
            outside.write_text("secret", encoding="utf-8")

            self.assertEqual(server.resolve_static_file("app.js", root), asset.resolve())
            self.assertIsNone(server.resolve_static_file("../secret.txt", root))
            self.assertIsNone(server.resolve_static_file(str(outside.resolve()), root))


class AuthenticationTests(unittest.TestCase):
    def test_basic_auth_requires_exact_credentials(self):
        valid = "Basic " + base64.b64encode(b"dashboard:a-very-long-password").decode()
        wrong = "Basic " + base64.b64encode(b"dashboard:wrong-password").decode()

        self.assertTrue(
            server.valid_basic_auth(valid, "dashboard", "a-very-long-password")
        )
        self.assertFalse(
            server.valid_basic_auth(wrong, "dashboard", "a-very-long-password")
        )
        self.assertFalse(
            server.valid_basic_auth("Bearer arbitrary", "dashboard", "a-very-long-password")
        )

    def test_standalone_routes_require_authentication(self):
        with patch.object(server, "HA_ADDON_MODE", False), patch.object(
            server, "DASHBOARD_USERNAME", "dashboard"
        ), patch.object(
            server, "DASHBOARD_PASSWORD", "a-very-long-password"
        ), patch.object(
            server, "BABY_BUDDY_URL", "http://baby-buddy.invalid"
        ):
            with TestClient(server.app) as client:
                denied = client.get("/api/config")
                allowed = client.get(
                    "/api/config", auth=("dashboard", "a-very-long-password")
                )

        self.assertEqual(denied.status_code, 401)
        self.assertEqual(denied.headers["www-authenticate"], 'Basic realm="Baby Buddy Dashboard"')
        self.assertEqual(allowed.status_code, 200)

    def test_addon_mode_preserves_ingress_access(self):
        with patch.object(server, "HA_ADDON_MODE", True), patch.object(
            server, "BABY_BUDDY_URL", "http://baby-buddy.invalid"
        ):
            with TestClient(server.app) as client:
                response = client.get("/api/config")

        self.assertEqual(response.status_code, 200)


class RequestLimitTests(unittest.TestCase):
    def test_oversized_body_is_rejected_before_json_parsing(self):
        with patch.object(server, "HA_ADDON_MODE", True), patch.object(
            server, "MAX_REQUEST_BODY_BYTES", 32
        ), patch.object(
            server, "BABY_BUDDY_URL", "http://baby-buddy.invalid"
        ):
            with TestClient(server.app) as client:
                response = client.post(
                    "/api/milk-waste",
                    content=b"{" + b"x" * 64 + b"}",
                    headers={"content-type": "application/json"},
                )

        self.assertEqual(response.status_code, 413)


class MilkWasteLimitTests(unittest.TestCase):
    def test_storage_size_limit_rejects_oversized_data(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "milk-waste.json"
            with patch.object(server, "MILK_WASTE_FILE", target), patch.object(
                server, "MAX_MILK_WASTE_FILE_BYTES", 32
            ):
                with self.assertRaises(server.HTTPException) as raised:
                    server.write_milk_waste_entries(
                        [{"id": "one", "child": 1, "amount": 10, "note": "x" * 50}]
                    )
                self.assertEqual(raised.exception.status_code, 507)
                self.assertFalse(target.exists())

    def test_normal_storage_round_trip_is_preserved(self):
        with tempfile.TemporaryDirectory() as directory:
            target = Path(directory) / "milk-waste.json"
            entries = [
                {
                    "id": "one",
                    "child": 1,
                    "amount": 10.0,
                    "time": "2026-08-11T00:00:00+02:00",
                    "note": "",
                }
            ]
            with patch.object(server, "MILK_WASTE_FILE", target), patch.object(
                server, "MAX_MILK_WASTE_FILE_BYTES", 4096
            ):
                server.write_milk_waste_entries(entries)
                self.assertEqual(server.read_milk_waste_entries(), entries)
                self.assertEqual(json.loads(target.read_text(encoding="utf-8")), entries)


class MilkWasteFeedingLinkTests(unittest.TestCase):
    payload = {"child": 1, "amount": 10, "time": "2026-08-11T00:00:00+02:00", "note": ""}

    def setUp(self):
        directory = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.storage = directory / "milk-waste.json"
        self.enterContext(patch.multiple(
            server, HA_ADDON_MODE=True, BABY_BUDDY_URL="http://baby-buddy.invalid",
            MILK_WASTE_FILE=self.storage,
        ))
        self.upstream = self.enterContext(patch.object(
            server, "fetch_baby_buddy_api", side_effect=AssertionError("Storage must remain local"),
        ))
        self.client = self.enterContext(TestClient(server.app))
        self.addCleanup(self.upstream.assert_not_called)

    def create(self, **fields):
        response = self.client.post("/api/milk-waste", json={**self.payload, **fields})
        self.assertEqual(response.status_code, 201)
        return response.json()

    def update(self, entry_id, **fields):
        response = self.client.patch(f"/api/milk-waste/{entry_id}", json={**self.payload, **fields})
        self.assertEqual(response.status_code, 200)
        return response.json()

    def test_create_and_list_distinguish_omitted_null_and_linked(self):
        omitted = self.create()
        independent = self.create(feeding_id=None)
        linked = self.create(feeding_id=9007199254740991)

        self.assertEqual({key: value for key, value in omitted.items() if key != "id"}, self.payload)
        self.assertIn("feeding_id", independent)
        self.assertIsNone(independent["feeding_id"])
        self.assertEqual(linked["feeding_id"], 9007199254740991)
        expected = {entry["id"]: entry for entry in (omitted, independent, linked)}
        on_disk = json.loads(self.storage.read_text(encoding="utf-8"))
        self.assertEqual({entry["id"]: entry for entry in on_disk}, expected)
        listing = self.client.get("/api/milk-waste", params={"child": 1})
        self.assertEqual(listing.status_code, 200)
        self.assertEqual({entry["id"]: entry for entry in listing.json()}, expected)

    def test_legacy_record_remains_missing_until_explicitly_classified(self):
        server.write_milk_waste_entries([{"id": "legacy", **self.payload}])

        self.assertNotIn("feeding_id", self.update("legacy", amount=12))
        self.assertEqual(self.update("legacy", feeding_id=1)["feeding_id"], 1)
        independent = self.update("legacy", feeding_id=None)
        self.assertIn("feeding_id", independent)
        self.assertIsNone(independent["feeding_id"])
        modified = self.update("legacy", note="Edit from an older client")
        self.assertIn("feeding_id", modified)
        self.assertIsNone(modified["feeding_id"])
        self.assertEqual(server.read_milk_waste_entries(), [modified])

    def test_partial_link_contract_preserves_link_on_omitted_update(self):
        linked = self.create(feeding_id=42)

        updated = self.update(linked["id"], amount=18)
        self.assertEqual(updated["amount"], 18)
        self.assertEqual(updated["feeding_id"], 42)
        self.assertEqual(server.read_milk_waste_entries(), [updated])
        self.assertEqual(self.update(linked["id"], feeding_id=99)["feeding_id"], 99)

    def test_invalid_feeding_ids_do_not_write_or_replace_the_link(self):
        linked = self.create(feeding_id=42)
        before = self.storage.read_bytes()
        for invalid in (True, False, 0, -1, 1.0, 1.5, "1", [], {}, 9007199254740992):
            with self.subTest(invalid=invalid):
                payload = {**self.payload, "feeding_id": invalid}
                created = self.client.post("/api/milk-waste", json=payload)
                updated = self.client.patch(f"/api/milk-waste/{linked['id']}", json=payload)
                self.assertEqual(created.status_code, 422)
                self.assertEqual(updated.status_code, 422)
                self.assertEqual(self.storage.read_bytes(), before)


if __name__ == "__main__":
    unittest.main()
