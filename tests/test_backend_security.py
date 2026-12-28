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
        self.bottle = {"method": "bottle", "type": "breast milk", "child": 1, "amount": "100.0"}
        self.read_bottle = self.enterContext(patch.object(
            server, "read_milk_bottle", side_effect=lambda feeding_id: {**self.bottle, "id": feeding_id},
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

    def test_duplicate_creates_from_two_devices_only_write_once(self):
        from concurrent.futures import ThreadPoolExecutor

        payloads = (
            {**self.payload, "request_id": "a" * 32, "feeding_id": 42},
            {**self.payload, "request_id": "b" * 32, "feeding_id": 42, "time": "2026-08-10T22:00:00Z"},
        )
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda data: self.client.post("/api/milk-waste", json=data), payloads))
        self.assertCountEqual([result.status_code for result in responses], [201, 200])
        self.assertEqual(responses[0].json(), responses[1].json())
        self.assertEqual(server.read_milk_waste_entries(), [responses[0].json()])
        self.assertNotIn("request_id", responses[0].json())

    def test_retry_after_edit_never_reverts_the_edit_or_creates_another_entry(self):
        payload = {**self.payload, "request_id": "7" * 32, "feeding_id": None}
        original = self.create(**payload)
        replay = self.client.post("/api/milk-waste", json=payload)
        self.assertEqual(replay.status_code, 200)
        self.assertEqual(replay.json(), original)
        changed = self.update(original["id"], amount=18)
        before = self.storage.read_bytes()
        for data in (payload, {**payload, "child": 2}, {**payload, "note": "Edited draft"}):
            with self.subTest(data=data):
                self.assertEqual(self.client.post("/api/milk-waste", json=data).status_code, 409)
        self.assertEqual(self.storage.read_bytes(), before)
        self.assertEqual(server.read_milk_waste_entries(), [changed])

    def test_old_client_duplicate_at_capacity_is_a_read_only_success(self):
        original = self.create(feeding_id=41, note="Note")
        before = self.storage.read_bytes()
        with patch.object(server, "MAX_MILK_WASTE_ENTRIES", 1):
            retry = self.client.post("/api/milk-waste", json={
                **self.payload, "feeding_id": 41, "note": " Note ", "amount": "10.0",
            })
            self.assertEqual(retry.status_code, 200)
            self.assertEqual(retry.json(), original)
            self.assertEqual(self.client.post("/api/milk-waste", json=self.payload).status_code, 507)
        self.assertEqual(self.storage.read_bytes(), before)

    def test_same_amount_does_not_collapse_distinct_occurrences(self):
        original = self.create(feeding_id=42)
        for changes in ({"note": "Other"}, {"feeding_id": 43}, {"child": 2},
                        {"time": "2026-08-11T00:00:00.001+02:00"}, {"time": "2026-08-10T22:00:00"}):
            with self.subTest(changes=changes):
                self.bottle["child"] = changes.get("child", 1)
                other = self.create(**{"feeding_id": 42, **changes})
                self.assertNotEqual(other["id"], original["id"])
        self.assertEqual(len(server.read_milk_waste_entries()), 6)

    def test_bottle_limit_counts_only_explicit_links_across_dates_and_excludes_the_current_entry(self):
        self.create(amount=500)
        self.create(amount=500, feeding_id=None)
        self.create(amount=100, feeding_id=41)
        self.create(amount=40.1, feeding_id=42, time="2026-08-10T23:59:00+02:00")
        entry = self.create(amount=10, feeding_id=42)
        endpoint = "/api/milk-waste/" + entry["id"]
        self.assertEqual(self.client.patch(endpoint, json={"amount": 59.9}).status_code, 200)
        before = self.storage.read_bytes()
        for result in (
            self.client.patch(endpoint, json={"amount": 60}),
            self.client.patch(endpoint, json={"feeding_id": 41}),
            self.client.post("/api/milk-waste", json={**self.payload, "feeding_id": 42, "amount": 1}),
        ):
            self.assertEqual(result.status_code, 422)
            self.assertEqual(result.json()["detail"], {"code": "milk_waste_over_capacity"})
        self.assertEqual(self.storage.read_bytes(), before)

    def test_retry_at_full_capacity_and_note_edits_do_not_require_the_bottle(self):
        data = {**self.payload, "amount": 100, "feeding_id": 42, "request_id": "f" * 32}
        entry = self.create(**data)
        self.read_bottle.reset_mock()
        self.read_bottle.side_effect = AssertionError("Unexpected bottle read")
        retry = self.client.post("/api/milk-waste", json=data)
        self.assertEqual(retry.status_code, 200)
        self.assertEqual(retry.json(), entry)
        endpoint = "/api/milk-waste/" + entry["id"]
        for changes in ({"note": "Updated"}, {"time": "2026-08-11T00:01:00Z"}, {"feeding_id": None}):
            self.assertEqual(self.client.patch(endpoint, json=changes).status_code, 200)
        self.read_bottle.assert_not_called()

    def test_two_devices_cannot_allocate_the_same_remaining_milk(self):
        from concurrent.futures import ThreadPoolExecutor

        payloads = [{**self.payload, "feeding_id": 42, "amount": weight} for weight in (60, 70)]
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda data: self.client.post("/api/milk-waste", json=data), payloads))
        self.assertCountEqual([result.status_code for result in results], [201, 422])
        self.assertEqual(len(server.read_milk_waste_entries()), 1)

    def test_new_links_require_the_matching_breast_milk_bottle(self):
        for change in ({"child": 2}, {"type": "formula"}, {"method": "left breast"}, {"amount": None}):
            with self.subTest(change=change), patch.dict(self.bottle, change):
                result = self.client.post("/api/milk-waste", json={**self.payload, "feeding_id": 42})
                self.assertEqual(result.status_code, 409)
                self.assertEqual(result.json()["detail"], {"code": "milk_waste_bottle_unavailable"})
        self.assertFalse(self.storage.exists())

    def test_linking_legacy_numeric_strings_keeps_fields_and_counts_the_existing_amount(self):
        stored = {**self.payload, "id": "legacy", "child": "1", "amount": "80", "extra": "keep"}
        server.write_milk_waste_entries([stored])
        endpoint = "/api/milk-waste/legacy"
        result = self.client.patch(endpoint, json={"feeding_id": 42})
        self.assertEqual(result.json(), {**stored, "feeding_id": 42})
        result = self.client.post("/api/milk-waste", json={**self.payload, "feeding_id": 42, "amount": 21})
        self.assertEqual(result.status_code, 422)

    def test_bottle_cannot_be_reduced_below_the_linked_total(self):
        self.create(amount=30, feeding_id=42)
        self.create(amount=20, feeding_id=42)
        for method in ("PATCH", "PUT"):
            result = self.client.request(method, "/api/baby-buddy/feedings/42/", json={"amount": 49})
            self.assertEqual(result.status_code, 422)
            self.assertEqual(result.json()["detail"], {"code": "feeding_below_waste"})
        server.check_feeding_amount(42, b'{"amount":50}')
        server.check_feeding_amount(42, b'{"notes":"Note"}')
        server.check_feeding_amount(41, b'{"amount":1}')
        server.check_feeding_amount(41, b'{"amount":-1}')

    def test_invalid_request_ids_cannot_be_used_as_record_ids(self):
        for key in (None, True, 123, [], {}, "bad", "x" * 32, "0" * 33):
            with self.subTest(key=key):
                result = self.client.post("/api/milk-waste", json={**self.payload, "request_id": key})
                self.assertEqual(result.status_code, 422)
        self.assertFalse(self.storage.exists())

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

    def test_partial_edits_merge_with_current_record_and_preserve_legacy_fields(self):
        baseline = {**self.payload, "id": "legacy", "time": "2026-12-05T05:30:19.125+01:00",
                    "extra": {"source": "legacy"}, "note": "Original"}
        server.write_milk_waste_entries([baseline])
        endpoint = "/api/milk-waste/legacy"
        # Both forms opened the same revision. The second saves only its note.
        amount = self.client.patch(endpoint, json={"amount": 30})
        note = self.client.patch(endpoint, json={"note": "  Edited elsewhere  "})
        self.assertEqual(amount.status_code, 200)
        self.assertEqual(note.status_code, 200)
        expected = {**baseline, "amount": 30, "note": "Edited elsewhere"}
        self.assertEqual(note.json(), expected)
        self.assertNotIn("feeding_id", note.json())
        self.assertEqual(server.read_milk_waste_entries(), [expected])

        updated = self.client.patch(endpoint, json={"feeding_id": 41})
        self.assertEqual(updated.json(), {**expected, "feeding_id": 41})
        cleared = self.client.patch(endpoint, json={"feeding_id": None, "note": ""})
        self.assertEqual(cleared.status_code, 200)
        self.assertEqual(cleared.json(), {**expected, "feeding_id": None, "note": ""})

    def test_invalid_or_missing_required_fields_do_not_touch_disk(self):
        existing = self.create(feeding_id=None)
        before = self.storage.read_bytes()
        endpoint = "/api/milk-waste/" + existing["id"]
        for invalid in (
            {"amount": None}, {"amount": 0.01}, {"amount": True}, {"amount": "NaN"},
            {"amount": "Infinity"}, {"child": None}, {"child": 1.5}, {"time": None},
            {"time": "2026-02-30T00:00:00Z"}, {"note": {}},
        ):
            with self.subTest(invalid=invalid):
                self.assertEqual(self.client.patch(endpoint, json=invalid).status_code, 422)
                self.assertEqual(self.storage.read_bytes(), before)
        self.assertEqual(self.client.post("/api/milk-waste", json={"note": "Missing core fields"}).status_code, 422)
        self.assertEqual(self.client.patch("/api/milk-waste/unknown", json={"amount": 16}).status_code, 404)
        self.assertEqual(self.storage.read_bytes(), before)

    def test_date_range_filters_and_sorts_by_instant_without_rewriting_history(self):
        first = self.create(time="2026-12-05T00:00:00Z")
        middle = self.create(time="2026-12-05T01:15:00")
        last = self.create(time="2026-12-04T23:45:00-03:00")
        outside = self.create(time="2026-12-05T01:00:00+02:00")
        self.create(child=2, time="2026-12-05T01:00:00Z")
        before = self.storage.read_bytes()

        listing = self.client.get("/api/milk-waste", params={
            "child": 1, "start_min": "2026-12-05T00:00:00+00:00", "start_max": "2026-12-05T02:45:00Z",
        })
        self.assertEqual(listing.status_code, 200)
        self.assertEqual(listing.json(), [last, middle, first])
        unfiltered = self.client.get("/api/milk-waste", params={"child": 1})
        self.assertEqual(unfiltered.json(), [last, middle, first, outside])
        self.assertEqual(self.storage.read_bytes(), before)

    def test_invalid_ranges_are_rejected(self):
        for params in (
            {"start_min": ""}, {"start_max": "unparseable"},
            {"start_min": "2026-12-04T23:45:00-03:00", "start_max": "2026-12-05T00:00:00Z"},
        ):
            with self.subTest(params=params):
                self.assertEqual(self.client.get("/api/milk-waste", params=params).status_code, 422)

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
