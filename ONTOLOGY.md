# The office location model

The initial example put a room and its sign on a single point. That worked for a path search and lost information needed for questions about the office. The [field schema](field.yaml) now gives geographical locations, spaces, interfaces, objects, claims and policies distinct identities. [Locations](example/locations.yaml) and [walks](example/office.yaml) are two parts of one invented revision. The [projection](example/spatial.py) derives building and floor from containment. Moving a room changes that relationship once.

## What exists

| Family | Terms and links | Reason to keep it |
|---|---|---|
| Organisation and geography | Organisation operates sites. Site contains buildings and outdoor areas. Address, geographic point and inter-site link carry their own data. | A branch can move without moving the site. Shuttle, driving distance and outdoor walk are different answers. |
| Building | Site → building → storey → space → optional subspace. Spaces can be rooms, reception, corridors, labs, workshops, offices, stairs, lobbies, toilets or entrances. | G and L1 are printed labels. Ordinal and elevation are independent. Shared spaces can have several uses. |
| Relations and boundaries | Containment is transitive. Adjacency and intersection are symmetric and disjoint. A portal relates two zones and has two sides. A door can be located at the portal. | A shared wall proves no passage. An exit can be one-way. Model a multiway junction as a point and several crossings. |
| Geometry | Map, floor plan, coordinate frame, point, polyline, polygon and feature reference. Carry plan version, axes, units, scale and accuracy. | A schematic cell, a surveyed metre and latitude/longitude have different meanings. Transform only between registered frames. |
| Movement | Entry and decision points, checkpoints, public meeting points, directed passages and vertical links between landings. A lift device has an operating state. | One lift outage can suspend several directions. A route ends on the visitor side of a boundary. |
| Orientation | A landmark has a sign and observed viewpoints. An orientation cue is keyed by point, optional incoming edge, outgoing edge and language. | “Left” only holds from a known approach. If the approach changes, use a facing reference or ask what is visible. |
| Directory | Departments occupy sets of spaces. People work for units, devices have installations, appointments have schedules. Visitor listings name explicitly released arrival points. | Engineering can occupy two private offices yet receive visitors at reception. |
| Time and evidence | Location claims carry relation, subject, place, source, valid time, observation time and audience. Observations, survey legs, estimates, proposals and revisions have separate identities. | An office assignment, a meeting and a sighting answer different questions. Expiry cannot establish absence. |
| Restrictions | Access policies, operating conditions, hours, accessibility checks, room availability. | Seeing a name, entering a room, using a step-free route and booking the room require distinct evidence. |

The YAML `class` value names an existing Nina term. `extends` shares provider fields. It describes the record layout without asserting new subclass axioms in Nina. For example, an office is represented with the fields of a spatial volume and classified by use. The primary parent chain supplies administrative containment. Overlay regions such as a department spanning floors use `occupies` or explicit intersections. Represent one stairwell on each floor and join the landings. A campus can have several buildings with the same floor names and room numbers.

The Metis abstract type `review_item` governs how a proposed change is considered. It does not constrain the type of the thing being described. The [two implemented review kinds](policy/mapper.llp) cover changes to a passage or a directory listing. Add new review kinds when method or authority differs, with cases for each new row. The schema can describe more than the current policy can publish.

## Concrete example

```text
Example Studio
├── Mill site
│   ├── Building A
│   │   ├── G    Reception, Blue corridor, East lift lobby, Garden exit
│   │   └── L1   Green landing, Cedar (214, 8 seats)
│   ├── Building B
│   │   └── G    Garden entrance, Birch (214, 14 seats)
│   └── Visitor parking and Garden courtyard
└── Hill site
    └── Building C
        └── G    Hill desk
```

Cedar has a polygon on plan revision 3. Its doorway has one point on each side. The example joins Green landing and Cedar through the directed `arrival` passage. Removing that edge leaves the room, its geometry and its door intact. The exit of A and the entrance of B are connected by the reviewed outdoor edge. Hill has a transfer record, with no checked walking edge.

## Questions the example answers

These are proposed task calls exercised through the local Python functions. Start each at second 60 of revision 12.

| Arguments to `mapper_places` | Public answer |
|---|---|
| `{"relation":"where","subject":"214"}` | Ask which building. |
| `{"relation":"where","subject":"214","building":"A"}` | Cedar, First floor A, Building A, Mill. |
| `{"relation":"children","subject":"Mill"}` | A, B, parking and courtyard. |
| `{"relation":"adjacent","subject":"Reception"}` | Print Corner. It has no checked walking route. |
| `{"relation":"entrances","subject":"Building B"}` | Garden entrance. The exit of A cannot serve as its public entry. |
| `{"relation":"where","subject":"Engineering"}` | Reception, the released meeting point. No employee list. |
| `{"relation":"nearest","subject":"Reception","kind":"meeting_room","profile":"step_free","min_capacity":10}` | Birch, 120 seconds. Availability still needs a current booking response. |
| `{"relation":"nearest","subject":"Reception","kind":"lift","profile":"step_free"}` | East lift, 23 seconds. |

The pilot compares eligible travel times by running the existing filtered router per candidate. At scale use a single Dijkstra search over a set of destination points. A result can supply a route endpoint only when the visitor is entitled to that destination. A public lookup never returns a hidden count, raw geometry, host assignment or presence claim.

**Scope of the checks.** The example validates the type names, inheritance references, containment chains, adjacency endpoints, portal sides, landings, common passage boundaries, inherited visibility and selected public queries. The field describes schedules, geometric transformations, mobility measurements, person estimates, availability and transfer services for future providers. The prototype does not compute those from live data. The [competency tests](example/test_spatial.py) exercise the supported subset.
