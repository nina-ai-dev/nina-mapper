# What to reuse from the Metis road world

**Recommendation.** Keep two kinds of uncertainty separate. An uncertain *map claim* belongs to staff and can persist across conversations. An uncertain *starting sign* belongs to one visitor’s current question and is forgotten when that question ends. Neither changes the authorised walks.

## From RoadMap to Mapper

I checked `metis-worlds` at `bae4d8e`, under `libs/semantic-world/semantic_world/`, and the consumers under `road/world/`. The road belief tests and net tests exercise different layers. The lane graph is already supplied when RoadMap starts. It learns where movers may be and what they may do. Mapper still needs its own process for discovering and approving connections.

| Road source | Corresponding responsibility in Mapper |
|---|---|
| `net.py:199 load_net`, `lane.py:167 LaneMap`, `sumo_host.py:55` | Load a checked graph once per revision. Cache adjacency lists and the public alias index, then replace the whole view between calls. |
| `core.py:41 SemanticMap`, `road.py:60 RoadMap`, `road.py:170 cycle` | A host folds observations into beliefs and projects the results. Recompute just the claim affected by an event or clock boundary. |
| `sumo_perceive.py:79,110` | The host supplies detections and coverage. In Mapper, “I checked this exact wall and found no door” differs from “I didn't look” or a cropped drawing. |
| `lane.py:437 roles`, `road_facts.py:434,521` | Bind the concrete candidate to the current inquiry and project a small set of facts. Keep ID lookup, geometry and arithmetic in the host. |
| `metis-catalog/domains/road/levelk.llp`, `planner/domain.yaml` | Rules consume categorical readings. Mapper can choose a staff question from one exclusive reading per inquiry. |

The pilot service can reuse the [Go semantic-world package](go.mod) already pinned by Nina Live at `b7a4bf833c07`. The trials call that package directly. No SUMO, lane bins, road motion models, physical tracking or driver-intent rules are required. If a wheelchair route is requested, retain the office’s verified accessibility policy. The road world's mixed-geometry planning cannot establish office access.

## 1. Is there a connection worth checking?

[Replay](evidence.go) runs after the host has resolved identity and provenance. A key contains a premises-scoped subject, predicate and epoch. Use a candidate passage ID that distinguishes directions and parallel doors. A directory label claim uses the listing ID, `label_matches` and the directory edition. Scope a structural claim to its plan edition and an outage to the latest authoritative check of that resource. A new check starts a fresh epoch. Do not mix unrelated office revisions into this key.

The input is the set of non-superseded events received by the chosen cutoff. Apply the office's normal validity checks before projection. The prototype assumes validity starts at observation. Replay the affected key in a stable order, once per canonical root inside its interval. Copies and retries add no weight. If independence is unclear, hold the observation for review. A person repeating an unverified claim does not create another independent root. A corrected event must explicitly supersede the earlier event. Derive IDs, scope and coverage at intake, never from a confidence argument to the LLM.

For the synthetic experiment only, start with even odds. Each independent supporting observation adds log(2), each opposing observation subtracts log(2). An unobserved proposition contributes zero. Sum before clamping through `World.ObserveOdds`, then use `Var.P` and `Quantise` to project a level. The example uses low below 0.3, mid below 0.7 and high otherwise. No qualifying evidence gives **unknown**. Opposing active observations give **conflicting** regardless of the sum.

| Print Corner example | Support in the trial | Staff action from [shared inspection rules](../policy/inspection.llp) |
|---|---:|---|
| Reception and printer are adjacent, no one checked the wall | unknown | Ask what was checked |
| One first-hand report of a door | 0.667 | Seek another observation |
| A forwarded copy of that report | 0.667 | Same action |
| A second independent report | 0.800 | Suggest a facilities walk |
| Someone inspected the same wall and reports no door | conflicting | Reconcile location, time and sources |

The same rules also handle a proposed directory label. The [type rows](../policy/mapper.llp) select a directory check instead of a walk for that item. The integration test runs both items together at every level.

After every row, the unverified passage from p1 to p11 remains absent from visitor routing. Only [the original publication process](../DESIGN.md#4-continuous-updates) can admit it. A scheduled walk here means a suggested queue action. There is no calendar write. Once facilities has verified a passage, this exploratory queue no longer applies.

**Different clocks.** Connection support is stable until evidence expires or the plan changes. For a temporary `blocked` claim, multiply each log contribution by `2^(-age_seconds/900)`. Two fresh reports start at 0.800, become 0.667 after 15 minutes and give unknown after both expire. This is a heuristic for a shadow experiment. The staff queue still puts every active reported obstruction first. Do not send outages through the candidate-door question rules. A fading report cannot restore service, withdraw a session exclusion or clear a logged dispute. End those through their own workflows.

## 2. Which sign does the visitor mean?

[Clarify](signs.go) uses the categorical `semworld.Doc.Update` for alternative starting points. Consider three public possibilities from the [sample office](../example/office.yaml). The visitor remembers “Garden”. Give a matching clue likelihood 0.75 and other possibilities 0.25 in this fixture. With a uniform prior, Garden exit and Garden entrance each get 3/7, Reception 1/7. A repeated word supplies no new evidence. Hidden points are filtered before normalisation.

Ask “Does the sign say Garden exit or Garden entrance, or do you see another sign?” The result contains ordered display labels only. Even after “entrance” ranks first, require the person to confirm the actual sign. Resolve that sign with `mapper_find` at the current revision. Only then call `mapper_route`. If an exact match is already unique, skip scoring. If the person moves, contradicts the suggestions or changes sites, discard this set and ask again.

This is an optional clarification inside the existing lookup flow. It introduces no new model tool. Keep private reports, candidate probabilities and other sessions out of voice context.

## Pilot decision

Run both projections in shadow first. Compare against counting independent reports and asking the building directly. For staff measure verified useful connections per inspection hour and time to inspect reported blockages. For visitors measure turns to confirm an origin and wrong-origin starts. Evaluate on later walks held out from parameter tuning. With equal weights and no ageing, the structural score orders claims exactly like the signed count. Keep the count if the richer model offers no measurable benefit. In every variant, test that identical published inputs yield identical permitted routes for a confirmed origin.
