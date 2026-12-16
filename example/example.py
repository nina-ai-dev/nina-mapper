"""Offline design example. Only synthetic data and trusted test inputs. No live tools."""
from copy import deepcopy
from heapq import heappop, heappush
from pathlib import Path
from spatial import key, places, project

import yaml


def load():
    folder = Path(__file__).parent
    view = yaml.safe_load((folder / "office.yaml").read_text())
    return project(view, yaml.safe_load((folder / view["locations"]).read_text()))


def mapper_places(view, now, **args):
    return places(view, now, mapper_route, **args)


def mapper_find(view, text, building=None):
    hits = []
    for ref, point in view["points"].items():
        if point.get("public") is not True:
            continue
        if building and key(point["building"]) != key(building):
            continue
        if any(key(text) == key(s) for s in [point["label"], *point.get("aliases", [])]):
            hits.append(dict(ref=ref, label=point["label"], building=point["building"],
                             floor=point["floor"]))
    status = "unknown" if not hits else "found" if len(hits) == 1 else "clarify"
    return dict(status=status, revision=view["revision"], choices=hits)


def mapper_route(view, now, *, start, end, profile, revision, avoid=()):
    """now comes from the host. Require five minutes of checked coverage for this pilot."""
    if revision != view["revision"]:
        return dict(status="refresh")
    points = view["points"]
    visible = {p for p, row in points.items() if row.get("public") is True}
    until = now + 300
    fail = dict(status="no_verified_route")
    if (profile not in ("walk", "step_free") or now < 0 or until > view["valid_until"]
            or start not in visible or end not in visible):
        return fail
    if points[start]["site"] != points[end]["site"]:
        return dict(status="other_site")
    graph = {p: [] for p in visible}
    for _, edge in sorted(view["edges"].items()):
        if edge["start"] not in visible or edge["end"] not in visible:
            continue
        if edge.get("confirmed") is not True or edge.get("public") is not True:
            continue
        if edge["resource"] in avoid or view["operating_until"].get(edge["resource"], 0) < until:
            continue
        if profile == "step_free" and (edge["kind"] == "stairs" or edge.get("step_free") is not True):
            continue
        if edge["seconds"] > 0 and edge["cue"].strip():
            graph[edge["start"]].append(edge)

    best = {start: 0}
    prev = {}
    queue = [(0, start)]
    while queue:
        cost, here = heappop(queue)
        if cost != best[here]:
            continue
        if here == end:
            steps = []
            while here != start:
                edge = prev[here]
                steps.append(dict(say=edge["cue"], avoid_ref=edge["resource"]))
                here = edge["start"]
            return dict(status="route" if steps else "arrived", revision=revision,
                        seconds=cost, valid_until=until, steps=steps[::-1])
        for edge in graph[here]:
            nxt, total = edge["end"], cost + edge["seconds"]
            if total < best.get(nxt, 300):
                best[nxt], prev[nxt] = total, edge
                heappush(queue, (total, nxt))
    return fail


class ClosureTrial:
    """In-memory replay of one kind of approved patch. No external API or credentials."""

    def __init__(self, view):
        self.history = {view["revision"]: deepcopy(view)}
        self.reports = {}
        self.receipts = {}

    @property
    def current(self):
        return self.history[max(self.history)]

    def mapper_report(self, event, *, kind, subject, other=None):
        # event is supplied by the test host, never by the task.
        body = (kind, key(subject), key(other) if other else None)
        if self.reports.setdefault(event, body) != body:
            raise ValueError("event ID reused with different content")
        return dict(status="recorded", receipt=event)

    def apply_reviewed_closure(self, event, base, resource, at):
        # Trusted fixture for the store AFTER an independent inspection and Metis release.
        # The inspector identifies the resource. No string from a report selects an edge.
        patch = (event, base, resource, at)
        if patch in self.receipts:
            return self.receipts[patch]
        if base != self.current["revision"]:
            return "stale"
        if self.reports[event][0] != "blocked" or resource not in self.current["operating_until"]:
            raise ValueError("invalid closure")
        updated = deepcopy(self.current)
        checks = updated["operating_until"]
        checks[resource] = min(at, checks[resource])
        updated["revision"] = base + 1
        self.history[base + 1] = updated
        self.receipts[patch] = base + 1
        return base + 1


if __name__ == "__main__":
    trial = ClosureTrial(load())
    office = trial.current
    print(mapper_find(office, "214"))
    request = dict(start="p1", end="p5", revision=12, profile="step_free")
    print(mapper_route(office, 60, **request))
    print(trial.mapper_report("r7", kind="blocked", subject="East lift"))
    print(mapper_route(office, 60, avoid=["east"], **request))
    trial.apply_reviewed_closure("r7", 12, "east", 70)
    office = trial.current
    print(mapper_route(office, 80, **request))
    request["revision"] = 13
    print(mapper_route(office, 80, **request))
