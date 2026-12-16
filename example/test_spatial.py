"""Public competency checks and negative controls for the office ontology."""
import re
import unittest
from pathlib import Path

import yaml
from example import load, mapper_find, mapper_places
from spatial import project

HERE = Path(__file__).parent


class SpatialTest(unittest.TestCase):
    def setUp(self):
        self.view = load()

    def ask(self, subject, relation="where", **kw):
        return mapper_places(self.view, 60, subject=subject, relation=relation, **kw)

    def test_where_and_children(self):
        self.assertEqual(self.ask("214")["status"],"clarify")
        self.assertEqual(self.ask("214",building="A")["choices"][0]["inside"],
                         ["First floor A","Building A","Mill"])
        self.assertEqual([x["label"] for x in self.ask("Mill","children")["choices"] if x["kind"]=="building"],
                         ["Building A","Building B"])
        self.assertEqual(self.ask("Building B","entrances")["choices"][0]["label"],"Garden entrance")
        self.assertEqual(self.ask("Building A","entrances")["status"],"unknown")

    def test_adjacent_private_and_directory(self):
        self.assertEqual(self.ask("Reception","adjacent")["choices"][0]["label"],"Print Corner")
        self.assertEqual(self.ask("Print Corner","adjacent")["choices"][0]["label"],"Reception")
        self.assertEqual(self.ask("Engineering"), self.ask("Reception"))
        for hidden in ["Records","Staff room","Example host","design_meeting","sighting"]:
            self.assertEqual(self.ask(hidden),self.ask("Atlantis"))
        self.assertNotIn("sighting", str(self.view))
        self.assertNotIn("Records", str(self.ask("Reception","adjacent")))

    def test_reachable_capacity_and_access(self):
        def nearest(kind="meeting_room",**kw):
            return self.ask("Reception","nearest",kind=kind,profile="step_free",**kw)
        self.assertEqual(nearest()["choices"][0]["seconds"],85)
        self.assertEqual(nearest(min_capacity=10)["choices"][0]["label"],"Birch")
        self.assertEqual(nearest("lift")["choices"][0]["label"],"East lift")
        self.assertEqual(nearest("printer")["status"],"no_verified_route")
        self.assertEqual(nearest(avoid=["east"])["choices"][0]["seconds"],120)
        self.view["operating_until"]["east"]=50
        self.assertEqual(nearest()["choices"][0]["label"],"Birch")

    def test_reject_broken_topology(self):
        for group, name, field, value in [
            ("zones","ba","parent","ag"), ("zones","cedar","parent","ba"),
            ("points","p1","in_zone","missing"), ("features","cedar_portal","sides",["p4","p7"]),
            ("features","lift_a","landings",["p3","p7"]),
        ]:
            data=yaml.safe_load((HERE/"locations.yaml").read_text())
            data[group][name][field]=value
            with self.assertRaises(ValueError):
                project(self.view,data)

    def test_private_ancestor_suppresses_children(self):
        data=yaml.safe_load((HERE/"locations.yaml").read_text())
        data["zones"]["a1"]["public"]=False
        project(self.view,data)
        self.assertEqual(mapper_find(self.view,"Cedar")["status"],"unknown")
        self.assertEqual(mapper_find(self.view,"Engineering welcome")["status"],"unknown")

    def test_field_vocabulary(self):
        types=yaml.safe_load((HERE.parent/"field.yaml").read_text())["entities"]
        vocab=HERE.parents[1]/"nina-narratives/ontology/classes"
        cut=(vocab/"facts.llp").read_text()
        classes=set(re.search(r"type class \{([^}]+)\}",cut).group(1).split())
        classes.update(row.split()[0] for row in (vocab/"above.tsv").read_text().splitlines() if row.strip())
        for name, row in types.items():
            self.assertIn(row["class"],classes,name)
            if "extends" in row:
                self.assertIn(row["extends"], types)
            for targets in row.get("links",{}).values():
                for target in targets if isinstance(targets,list) else [targets]:
                    self.assertIn(target,types)
