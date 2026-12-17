# Office map card and phone survey

[Open the card](../web/mapper.html) · [See the Nina kiosk preview](card-preview.png) · [Office ontology](../ONTOLOGY.md)

For a floor picture or a ChatGPT reference, follow the [technician guide](TECHNICIAN.md). Under **Floor plan**, choose **Single floor tools**. This view estimates relative turns and matches walks to the grid. The separate **Walk survey** tab below works without a plan.

## Two ways to try it

**Follow an example.** Open `web/mapper.html` in a browser. Choose Cedar, select the East lift, then advance to Green landing. The map changes from G to L1. Read the facing cue and select Cedar to check its capacity. Try Birch for an outdoor crossing to B. The white marker follows your selection. It has no knowledge of the phone's position. All three routes begin at reception in a fictional office.

**Make a walk and replay it.**

1. Select **Walk survey → Try 12 steps → Mark segment**. This draws a synthetic segment from Reception to Blue clock. The starting reference for map up is Garden exit. The first walk goes right on the sketch.
2. Select **Left**, enter 6 steps, set the next sign to “East lift” and choose **Lift**. Record “Green sign” on the left as you arrive. Mark the segment. Turning left after walking right on the sketch now takes you up.
3. **Export draft** downloads `office-walk-draft.json`. Check the download before clearing. Use **Clear walk** and **Reopen a draft for staff review**. Select Blue clock to see the turn. Advance to East lift to check the arrival landmark.
4. Switch to **Visitor route**. The private walk never changes the three examples. A staff member can independently retrace a draft using **Next mark**. A mark labelled “Blocked” is evidence to inspect, never an instruction to cross.

Use the ordered list to select repeated locations when markers overlap. Intersecting lines and coincident endpoints on a rough sketch do not connect walks. The list preserves their order.

## Walk a real floor

Use a staff phone with the page served over trusted HTTPS for motion. Open the full map in the phone browser if the embedded panel cannot grant motion permission. The [browser motion API](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent) supplies acceleration including gravity. Some browsers also require an [explicit request from a user gesture](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/requestPermission_static). The **Start motion** button handles this request. A manual count works offline, when permission is denied or if samples stop.

* Enter the site, building, printed floor label, starting sign and a stable reference for map up, such as a signed exit visible from the start. Map up stays fixed for the walk. It need not be north.
* Set the first direction relative to that reference. Start motion, keep the phone steady for a straight walk and stop motion when stationary at the next decision point. Check the estimated count. Typing a correction records its source as manual.
* Record the sign, place type, any barrier, landmark and its side **on arrival before turning**. Mark the segment. Pick the next turn relative to the direction you just walked. Turn controls always extend the last mark, even while looking at an earlier mark.
* Use **Undo** to correct the last segment. Export at the end of one floor. Start a new draft for another floor. Match the two lift or stair landings during review. A draft holds up to 24 segments, 200 steps per segment and 400 steps total.

The page keeps drafts in memory and exports only marked segments. Leaving the survey or hiding the page stops motion. The Walk survey tab sends no observations to a server and collects no camera images, GPS or raw sensor log. The separate Floor plan tab offers an explicit upload when Gemini is configured. The staff tab is a preview, with no user authentication. Anyone with the same open page can inspect the draft. Clear it before handing over a device and protect the downloaded file. Reloading or replacing the card can discard unsaved marks.

### What the phone measures

[steps.js](steps.js) takes the acceleration magnitude, subtracts a moving baseline with a 700 ms time constant, and counts upward crossings of 1.25 m/s². It rearms below 0.3 m/s² and requires 320 ms between peaks. These are trial settings. Each leg draws one cell per two steps rounded up. Directions are restricted to quarter turns. The sensor supplies no bearing, distance in metres, door recognition or floor changes. The user supplies those location references.

Test a phone with a minute of standing still, three manually counted walks along the same corridor and a return walk. Repeat with the usual carrying position. Record false counts and signed errors. Fall back to manual entry if counts vary enough to obscure a turn. Check every sign from its actual approach. The automated tests use simulated readings. No physical phone accuracy has been established.

Camera odometry is a possible separate experiment. It would need a way to establish scale, check tracking quality, recover at signed anchors and handle workplace camera restrictions. A future adapter could propose a relative turn and translation with uncertainty for each leg, discard frames locally and request confirmation at each mark. The current card needs no camera access.

## What connects the two modes

The [builder](build.py) calls the [Python router](../example/example.py) at a fixed time in example revision 12 and checks each public directed movement against the illustration. It adds hand-authored schematic positions and facing cues. Offline visitor mode reads this embedded result. The [companion service](../service/README.md) can supply an operator-reviewed route catalog and QR links. There is no live outage feed. [navigation.js](navigation.js) switches floor views, selects signs and renders their facts. [survey.js](survey.js) draws the ordered sketch and handles the motion session and file exchange.

The display uses MiniHack's `WorldMap` and `Viewport` from `metis-worlds/minihack/web` (tested at `bae4d8e`). Unknown cells remain blank. The bundle includes the upstream notice and license. No game tiles are needed. [The grid probe](test_grid.py) demonstrates why routing remains separate. On a five-cell L, MiniHack's grid permits a diagonal that nobody walked and classifies every cell as a frontier. Mapper chooses only reviewed passages that meet the visitor's constraints.

A `nina.walk/1` file carries an unreviewed sequence. Its first sign is `origin`. Each subsequent leg begins at the preceding label. The file states map-relative headings, so a change of heading can be replayed as a relative turn. Here is a single recorded leg.

```json
{
  "format": "nina.walk/1", "state": "unreviewed",
  "site": "Mill", "building": "A", "floor": "G",
  "origin": "Reception", "reference": "Garden exit",
  "legs": [
    {"label":"Blue clock", "steps":12, "heading":"right", "source":"synthetic",
     "kind":"Junction", "barrier":"Unknown", "landmark":"", "side":"Ahead"}
  ]
}
```

**Handoff for publication is future work.** A staff importer should reject synthetic trials, assign an evidence ID and receipt time, ask for the walk time, and resolve each sign against the site, building and floor. Ambiguous signs stay pending. Store the sequence as [survey legs](../field.yaml) and keep the original file as one source. A reviewer walks the proposed direction, checks the destination, approach cue, visibility, restrictions and accessibility, then submits a directed passage for [Metis review](../DESIGN.md). Check the reverse approach separately. Only the published graph can feed visitor routing. An imported file cannot grant approval.

## Nina integration and reproducible checks

The [manifest](../plugin.yaml) loads [cards.json](../web/cards.json) and [the Nina card](../web/mapper-card.js). For a local Nina deployment, the plugin entry in the existing deployment plugin list would be

```yaml
plugins:
  - name: mapper
    path: ../nina-mapper   # this checkout, beside nina-live
```

The compact card shows a preview. The full Office map opens visitor mode and settings opens the walk form. The web part is self-contained. No live configuration was changed. The tool definitions under `contract/` are separate proposals.

Run from the plugin root. Python needs PyYAML and the local Metis worlds checkout. Override `METIS_WORLDS` if it is outside `~/repo/perotheia-packages/metis-worlds`. The two Node checks need Playwright with Chromium. Set `CHROME` to an existing executable to override its browser. The card check uses the real UI scripts from the sibling `nina-kiosk` checkout through intercepted browser requests.

```sh
python3 walk/build.py
python3 walk/test_grid.py
node walk/test_browser.cjs
PREVIEW="$PWD/walk/card-preview.png" node walk/test_card.cjs
./check.sh
```

Edit the files under `walk/` and rebuild. The generated HTML can be copied to another device without the source checkouts.
