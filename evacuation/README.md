# From an evacuation poster to a staff draft

Use a single upright photo or page per floor. The [v2 prompt](v2.txt) and [response schema](extract.py) capture visible marks. The [compiler](convert.py) creates two linked JSON documents and an editable floor draft. [Results](RESULTS.md) show why each direction needs a human check. **Do not use these drafts to give emergency or visitor directions.** No passage is approved by this workflow.

## Run from the repository root

Use a Python environment with `pip install -r service/requirements.txt` and the existing [server key configuration](../service/README.md). Only use the live command with a picture cleared for external processing. It sends the full picture, including any printed contact details, to Google. The key stays with the staff process. The web card's usual geometry prompt is unchanged.

```sh
python -m evacuation private/poster.png private/trial1 --send-to-gemini
```

Open `private/trial1/review.html` locally. Keep this page private because it embeds the picture. Toggle the overlays and compare arrowheads, endpoints, room boxes, door gaps and sign codes. Hover over a stroke to read its ID. Red marks show traces with no complete chain to an observed endpoint. Cyan marks still require inspection. A reversed arrow can belong to a cycle that reaches an exit.

For an offline correction, copy `observation.json`, change its `raw` fields, keep the photo and frame unchanged and use a new directory. Update the version to identify the correction and keep the original separate.

```sh
python -m evacuation private/poster.png private/trial2 --observation private/corrected.json
python -m evacuation.convert private/corrected.json private/json-only
```

For manual entry use an upright PNG, `model="manual"`, a version label, the PNG file's SHA-256 as `input_sha256`, integer pixel width and height, and `raw` as below. The JSON-only command needs just width, height and raw. It never opens a photo or calls a model.

```json
{
  "width": 1000, "height": 700,
  "raw": {
    "storey": "G",
    "spaces": [{"kind":"hallway","name":"","box":[80,400,820,550]}],
    "doors": [], "here": [[100,475]], "exits": [[800,475]], "assembly": [],
    "arrows": [[100,475,800,475]],
    "signs": [{"code":"E002","point":[800,475]}],
    "uncertain": ["Door gap at the right edge is obscured."]
  }
}
```

All coordinates are integers normalized independently to 0–1000 across the entire upright image. A point is [x,y] from the upper left. Boxes are [left,top,right,bottom]. Arrows run from [tailX,tailY] to [tipX,tipY]. Doors span a visible gap. Never use an arrow, adjacency or shading to infer a door. Split at confirmed junctions and use identical numerical endpoints there. Preserve missing segments. The sign vocabulary is a subset of the [ISO 7010 sign index](https://www.its.ac.id/burb/wp-content/uploads/sites/106/2023/07/ISO_7010_2019_EN.pdf-1-safety-sign.pdf#page=10) covering E001, E002, E007 and F001–F006. Leave unrecognized symbols in `uncertain`.

## Inspect the outputs

- **topology.json** holds the storey, approximate rooms, hallways, stairwells, shafts, candidate door interfaces and printed features. A stairwell or shaft gets a provisional vertical link with an unlocated landing on this floor. No other floor or cross-floor passage is inferred.
- **network.json** uses [Nina wayfinding](https://github.com/nina-ai-dev/nina-narratives/blob/c8ca3ff/ontology/fields/wayfinding.yaml) terms. Each distinct drawn direction gives one `passage` with `starts_at`, `ends_at` and initial state `unsure`. The grid handles adjacency. A reverse passage requires its own drawn arrow. Marked exits are `exit_point` candidates. An outdoor assembly symbol can identify a place but never an indoor exit. No direction is public or walked.
- **provenance** identifies a plan as one evidence source at starting trust 0.65. Reuse its input hash as the evidence root across retries. With no image hash the fallback covers identical observations only. IDs are local to one observation. Bind them to map IDs in review, never by label or nearness alone. The world updates beliefs from subsequent surveys. A printed plan supplies office map evidence only.
- **by_exit** follows exact coordinate joins backward over observed arrows only. A tip within 35 normalized units of an endpoint can appear in `nearby_for_review`. Proximity creates no edge. `no_exit_chain` lists printed runs with no exact chain, including isolated cycles. Reaching an endpoint cannot validate orientation or passability.
- **floor.json** is an unscaled, unreviewed `nina.floor/1` file. Open **Open editable grid** in the review page or load this file through [Floor plan](../web/mapper.html#plan). Approximate box interiors and markers are editing aids. Blank regions remain unknown. The card displays up to 60 labels. It preserves the full evidence snapshot, including directions, when labels are edited. To change connectivity edit the observation and regenerate. Keep independent grid edits separately. Select a start manually when no unique location marker is present. For a draft with a start, `node walk/convert.cjs private/trial1/floor.json private/grid` also exports the text grid and MiniHack WorldMap.

Before any downstream handoff, check the image against the building, verify the door on both sides, the floor and stair destination, actual walk direction, permissions, availability, accessibility and scale. The [technician guide](../walk/TECHNICIAN.md) describes the separate survey. No publication or visitor endpoint reads these drafts.

## Tests and measurement

Run `python -m unittest evacuation.test_converter service.test_service` and `node walk/test_floor.cjs`. Tests use synthetic observations, a mock model and the [public transcription](../example/evacuation/README.md). No credentials are needed. See [measurement instructions](RESULTS.md) for private benchmark inputs.
