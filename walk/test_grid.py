"""Probe the upstream MiniHack world model on an L-shaped office survey."""
import sys
import tempfile
from build import WORLDS, visitor

sys.path.insert(0, str(WORLDS / "libs/semantic-world"))
from semantic_world.grid import GridMap

if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as work:
        path = ["c1_3", "c2_3", "c3_3", "c3_2", "c3_1"]
        grid = GridMap.build(work+"/map.json", (7, 7), cells=dict.fromkeys(path, "corridor"))
        seg = grid.segments()
        assert set(seg["frontier"]) == set(path)
        assert "c3_2" in grid.neighbours("c2_3")  # diagonal never walked
        print("Five frontier cells, one unwitnessed diagonal. Use display only.")
    assert visitor()["stops"][-1]["label"] == "Birch"
