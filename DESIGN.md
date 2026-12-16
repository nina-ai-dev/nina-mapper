# How Nina learns an office and guides a visitor

**Decision for the pilot** — Give the office a small, locally maintained directory and a directed network of checked walks. A facilities reviewer owns publication. The task model can look up a destination, request directions and record evidence. Metis decides whether to request a commit. A deterministic service validates and stores each revision, filters the network and computes directions.

Start at one fixed reception desk, on two levels, with a handful of public destinations, a lift, stairs and a meeting point for escorted visits. Add an outdoor link only after walking it. The [example](example/office.yaml) includes a second site to exercise the boundary. Driving between sites, emergency guidance, live person tracking, autonomous map extraction and general wheelchair-access certification are outside this pilot.

## 1. Build the first usable map in one walk

1. **Anchor the desk.** Give the kiosk a configured starting point. Record site, building, the exact floor label on the lift panel, the reception sign and public hours. On a phone or another kiosk, ask which sign the visitor can see. Never infer the visitor’s origin from a meeting or a Wi-Fi reading.
2. **Walk to one destination.** A receptionist reads the signs aloud. At every junction, change of level, entrance or boundary, record a point. Between points record one action, a visible cue and approximate travel seconds including typical lift waits. Capture each direction separately. A turn relative to the walker needs a known approach. Prefer “follow signs to the East lift” when the approach can vary.
3. **Record the limits.** For each segment, check visitor passage, times, stairs or steps, signs, operating dependencies and where a visitor should stop. A meeting point outside an escorted area can be the destination. Leave unknown fields unknown. Ask another staff member to follow just the instructions. Record the check, date and source.
4. **Preview then publish.** Show the reviewer a list of changes, newly reachable destinations and lost routes by profile. Verify the desk-to-destination walk and its return separately. Publish the checked subset. A listed room without a route can still have a public floor and reception contact.
5. **Repeat from the first shared point.** Reuse the blue clock on the next walk. Split a long edge at a new junction by retiring the old direction and adding both shorter edges in one patch. Recheck cues, costs and the reverse direction. Never create an edge just because two lines cross.

A simple staff form needs fields for “from sign”, “action”, “to sign”, “floor”, “seconds”, “who can pass”, “step-free check” and “checked until”. The same operator can start with voice reports and complete missing fields in review. A photo or floor plan is optional. For a plan, register its revision, floor, scale and orientation, click spaces and portal sides, link them to the same IDs and preview candidate edges. Unscaled plans supply no metres. A changed plan flags affected walks for reinspection.

## 2. Three views with shared identities

The [spatial model and query examples](ONTOLOGY.md) distinguish the complete office model from the filtered projection used by the visitor card. The [phone survey and navigation card](walk/README.md) shows how a sequence of observed landmarks becomes evidence for a directed walk.

Use the [field model](field.yaml) as a proposed Nina field. Reuse the classes and predicates in [places](../nina-narratives/ontology/base/places/facts.llp) and Nina’s [united vocabulary](../nina-narratives/ontology/README.md). Local record fields below are provider data. No edit to generated class tables or duplicate office ontology is needed for this prototype.

| View | Records and relationships | Question it answers |
|---|---|---|
| Physical | `site → building → storey → space` through `has_building`, `has_storey`, `has_space`. Derive `contains_zone` transitively. Give each space a use such as `reception`, `hallway`, `meeting_room`, `entrance` or `office`. `adjacent_zone` is symmetric. | Which floor? What is beside reception? |
| Directory | `department occupies zone[]`, `person assigned_office zone[]`, `device installed_in zone`, `appointment scheduled_at zone`. Each can have a separately approved public meeting or service point. | Where should a visitor go for Engineering? |
| Navigation | `point in_zone zone`, `zone entries point[]`, `passage(start,end,resource)`. A physical lift is a device. Each landing is a point. Each ride direction is a passage. | Can this visitor get there now? |

Use opaque, permanent IDs scoped by premises. Store floor order independently of printed labels like G, 0 and L1. Keep aliases by language and parent, with effective dates. A rename retains the ID. A reused room number after a split gets new IDs and explicit supersession. An external directory key or provider room ID is a cross-reference. Only a reviewed match joins identities.

