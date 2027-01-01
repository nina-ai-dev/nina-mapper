# Nina Mapper for Office Worker

[Surveyor editor and phone trial](walk/EDITOR.md) · [Open the interactive map](web/mapper.html) · [Preview in Nina](walk/card-preview.png) · [Card and phone survey instructions](walk/README.md) · [Spatial ontology](ONTOLOGY.md)

**Office map card and optional local server.** Start by walking the paths from reception to the places visitors ask for most. Record the signs people actually see, each decision they have to make and the conditions for using each passage. Publish only the walks the office has checked. Nina can give directions while most of the building is still unmapped.

> **Visitor** “I’m at the front desk. How do I get to 214 without stairs?”\
> **Nina** “Do you mean Cedar in building A or Birch in building B?”\
> **Visitor** “Cedar.”\
> **Nina** “Follow the blue line to the clock. Follow signs to the East lift. Take the East lift to L1 at the green landing. Follow the Cedar signs to door 214.”

If the visitor reports a broken lift, Nina can exclude it immediately for this walk. If that leaves no verified step-free route, she says so and offers help from reception. An inspector can then close that lift for everyone in a new revision. The door, landing and lift still exist. (The design; the plugin 0.3 below has no closures yet: the office saves the map again without the lift.)

## The plugin (0.3)

Nina gives the way inside the office, in words the office checked, and the visitor can take it on their phone.

1. **The map.** Staff draw each floor in the map editor: the page Nina serves at `/plugins/mapper/mapper.html`
   (her **Office map** page links it), or the same file opened on any computer, offline. A photo of a printed plan is
   traced in **ChatGPT or Gemini, signed in** (no key, nothing paid): on **Photo of the plan**, choose the chat
   (ChatGPT first); *1. Copy picture · open ChatGPT* puts the picture on the clipboard and opens the chat in the
   person's own account; paste it there (Ctrl+V), then *2. Copy prompt* and paste that; send, copy the answer with
   the chat's Copy button into the dialog and **Convert**. A door the answer puts off a shared wall stays closed and
   is named; fix labels and doors in the editor. The prompt is the floor-reference prompt of the single-floor tools
   ([walk/prompt.txt](walk/prompt.txt)) with notes for half-metre cells; Gemini answers boxes and openings in cells
   (nina.plan/1) and [walk/reference.js](walk/reference.js) compiles them to the grid ([walk/gemini.js](walk/gemini.js)).
   An answer in the host's evacuation format still converts. A Gem made once with the prompt as its instructions makes it
   one paste: its address goes under *One paste: use a Gem*. Nothing leaves the page by itself. Check the dashed
   items, draw the doors (one-way where they are), stairs and lifts ([Survey a floor](walk/EDITOR.md)), then
   **Save site ↓**.
   **Upload it to Nina:** her Settings → **Office map** → *Upload a map*: the site file; choose where her screen
   stands; **Save to Nina**. Nina merges the file into the site she keeps (her Drive, folder **Maps**), by building:
   a building of the same name is replaced, a new one added, hers the file leaves out kept; a file of another site
   replaces hers. A building is merged whole, so one that lacks a floor she has is refused: to add a floor to her
   building, *Download the map she keeps*, open it in the editor (**Open site file**), add the floor, save, upload.
   The directions are then written from the merged site, from that place. Words the office edited stay with a route
   until the map under it changes. A directions file (`nina.routes/1`) is taken as it is.
   Her card's **Edit the map** opens the editor on the map she keeps, straight from her Drive: change a label, a door
   or a floor, then **Save to Nina…**.
2. **The directions.** On the site page, **Save to Nina…** writes the way from her place (where her screen stands) to every
   named room and mark, with a step-free way besides where the shortest takes the stairs
   ([walk/route.js](walk/route.js)). Each is a draft: rewrite any line a visitor would not follow. Rooms it cannot
   reach are listed, so a missing door shows up.
3. **Saved to Nina.** **Save to Nina** keeps the site file and the directions in her Google Drive's folder **Maps**
   (made at the first save). **Open from Nina** takes them back on any device. Your words stay with a route until the
   map under it changes; then the new draft is marked.
4. **Asked the way.** Her tool `directions` finds the place (by its name, or another word such as a room number) and
   she says the office's words. A place it does not know: she names the places it knows and asks.
5. **On the phone.** Her screen draws the route and shows a QR code: her panel's guest session, for an hour. The
   phone page ([web/phone.html](web/phone.html)) shows the steps and the route on each floor, and reaches nothing
   else of hers: no pages, no voice. **Start walking** follows the visitor along it ([web/follow.js](web/follow.js)):
   a dot on the map, the step they are at lit, what to look for next. Their place along the walk is solved as a
   small factor graph (least squares): the steps counted (times a stride it learns), each turn matched to the next
   corner turning that way, and each reference they tap ("I see Building 5": the named signs and rooms the map has
   along the walk) holding them there; a turn that is on no corner ahead is told, not forced. Steps and turns come
   from the phone's motion sensors where the browser gives them (a page on https), else a walking pace; the taps
   always work. The route and where they got to stay on the phone for the session's hour (a reload or a lost Wi-Fi
   keeps them); nothing goes back.

**Needs:** Nina with her Google sign-in (Drive's `drive.file`). For the QR code, her panel's guest sessions
(`web: guests:` in her dialogue config, with `base:` the address phones on the visitors' network reach). Without
them, she still gives the directions and her screen draws them.

**Code:** the module ([mapper/](mapper/), TinyGo, [cmd/nina-mapper](cmd/nina-mapper/main.go)) only looks up and
keeps what the editor published (`nina.routes/1`); the routes are computed in the editor. Checks: `go test ./...`
(the module in Nina's own module host too), `node walk/test_route.cjs`, `node --test walk/test_follow.mjs`, and the browser checks
`walk/test_nina.cjs`, `walk/test_editor.cjs`, `walk/test_catalog.cjs` (Playwright).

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

The [plugin manifest](plugin.yaml) is the plugin above: its module, its tool, its card and the editor. The Python service, the evacuation-poster converter, the belief trial and the rule trial below are earlier prototypes; the plugin does not use them. The Python example assumes trusted input and simulates a reviewed closure in memory. The rule trial does not run inside the office image.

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
