"""Check the documented Home Assistant package without running Home Assistant."""

import re
import unittest
from pathlib import Path

import yaml


GUIDE = Path(__file__).resolve().parents[1] / "examples" / "home-assistant" / "README.md"
PACKAGE_KEYS = {"input_select", "input_text", "input_boolean", "input_number", "input_datetime", "timer", "rest", "automation", "script"}


class ExampleLoader(yaml.SafeLoader):
    def construct_mapping(self, node, deep=False):
        pairs = self.construct_pairs(node, deep=deep)
        keys = [key for key, _ in pairs]
        if len(set(keys)) != len(keys):
            raise ValueError(f"Duplicate YAML key at {node.start_mark}")
        return dict(pairs)


ExampleLoader.add_constructor("!secret", lambda loader, node: loader.construct_scalar(node))


class HomeAssistantExamplesTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        snippets = re.findall(r"^```yaml[ \t]*\n(.*?)^```[ \t]*$", GUIDE.read_text(encoding="utf-8"), re.M | re.S)
        cls.blocks = [yaml.load(chunk, Loader=ExampleLoader) for chunk in snippets]
        cls.package = {}
        for block in cls.blocks:
            for key, value in block.items():
                if key == "script":
                    scripts = cls.package.setdefault(key, {})
                    if duplicates := scripts.keys() & value.keys():
                        raise ValueError(f"Duplicate script names: {duplicates}")
                    scripts.update(value)
                elif key in PACKAGE_KEYS:
                    if key in cls.package:
                        raise ValueError(f"Duplicate package section: {key}")
                    cls.package[key] = value

    def test_rest_sensor_sends_the_full_token_header(self):
        header = self.package["rest"][0]["headers"]["Authorization"]
        secrets = next(block for block in self.blocks if "babybuddy_children_api_url" in block)
        self.assertIn(header, secrets)
        self.assertTrue(secrets[header].startswith("Token "))

    def test_timer_freezes_session_before_dispatch_and_preserves_pending_data(self):
        session = self.package["input_text"]["babybuddy_timer_session"]
        self.assertNotIn("initial", session)
        self.assertTrue(self.package["timer"]["babybuddy_activite"]["restore"])

        control = self.package["script"]["babybuddy_timer_control"]
        self.assertEqual(control["mode"], "queued")
        choices = control["sequence"][-1]["choose"]
        start, finish, clear = [choice["sequence"] for choice in choices]
        self.assertIn("raw_session != ''", start[0]["if"][0]["value_template"])
        self.assertIn("child_id=babybuddy_child.id", start[2]["data"]["value"])
        self.assertIn("activity=activite", start[2]["data"]["value"])
        self.assertIn("start=now().isoformat()", start[2]["data"]["value"])
        self.assertIn("session.get('end')", finish[0]["if"][0]["value_template"])
        self.assertEqual(finish[2]["action"], "input_text.set_value")
        self.assertIn("end=end_at", finish[2]["data"]["value"])
        self.assertEqual(finish[3]["then"][0]["action"], "timer.pause")
        self.assertEqual(finish[4]["action"], "persistent_notification.create")
        self.assertEqual(finish[-1]["data"], {
            "timer_child_id": "{{ session.child_id }}",
            "timer_start_at": "{{ session.start }}",
            "timer_end_at": "{{ end_at }}",
        })
        self.assertEqual(clear[0]["then"][0]["action"], "timer.cancel")
        self.assertEqual(clear[1]["data"]["value"], "")
        clear_button = next(card for block in self.blocks if block.get("type") == "grid"
                            for card in block["cards"] if card["tap_action"]["data"]["operation"] == "clear")
        self.assertIn("confirmation", clear_button["tap_action"])

    def test_timed_actions_use_frozen_child_and_times(self):
        for activity in ("feeding", "pumping", "sleep", "tummy_time"):
            with self.subTest(activity=activity):
                actions = self.package["script"][f"babybuddy_add_{activity}"]["sequence"]
                self.assertEqual(actions[0]["action"], "script.babybuddy_resolve_child")
                self.assertIn("timer_child_id", actions[0]["data"])
                time_options = actions[-3]["variables"] if activity == "feeding" else actions[-1]["data"]
                self.assertTrue(any("timer_start_at" in value for value in time_options.values()))
                self.assertTrue(any("timer_end_at" in value for value in time_options.values()))

    def test_breastfeeding_payload_does_not_invent_an_amount(self):
        steps = self.package["script"]["babybuddy_add_feeding"]["sequence"]
        self.assertIn("['Left breast', 'Right breast', 'Both breasts']", steps[-3]["variables"]["direct_breastfeeding"])
        self.assertEqual(steps[-1]["action"], "babybuddy.add_feeding")
        self.assertIn("payload if direct_breastfeeding else dict(payload, amount=measured_amount)", steps[-1]["data"])


if __name__ == "__main__":
    unittest.main()