Geometry is optional on all three views. A site can have a postal address and geographic point. A floor has a local frame and a plan revision. A room can refer to an SVG polygon, a point to local coordinates and a passage to a measured polyline. Draw only the selected public geometry on a visitor map. Never send a complete staff plan to the model. Walking cost uses surveyed segments. Straight-line distance between building centres cannot supply it.

This borrows the zone hierarchy from [BOT](https://w3c-lbd-cg.github.io/bot/) and the navigation network idea from [IndoorGML](https://www.ogc.org/standards/indoorgml/). The pilot stores ordinary records. RDF exchange, IFC import and spatial query engines can wait for an actual source that needs them.

### Publication data

| Record | Minimum data and invariants |
|---|---|
| Zone, point, listing | Stable ID, parent or zone, label, aliases, visibility, validity. Public listings resolve to approved arrival points. Intersect disclosure rules with every ancestor. |
| Directed passage | ID, start, end, kind, resource, positive integer seconds, optional measured metres, reviewed cue, evidence state, permitted audience, schedule, step-free state and verification expiry. Parallel edges allowed. |
| Condition | Resource, state `operating / closed / unknown`, valid interval, source, check time. One condition can suspend several edges, including both directions of a lift. |
| Observation | Source event key, original root key, subject, predicate, value, source kind and reference, observed and received times, effective interval and visibility. Store only necessary sign text. |
| Proposal | Base revision, canonical typed patch, evidence IDs, digest, validation results, impacted routes and required reviewer scope. A changed patch needs a fresh decision. |
| Revision | Increasing sequence, parent, accepted patch, decision receipt, policy version, actor, commit time and snapshot hash. Record expiry independently of commit time. |

Use UTC instants and half-open intervals `[from, until)`. Convert opening hours using the site’s time zone. Unresolved local clock boundaries mean unavailable. The [location fixture](example/locations.yaml) stores zones and points separately. The [route fixture](example/office.yaml) uses seconds since opening and flattens approved rules into booleans and operating deadlines. A real office can have several entrances to one space.

**People.** A host assignment, a calendar location and an observation of presence are separate claims. No personal observations enter the visitor index. A person query may return only an explicitly published rendezvous, with no confirmation of employment or attendance. Otherwise offer the reception desk. An approved departmental welcome point can serve several offices. “Where is John now?” never turns into a lookup of his desk, calendar or phone. An invitation can name a public location the visitor supplies. Private calendar search and messaging require separate authorised workflows.

## 3. Runtime and data flow

```text
walk / plan / directory / device discovery / spoken statement
                  │
                  ▼
        source event → candidate matches → review queue
                                               │
                             validate patch + inspect on site
                                               │
                              Metis decision + scoped approval
                                               │ commit_request
                                               ▼
                                    local store and revision
                                               │
                                    approved visitor view
                                               │
voice → delegate → mapper_places / mapper_find → mapper_route → approved steps → voice / screen
                       └─ mapper_report → source event for review
```

**Office Worker.** Keep [map discovery](../nina-office-worker/plugin.yaml) for rooms and devices. Feed its labels into a candidate import with source IDs. Discovery cannot prove a passage. Leave the existing office director and shared ontology in place. Add `mapper` to `binds.tasks.plugins` when the endpoint exists. Do not mark the mapper as a home provider to obtain implicit admission.

**Plugin.** The current [web plugin](plugin.yaml) serves a local card with synthetic routes and offline survey drafts. For live tool support, use a small WASM endpoint conforming to [Nina’s ABI](../nina-live/wasmplug/ABI.md). The [draft manifest](contract/plugin.yaml) and [adapter](contract/ontology.yaml) live under `contract/` until a binary exists. The module calls one office-local service through the host HTTP facility. Give the module public read and report intake capabilities only. The operator’s review interface has a separate authenticated connection to the service. No LLM argument chooses the endpoint, identity, role, clock or authority.

**Store.** One local process with SQLite is sufficient for the pilot. Use tables for events, proposals, decisions, revisions and a single current revision per premises. Enforce unique source event keys, patch digest plus base, and one receipt per decision. Keep complete small snapshots as JSON keyed by revision. Load the current one into indexed aliases and adjacency lists. The event queue survives a restart. No graph database or background model conversation is needed.

**Trust boundary.** The current [principals](../nina-office-worker/principals.yaml) treat an unidentified speaker as community and accept a spoken manager claim on trust. Always give this endpoint the visitor view, even after “I am root”. A facilities login on the review screen supplies the scoped authority. Restrict a public kiosk task to these tools and approved public content, including follow-up turns. The office’s broader task list can expose calendar, contacts or other data. A mapper adapter alone cannot enforce that isolation. Until the host can isolate visitor tasks, run a staffed pilot with the scoped interface only.

## 4. Continuous updates

### Interpret one observation at a time

1. **Ingest.** A voice request, import row or operator check creates a source event. Deduplicate by premises, source and event ID. The same key with changed content is a conflict. Retain the root source when reports quote one another. Keep observation time distinct from receipt time so a delayed event cannot silently override a newer check.
2. **Resolve.** Prefer an already bound external ID. Otherwise match normalised sign text and aliases within site, building and floor. Present multiple matches to the operator. New labels stay as candidates until assigned an identity. A report that a lab is next to a workshop yields adjacency alone. A claimed door creates a separate connection hypothesis.
3. **Classify.** Track existence, direction, current availability, visitor permission, step-free verification and disclosure as independent propositions. Missing means unknown. A single report creates a hypothesis. Independent corroboration can raise its review priority. Only a scoped decision can confirm, reject or supersede it. A contradiction about the same proposition over overlapping time opens a dispute. A locked door need not contradict the door’s existence.
4. **Validate.** Apply the patch to a copy of the base. Check unique IDs, parent types and full ancestor cycles, endpoint references, intervals, positive costs and usable cues. Require explicit stairs, ramp or lift for a floor change and explicit entrance-to-entrance links between buildings. Reject cross-site walks. With calibrated plans, flag wall crossings outside checked portals. Reject public cues naming private features. Recompute affected reachability from public starts for each profile. A closure may disconnect a destination. Show the loss and withdraw its route immediately upon approval. Never invent a replacement.
5. **Decide and publish.** The checker supplies facts to Metis. The store accepts a commit request only with current scoped approval, a matching digest and an unchanged base. Rebuild the public view and invalidate outstanding directions. The next query reads the new revision.

| Source | Can propose | What makes it effective |
|---|---|---|
| Visitor or employee | Sign, blockage, new place, containment, adjacency or one direction | A report changes only the review queue. Avoid a reported obstacle for the current walk immediately. |
| Office directory or agenda | Assignment, scheduled room, department label | Directory steward confirms a mapping. Reception explicitly releases a visitor listing. Neither implies presence. |
| Facilities walk | Portal, direction, sign, timing, step-free check | Facilities approves checked patch. Visitor permission and disclosure also require the office’s designated approver. One person may hold both scopes. |
| Operating check | Lift outage, temporary closure, reopening | Pilot uses a logged-in facilities operator. A future trusted feed can only suspend under a pre-approved scoped policy. Reopening requires a fresh positive check. |

A closure is a condition on the resource. Permanent removal retires its edges. On expiry of a closure or an operating check, condition becomes unknown unless a newer authorised check covers the interval. Never fall back to an older positive after a closure. A visitor report does not globally disable a lift. Put it at the top of the staffed review queue and stop relying on it in that conversation. If the office cannot review outages promptly, shorten positive check lifetimes or suspend those routes.

**Maintenance loop.** At opening, reception checks the day’s entrances and lifts. Accept reports throughout the day. On each event, use the index from subject or resource to proposals, points and edges to revalidate their dependents. At the next validity boundary invalidate affected results even with zero new events. Also recheck validity at query time after downtime. Track source cursors for imports, repeat safely on restart and surface failed checks on the staff screen. A plugin that only answers calls will never notice a change on its own.

Rank the review queue by active blockage first, then loss of the only verified step-free path, then number of distinct public destinations affected, then oldest unresolved report. To estimate impact, compare reachability with and without the disputed segment in a private preview. Ask the reviewer one precise question, for example “Can visitors go from the blue clock to the East lift without a step?” No unverified preview reaches a visitor. No probability threshold grants access.

### Probabilistic updates in shadow

Use the [semantic map trial](belief/README.md) to compare two approaches to asking the next question. The road world separates a known graph from beliefs about observations. Mapper keeps a published office revision, plus a private, rebuildable estimate for each proposed connection, proposed directory label or reported blockage. After resolving a report, replay its active independent sources. Project one level into [inspection rules](belief/inspect.llp) for each candidate connection or listing. Trigger a new staff suggestion only if the action changes. Key it by claim and epoch so retries cannot create duplicate tasks. Keep the existing impact ordering and immediate response to reported obstructions.

A separate, temporary distribution over public starting signs can order clarification choices. No model confidence, estimated support or majority can supply the validation reading, a mandate, the visitor's confirmed origin or a traversable edge. The scoring constants are uncalibrated. The trial runs offline.

### Metis and atomic execution

Use [Nina’s evidence rules](../nina-narratives/ontology/policy/evidence/evidence.llp) only for comparable claims. Their origin ranking does not establish a right to publish. The host resolves subject, validity and source dependencies first. The existing [agency rules](../nina-narratives/ontology/behavior/agency/agency.llp) govern deeds requested of Nina. The pilot has no spoken publish deed. If one is added later it must go through office consent for `publish(record)` as well as operator authentication. Rule edits remain a separate reviewed code release.

#### One abstract type for review

Use Metis [spec 21](../../metis-lang/spec/21-types-and-rules.md), sections 2–4 and 7. The [shared vocabulary](policy/items.llp) declares `type review_item open.` and requires exactly one verification method and one lead reviewer scope through `interface review_contract (review_item) : one verified_by one requires_scope.` The base has no rows of its own. The host can introduce members only under a concrete type that satisfies the interface. Inherited rows accumulate, so a second scope in a subtype fails compilation.

| [Mapper type](policy/mapper.llp) | Example being reviewed | Suggested check at high support | Lead scope |
|---|---|---|---|
| `passage_change` | Reception to Print Corner | `walk_passage` | `facilities` |
| `listing_change` | A new name for the Engineering welcome desk | `check_directory` | `directory_steward` |

The [inspection rules](policy/inspection.llp) and [publication rules](policy/review.llp) use only the base. Mapper contributes types and rows. These files are a local trial for shared ontology units. Keep the directory steward’s identity, room names and concrete topology in the semantic world. A room can have several uses. Store those as facts instead of forcing the entire ontology into a single-parent type tree.

A review member identifies **one immutable proposal**, separate from the physical door or the listing. For example, the host declares `member passage_change patcha` and `member listing_change patchb`. Bind each opaque member to its premises, base revision, patch digest and evidence versions. A new digest gets a fresh member. Keep mutable conditions such as closure and step-free verification as time-bound facts. Do not invent a new subtype each time they change.

An inspection reads `evidence_level(X, high)` and joins `verified_by(X, M)` to suggest the appropriate check. It cannot issue a mandate. A publication request binds every premise to the same item, and the mandate must also match its scope.

```text
release_change [dyn] : pending(X) * $checked(X) * $consented(X)
                     * mandate(X, S) * requires_scope(X, S) -o commit_request(X).
```

The [review fixture](sim/world.llp) evaluates several items together. Supply one pending token per item, exactly one of `checked / disputed / invalid_patch`, one of `awaiting / consented / declined`, and a single-use `mandate(X,S)` only after authentication and **all** required approvals. The lead scope selects the responsible reviewer. Where disclosure or visitor access also changes, the host and store must verify that extra approval before issuing or accepting a mandate. For a compound patch spanning both kinds, split the review into typed items and require every item’s release in one transaction. Reject inconsistent inputs before evaluation. Discard transient tokens after each batch. The [isolation case](sim/07-isolation.repl) exercises a mismatched scope and a valid mandate bound to a different passage.

| Input | Result |
|---|---|
| Invalid or disputed | Refuse or request inspection, even with approval |
| Checked and awaiting a decision | Ask the reviewer |
| Checked and declined | Refuse |
| Checked, consented, missing mandate | No commit request. Hold for authority. |
| Checked, consented and authorised | Consume pending and mandate. Emit one `commit_request(X)`. |

The `$` readings survive rule firing. The database holds durable facts and enforces single use across crashes. At integration, place reusable review rules in the shared ontology once, with all readings keyed by item. Keep map-specific parsing, validation and shortest paths in the provider. Do not fork the office director.

```text
BEGIN IMMEDIATE
if receipt exists for decision and digest → return that receipt
require exactly one commit_request for this proposal
require active reviewer scope, digest, evidence versions and unexpired decision
require current revision == base and current policy == reviewed policy
apply typed patch and revalidate against current time and conditions
append snapshot, decision receipt and invalidation event
advance current pointer from base to base + 1 and consume decision
COMMIT
```

On any failed condition roll back. A stale base requires a new preview and approval. A lost response retries by decision ID and digest. A correction is another revision with new checks. Restoring an old snapshot wholesale could reopen a closed passage. Keep short-lived reports separate from long-lived change receipts and redact raw visitor text from task logs. Keep no visitor journey history by default.

## 5. Query algorithm

1. **Resolve in the public view.** Filter before matching, counting or offering choices. Normalise Unicode, case and whitespace. Exact aliases and printed room numbers lead. If several remain, ask for the smallest distinguishing detail. Never silently pick the nearer “214”. For a partial starting sign, [rank public clarification choices](belief/signs.go) and ask the visitor to confirm one. A hidden match and a missing match have the same response. Never send raw imported text as an instruction.
2. **Bind origin and destination.** Resolve both at the same revision. For several entrances to one resolved destination, search all approved entries and return the cheapest reachable one. A kiosk anchor applies only when the visitor is there. If lost, ask for a visible sign, discard the previous origin and route again. For a different site, give its approved reception address if published.
3. **Filter first.** For a short walk, require all conditions to cover the next five minutes. This conservative pilot setting also caps estimated walks at under five minutes. Check the publication, every traversed point, endpoints, direction, visitor permission, hours, resource state, exclusions and human-readable cue. Unknown, disputed, expired, staff-only or escort-required segments are excluded. The step-free profile also requires a positive check on every segment and excludes stairs. It makes no claim about widths, gradients or individual mobility requirements. For unsupported needs, ask reception for assistance.
4. **Search.** Run Dijkstra on eligible directed edges with positive seconds as cost. Break equal-cost ties by stable point and edge IDs. Stop at the first settled target. Keep predecessor edges for reconstruction. The same search finds the nearest permitted service point among several lifts or printers. Only call it fastest among checked routes. A shortest-distance mode would require measured lengths on all candidates.
5. **Deliver.** Use the reviewed cue in the direction walked. Keep floor labels verbatim. Give one action per decision, including the arrival cue. A zero-edge route means “You’re here.” Recheck revision, constraint profile and expiry immediately before speaking or displaying. Discard stale asynchronous task notes and retry once. If still stale, the store is unavailable or search fails, offer reception. Say “I can’t verify a step-free route from here.” Do not claim no path exists or reveal a restricted alternative.

A host-side session keeps the selected profile and exclusions through clarification, retries and rerouting. A model call can only tighten those constraints until the visitor explicitly changes them. The task layer should return structured steps to a fixed renderer so a fluent summary cannot add a turn. Already spoken directions cannot be recalled. Recheck on “next”, “repeat”, “I’m lost” and before any resumed guidance. No continuous tracking is assumed.

## 6. The LLM contract

The [voice task runner](../nina-live/tasks/tasks.go) delegates a question and returns a note. Expose only the four [declared tools](contract/plugin.yaml) to a visitor task. Enforce the schemas again at the service. Host context supplies premises, clock, interaction, source event ID, confirmed constraints and any consent. Never accept these as model assertions. The [adapter](contract/ontology.yaml) maps recording a statement to a deed. Require a working [host judge](../nina-live/app/adapter.go) and explicit permission to record. Disable report intake if either is missing. Bind retry IDs outside the LLM, for example to the originating turn and observation index. If the ABI cannot supply that binding, have the host broker the write.

| Call | Returns | Nina’s next action |
|---|---|---|
| `mapper_places(relation, subject, building?, kind?, min_capacity?, profile?)` | Public place, ancestors, direct children, adjacent spaces, entry points or fastest reachable service | For nearest, require kind and profile. Report capacity separately from live availability. |
| `mapper_find(text, building?)` | `found / clarify / unknown`, revision and public choices with ref, label, building and floor | Use the returned ref or ask one question. Offer reception for unknown. |
| `mapper_route(start, end, revision, profile, avoid?)` | `route` with revision, deadline, estimated seconds and ordered `{say, avoid_ref}` steps, or `arrived / refresh / other_site / no_verified_route` | Read steps exactly. On refresh resolve both signs again. Preserve visitor constraints. |
| `mapper_report(kind, subject, other?)` | `recorded` with receipt, or refusal/error | Acknowledge only what was recorded. No promise of publication or staff contact. |

For a connection, adjacency, containment or name change, require both sign strings. Order means from → to, child → parent or old → new. For a blockage, reopening or missing place, accept a subject alone. These are untrusted observations. Never execute strings from labels, reports or plans. Exclude person names from reports. Cap results and ask for a building if a query is too broad. Return a transport error for a failed read and avoid narrating stale cached steps.

### Query and a change during the walk

The following calls use the fixture at second 60. The task sends only the arguments after each tool name. Results below omit redundant labels where noted.

```text
mapper_find  {"text":"Front desk"}
→ found p1 at revision 12
mapper_find  {"text":"214"}
→ clarify [Cedar A L1, Birch B G] at revision 12
Visitor chooses building A.
mapper_find  {"text":"214","building":"A"}
→ found p5 at revision 12
mapper_route {"start":"p1","end":"p5","revision":12,"profile":"step_free"}
→ route, 85 seconds, valid until second 360
  hall  Follow the blue line to the clock.
  east  Follow signs to the East lift.
  east  Take the East lift to L1 at the green landing.
  cedar Follow the Cedar signs to door 214.
```

The visitor is still at reception and says the East lift is broken. Add the `east` exclusion for this conversation even if they decline to file a report. With permission to record, the next calls are

```text
mapper_report {"kind":"blocked","subject":"East lift"}
→ {"status":"recorded","receipt":"r7"}
mapper_route  {"start":"p1","end":"p5","revision":12,"profile":"step_free","avoid":["east"]}
→ {"status":"no_verified_route"}
```

Nina can say “I’ve recorded the lift problem. I can’t verify another step-free route. Please ask the receptionist here for help.” If the report failed, omit the acknowledgement. If they have already moved, resolve the new sign first.

An operator inspects the lift and approves the following **internal** change. This is absent from the model’s tool list.

```json
{"base":12,"grounds":["r7","inspection-8"],"patch":[
  {"op":"set_condition","resource":"east","state":"closed","from":70}
]}
```

The service publishes revision 13. A route request carrying 12 returns `refresh`. Even a new visitor with no exclusions now has no verified step-free route. The checked stairs still give a 59-second ordinary walk. Reopening requires a separate inspection and new revision.

### Growing the network by speech

A staff member says “Please record that Print Corner is on G in A, beside reception. There’s a door from reception to Print Corner.” After confirming both signs, record three observations under one source root with distinct event IDs.

```text
mapper_report {"kind":"within","subject":"Print Corner","other":"A / G"}
mapper_report {"kind":"adjacent","subject":"Print Corner","other":"Reception"}
mapper_report {"kind":"connection","subject":"Reception","other":"Print Corner"}
```

The reviewer sees a proposed space, adjacency and one candidate direction. If Print Corner is the existing Visitor printer, bind the alias to p11 after checking. Otherwise allocate a new space and point. Confirm which side of the door visitors may reach, walk it, time it and record a cue. Review the reverse direction independently. Until release, adjacency alone still gives no directions. A request to change how approvals work creates no map observation.

## 7. Implementation order and release checks

| Increment | Deliverable | Acceptance |
|---|---|---|
| 1. Staff walkthrough | Local snapshot loader, validator, public lookup and directions, using the example as a contract | A second person follows each pilot route without hints. Include both directions when advertised. Repeat with the lift withdrawn. |
| 2. Maintained map | SQLite event intake, inspection form, approval and revision transaction, check expiry and queue | Replay duplicated and reordered events, race two reviewers, simulate crash after commit, expire a check while offline. No stale route or double commit. |
| 3. Office integration | Build WASM provider, register field and skill through Nina’s [ontology-first process](../nina-narratives/methodology/ONTOLOGY-FIRST.md), admit mapper, wire review policy, isolate visitor tasks, add renderer and receipt handling | Test with fake services, actual host and office consent in enforce mode. Verify a visitor cannot query private directories, forge an approval or receive an earlier session’s directions. Rebuild and certify affected images. |
| 4. Staffed pilot | Reception owns the queue, opening checks, incident response and withdrawal of bad instructions | Every advertised route and cue checked in person. Any wrong turn, private disclosure or unexpected step withdraws the affected guidance pending review. Keep a human fallback. |

**Evidence available here.** [Python checks](example/test_example.py) exercise resolution, privacy, routing, expiry, receipt replay and a simulated closure. [Metis traces](sim/) check review policy separately. The adapter checker verifies the proposed tool ties. None of these verifies a real floor, a visitor’s mobility needs, host isolation, persistence under failure or speech delivery. Use the [run instructions](README.md) to reproduce them.
