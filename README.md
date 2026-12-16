# Nina Mapper for Office Worker

[Surveyor editor and phone trial](walk/EDITOR.md) · [Open the interactive map](web/mapper.html) · [Preview in Nina](walk/card-preview.png) · [Card and phone survey instructions](walk/README.md) · [Spatial ontology](ONTOLOGY.md)

**Office map card and optional local server.** Start by walking the paths from reception to the places visitors ask for most. Record the signs people actually see, each decision they have to make and the conditions for using each passage. Publish only the walks the office has checked. Nina can give directions while most of the building is still unmapped.

> **Visitor** “I’m at the front desk. How do I get to 214 without stairs?”\
> **Nina** “Do you mean Cedar in building A or Birch in building B?”\
> **Visitor** “Cedar.”\
> **Nina** “Follow the blue line to the clock. Follow signs to the East lift. Take the East lift to L1 at the green landing. Follow the Cedar signs to door 214.”

If the visitor reports a broken lift, Nina can exclude it immediately for this walk. If that leaves no verified step-free route, she says so and offers help from reception. An inspector can then close that lift for everyone in a new revision. The door, landing and lift still exist.

## Share a route or extract a plan in the card

The [Mapper service](service/README.md) provides the visitor QR endpoint and optional staff-only Gemini Flash extraction. A visitor follows signs in a phone browser and can enable local step and turn estimates. [See the phone view](service/phone-preview.png). The service can use a reviewed route catalog or the synthetic office for practice. The direct HTML file still works offline.

## Start with a floor plan

For a posted evacuation diagram, use the [staff transcription workflow](evacuation/README.md) to review printed arrows, exits and uncertain connections alongside the picture.

Use the [photo conversion prompt](walk/prompt.txt) with a drawing, then paste the result into [Floor plan](web/mapper.html#plan) and annotate it. The [technician guide](walk/TECHNICIAN.md) includes a prompt for an agent with source access, local photo conversion, metre calibration, motion matching and export. The [evacuation example](example/evacuation/README.md) includes a schematic corridor at a synthetic test scale, an editable draft and MiniHack grid.

```sh
node walk/convert.cjs example/evacuation/plan.json private/evacuation --preview
node walk/test_floor.cjs
```

Open `private/evacuation/preview.html` to inspect the example without copying JSON.

## What is here

- [Design](DESIGN.md) covers the ontology, map construction, update and query algorithms, LLM calls, Metis decisions, storage, visitor restrictions and pilot acceptance.
- [Abstract review contract](policy/items.llp) gives passage and directory changes shared inspection and publication rules. [Mapper’s type declarations](policy/mapper.llp) supply the differences.
- [Field model](field.yaml) maps the proposed records onto Nina’s vocabulary. [Tool schemas](contract/plugin.yaml) and [ontology adapter](contract/ontology.yaml) are drafts for the future endpoint plugin.
- [Semantic map trial](belief/README.md) uses Nina’s Go semantic-world library and Metis to select a staff follow-up and rank ambiguous public signs.
- [Office example](example/office.yaml) and [Python walkthrough](example/example.py) exercise two sites, three buildings, duplicate room numbers, directed passages and an outage. [Metis trial](sim/world.llp) exercises publication decisions separately.

The [plugin manifest](plugin.yaml) loads a web card only. It has been tested with the kiosk card frame in Chromium. It has not been installed on a live machine. The WASM tool provider, publication service and live office map are still proposed. The Python example assumes trusted input and simulates a reviewed closure in memory. The rule trial does not run inside the office image.

## Try it locally

Open `web/mapper.html` directly to try the example, select **Walk survey** and use **Try 12 steps → Mark segment**.

Run the model checks from this directory with Python 3.10+ and PyYAML. The first command prints the choices, route, report receipt, local fallback, revision mismatch and updated fallback.

```sh
python3 example/example.py
python3 -m unittest discover -s example
python3 ../nina-narratives/ontology/providers.py --strict contract
```

Run [the full checks](check.sh) with Go 1.24+, Nina’s pinned Python environment and a Metis compiler and Python implementation that support spec 21. The original pinned compiler and shell alone predate open subtypes. This checkout uses `../../metis-lang` and `../../metispy`. Elsewhere, set `MAPPER_METISC` to an absolute compiler path and `MAPPER_METISPY` to the matching package checkout.

```sh
./check.sh
```

The check compiles both programs, verifies two intentional type errors, runs seven review traces on three seeds, tests the Go projection into Metis on both kinds of change and checks the routing examples and adapter.

Use invented data in this folder. Keep real maps, access rules, employee data and review logs in the office’s private deployment.
