"""Bundle MiniHack's generic WorldMap renderer and a public fixture, with no game assets."""
import json
import os
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
WORLDS = Path(os.environ.get("METIS_WORLDS", Path.home() / "repo/perotheia-packages/metis-worlds"))
MH = WORLDS / "minihack"
sys.path.insert(0, str(HERE.parent / "example"))
from example import load, mapper_route


# Per-route drawing anchors and checked orientation cues in the invented office.
# The up direction is a named reference in this sketch, independent of magnetic north.
ROUTES = {
    "Birch · Building B": [("p1",0,0),("p2",5,0),("p6",5,-4),("p7",12,-4),("p8",12,-7)],
    "Cedar · Building A": [("p1",0,0),("p2",5,0),("p3",5,-4),("p4",5,-4),("p5",10,-4)],
    "East lift · Building A": [("p1",0,0),("p2",5,0),("p3",5,-4)],
}
FACING = {
    ("p1","p2"): "Face the blue line with the reception desk behind you.",
    ("p2","p6"): "At the clock, face the Garden exit sign.",
    ("p2","p3"): "At the clock, face the East lift sign.",
    ("p3","p4"): "Face the lift doors. Check L1 on the panel.",
    ("p4","p5"): "With the lift behind you, look for the Cedar sign.",
    ("p6","p7"): "Face building B across the courtyard.",
    ("p7","p8"): "Inside B, face the sign for Birch.",
}


def visitor(name="Birch · Building B"):
    view = load()
    layout = ROUTES[name]
    result = mapper_route(view, 60, start="p1", end=layout[-1][0], revision=view["revision"], profile="step_free")
    if result["status"] != "route" or len(result["steps"]) != len(layout)-1:
        raise ValueError("fixture route changed, check drawing")
    stops = []
    for i, (ref, x, y) in enumerate(layout):
        pt = view["points"][ref]
        if pt.get("public") is not True:
            raise ValueError("private stop")
        if i:
            cue = result["steps"][i-1]["say"]
            if not any(e["start"] == layout[i-1][0] and e["end"] == ref and e["cue"] == cue
                       and e["public"] and e["confirmed"] for e in view["edges"].values()):
                raise ValueError("cue and drawing differ")
        zone = view["zones"][pt["zone"]]
        facing = FACING[ref,layout[i+1][0]] if i+1 < len(layout) else "Check the destination sign before entering."
        stops.append(dict(x=x, y=y, label=pt["label"], floor=pt["floor"], site=view["zones"][pt["site"]]["label"],
                          building=pt["building"], kind=zone["type"].replace("_"," "), facing=facing,
                          capacity=zone.get("capacity"), cue=cue if i else "Start at reception in building A."))
    return dict(stops=stops, seconds=result["seconds"], revision=result["revision"])


def build():
    source = (HERE / "page.html.in").read_text()
    for name in ("map.css", "viewport.js", "map.js"):
        code = (MH / "web" / name).read_text()
        # The two modules run together in a single inline module for an offline phone.
        code = code.replace("import { Viewport } from './viewport.js';", "")
        code = code.replace("centre on the hero and follow", "centre on the current marker")
        source = source.replace("{{" + name + "}}", code)
    license_text = (MH / "NOTICE").read_text() + "\n" + (MH / "LICENSE").read_text()
    source = source.replace("{{notice}}", license_text)
    source = source.replace("{{fixture}}", json.dumps({name:visitor(name) for name in ROUTES}).replace("<", r"\u003c"))
    for name in ("steps.js", "motion.js", "connect.js", "survey.js", "navigation.js", "floor.html", "floor.css", "floor-core.js", "scan.js", "reference.js", "prompt.txt", "floor.js", "level.js", "catalog.js", "catalog.css", "site-map.css", "site-map.js", "editor.html", "editor.css", "editor.js", "route.js", "nina.js"):
        source = source.replace("{{" + name + "}}", (HERE / name).read_text())
    (HERE.parent / "web/mapper.html").write_text(source)


if __name__ == "__main__":
    build()
