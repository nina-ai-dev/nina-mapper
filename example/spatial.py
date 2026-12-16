"""Small public projection of the synthetic office. Never return the raw source."""
from pathlib import Path
from unicodedata import normalize

import yaml


def key(text):
    return " ".join(normalize("NFKC", text).casefold().split())


def ancestors(zones, ref):
    seen = set()
    while ref is not None:
        if ref in seen or ref not in zones:
            raise ValueError(f"invalid parent chain at {ref}")
        seen.add(ref)
        yield ref
        ref = zones[ref].get("parent")


def project(view, source):
    if source["revision"] != view["revision"]:
        raise ValueError("mixed revisions")
    zones = source["zones"]
    model = yaml.safe_load((Path(__file__).parents[1] / "field.yaml").read_text())
    types = model["entities"]

    def isa(kind, parent):
        while kind:
            if kind == parent:
                return True
            kind = types[kind].get("extends")
        return False

    public = {}
    for ref, zone in zones.items():
        path = list(ancestors(zones, ref))
        kind = zone["type"]
        expected = {"site": None, "building": "site", "storey": "building"}.get(kind)
        if isa(kind, "outdoor_area"):
            expected = "site"
        elif isa(kind, "space"):
            expected = "space" if len(path)>1 and isa(zones[path[1]]["type"], "space") else "storey"
        if not isa(kind, "zone") or (len(path) == 1) != (expected is None) or (
                expected and not isa(zones[path[1]]["type"], expected)):
            raise ValueError(f"wrong parent for {ref}")
        if all(zones[x].get("public") is True for x in path):
            public[ref] = zone
    view["zones"] = public
    view["ancestors"] = {k: list(ancestors(public, k)) for k in public}
    view["adjacent"] = []
    for a,b in source["adjacent_zone"]:
        if a == b or a not in zones or b not in zones:
            raise ValueError("invalid adjacency")
        if a in public and b in public:
            view["adjacent"].append((a,b))

    points = {}
    for ref, point in source["points"].items():
        z = point["in_zone"]
        if z not in zones:
            raise ValueError("unknown zone")
        if z not in public or point.get("public") is not True:
            continue
        trail = {zones[x]["type"]: zones[x] for x in view["ancestors"][z]}
        points[ref] = dict(public=True, zone=z, kind=point.get("kind", zones[z]["type"]),
                           label=point.get("label", zones[z]["label"]),
                           aliases=point.get("aliases", []) + zones[z].get("aliases", []),
                           site=next(x for x in view["ancestors"][z] if zones[x]["type"] == "site"),
                           building=trail.get("building", {}).get("code", ""),
                           floor=trail.get("storey", {}).get("level_label", ""))
    for listing in source["listings"].values():
        policy = source["features"][listing["policy"]]
        if (policy["audience"] == "visitor" and policy.get("disclose") is True
                and listing["valid_from"] <= 0 and listing["valid_until"] >= view["valid_until"]
                and listing["arrival"] in points):
            points[listing["arrival"]]["aliases"].append(listing["label"])
    view["points"] = points
    for edge in view["edges"].values():
        a,b = edge["start"],edge["end"]
        if a not in source["points"] or b not in source["points"]:
            raise ValueError("missing endpoint")
        if "via" in edge:
            portal = source["features"][edge["via"]]
            if (portal["type"] != "portal" or set(portal["sides"]) != {a,b} or
                    set(portal["interface_of"]) != {source["points"][x]["in_zone"] for x in (a,b)}):
                raise ValueError("portal mismatch")
        if "vertical" in edge:
            link = source["features"][edge["vertical"]]
            if link["kind"] != edge["kind"] or not {a,b} <= set(link["landings"]):
                raise ValueError("landing mismatch")
        if a in points and b in points:
            u,v = points[a],points[b]
            if u["site"] != v["site"]:
                raise ValueError("inter-site walkway")
            if u["building"] != v["building"] and edge["kind"] not in ("outdoor","bridge"):
                raise ValueError("missing outdoor or bridge transition")
            if u["building"] == v["building"] and u["floor"] != v["floor"] and edge["kind"] not in ("stairs","lift","ramp"):
                raise ValueError("missing vertical transition")
    return view


def places(view, now, route, *, subject, relation, building=None, kind=None,
           min_capacity=None, profile=None, avoid=()):
    """Bounded public spatial queries. Travel time always comes from the checked router."""
    zones, points, paths = view["zones"], view["points"], view["ancestors"]
    def result(status, rows=()):
        return dict(status=status, revision=view["revision"], choices=list(rows))
    if not 0 <= now < view["valid_until"]:
        return result("refresh")
    def describe(ref):
        z = zones[ref]
        return dict(label=z["label"], kind=z["type"], inside=[zones[k]["label"] for k in paths[ref][1:]])
    q = key(subject)
    def in_building(ref):
        return not building or any(key(zones[x].get("code","")) == key(building) for x in paths[ref])
    matches = {r for r,z in zones.items() if in_building(r) and q in {
        key(t) for t in [z["label"], *z.get("aliases",[])]}}
    starts = [p for p,v in points.items() if in_building(v["zone"]) and q in {
        key(t) for t in [v["label"], *v["aliases"]]}]
    matches.update(points[p]["zone"] for p in starts)
    if not matches:
        return result("unknown")
    if len(matches) > 1:
        return result("clarify", [describe(r) for r in sorted(matches)])
    ref = next(iter(matches))
    if relation == "nearest":
        if len(starts) != 1 or not kind or profile not in ("walk","step_free"):
            return result("clarify")
        reachable = []
        for end,pt in points.items():
            z = zones[pt["zone"]]
            if kind not in (pt["kind"], z["type"]) or z.get("capacity",0) < (min_capacity or 0):
                continue
            path = route(view, now, start=starts[0], end=end, revision=view["revision"], profile=profile, avoid=avoid)
            if path["status"] in ("route","arrived"):
                reachable.append((path["seconds"],end))
        if not reachable:
            return result("no_verified_route")
        seconds,end = min(reachable)
        return result("found",[dict(label=points[end]["label"],ref=end,seconds=seconds)])
    if relation == "where":
        rows = [ref]
    elif relation == "children":
        rows = [z for z in zones if zones[z].get("parent") == ref]
    elif relation == "entrances":
        rows = [z for z in zones if ref in paths[z] and zones[z]["type"] == "entrance" and zones[z].get("entry") is True]
    elif relation == "adjacent":
        rows = [b if a == ref else a for a,b in view["adjacent"] if ref in (a,b)]
    else:
        raise ValueError("unsupported relation")
    return result("found" if rows else "unknown", [describe(r) for r in rows])
