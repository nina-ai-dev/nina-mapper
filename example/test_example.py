"""Run from the repo with python3 -m unittest discover -s example."""
import unittest
from pathlib import Path

import yaml
from example import ClosureTrial, load, mapper_find, mapper_route


class VisitorTest(unittest.TestCase):
    def setUp(self):
        self.office = load()

    def route(self, **args):
        defaults = dict(start="p1", end="p5", revision=12, profile="walk", now=60)
        return mapper_route(self.office, **(defaults | args))

    def test_find(self):
        self.assertEqual(mapper_find(self.office, "  Room  214 ")["status"], "clarify")
        self.assertEqual(mapper_find(self.office, "214", "a"), mapper_find(self.office, "Engineering welcome"))
        self.assertEqual(mapper_find(self.office, "Front desk")["choices"][0]["ref"], "p1")

    def test_hidden_and_missing_look_identical(self):
        self.assertEqual(mapper_find(self.office, "Records"), mapper_find(self.office, "Atlantis"))
        self.assertEqual(self.route(end="p10"), self.route(end="unknown"))
        self.assertEqual(self.route(end="p10")["status"], "no_verified_route")

    def test_only_confirmed_public_edges(self):
        self.assertEqual(self.route()["seconds"], 59)
        step_free = self.route(profile="step_free")
        self.assertEqual(step_free["seconds"], 85)
        self.assertEqual([x["avoid_ref"] for x in step_free["steps"]], ["hall", "east", "east", "cedar"])

    def test_no_inferred_edges(self):
        self.assertEqual(self.route(end="p11")["status"], "no_verified_route")
        self.assertEqual(self.route(start="p5", end="p1")["status"], "no_verified_route")
        self.assertEqual(self.route(end="p1")["status"], "arrived")

    def test_locations(self):
        self.assertEqual(self.route(end="p8")["seconds"], 120)
        self.assertEqual(self.route(end="p9")["status"], "other_site")

    def test_session_avoidance_and_revision_change(self):
        self.assertEqual(self.route(profile="step_free", avoid=["east"])["status"], "no_verified_route")
        self.assertEqual(self.route(profile="step_free")["status"], "route")
        self.office["revision"] += 1
        self.office["operating_until"]["east"] = 60
        self.assertEqual(self.route()["status"], "refresh")
        self.assertEqual(self.route(profile="step_free", revision=13)["status"], "no_verified_route")
        self.assertEqual(self.route(revision=13)["seconds"], 59)

    def test_stale_and_unknown(self):
        self.assertEqual(self.route(profile="step_free", now=1500)["status"], "route")
        self.assertEqual(self.route(profile="step_free", now=1501)["status"], "no_verified_route")
        self.assertEqual(self.route(now=28800)["status"], "no_verified_route")
        self.assertEqual(self.route(profile="wheelchair")["status"], "no_verified_route")
        del self.office["edges"]["arrival"]["step_free"]
        self.assertEqual(self.route(profile="step_free")["status"], "no_verified_route")
        del self.office["operating_until"]["hall"]
        self.assertEqual(self.route()["status"], "no_verified_route")

    def test_report_and_review_replay(self):
        trial = ClosureTrial(self.office)
        args = dict(kind="blocked", subject="East lift")
        self.assertEqual(trial.mapper_report("r7", **args), trial.mapper_report("r7", **args))
        with self.assertRaises(ValueError):
            trial.mapper_report("r7", kind="reopened", subject="East lift")
        self.assertEqual(trial.current, self.office)
        self.assertEqual(trial.apply_reviewed_closure("r7", 12, "east", 70), 13)
        self.assertEqual(trial.apply_reviewed_closure("r7", 12, "east", 70), 13)
        self.assertEqual(trial.apply_reviewed_closure("r7", 12, "steps", 70), "stale")
        self.assertEqual(trial.history[12], self.office)
        self.assertEqual(trial.current["operating_until"]["east"], 70)

    def test_contract(self):
        here = Path(__file__).parent
        field = yaml.safe_load((here.parent / "field.yaml").read_text())
        adapter = yaml.safe_load((here.parent / "contract/ontology.yaml").read_text())
        tools = yaml.safe_load((here.parent / "contract/plugin.yaml").read_text())["module"]["tools"]
        self.assertEqual(field["operations"], adapter["tools"])
        self.assertEqual(set(adapter["tools"]), {t["name"] for t in tools})
        for tool in tools:
            self.assertFalse(tool["input_schema"]["additionalProperties"])
            self.assertFalse({"role", "approval", "consent", "now"} & tool["input_schema"]["properties"].keys())
