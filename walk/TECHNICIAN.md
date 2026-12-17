# Prepare a floor reference for Nina

For a posted evacuation diagram, use the [staff transcription workflow](../evacuation/README.md) to review printed arrows, exits and uncertain connections alongside the picture.

The [reusable prompt](prompt.txt) works with a photo alone. For an assistant with access to this checkout, attach the picture and use this version. Replace the three location fields with known identifiers if available.

> Work from the root of nina-mapper. Read walk/prompt.txt for the exchange format, walk/reference.js for the compiler, walk/floor-core.js for the draft checks and example/evacuation/plan.json for a worked example. Use the attached floor plan as the sole source of this floor's geometry. Site [ ], building [ ], floor [ ]. Leave missing identifiers empty.
>
> Follow the prompt's geometry and uncertainty rules. Save your result in a new folder under private/ as plan.json. Record which printed lengths establish scale, other dimensions used as checks, approximate walls, uncertain openings and orientation in review.md. Keep the original photo out of web/. Run node walk/convert.cjs private/FLOOR/plan.json private/FLOOR --preview with the actual folder name. Fix any errors and compare the resulting map.txt to the photograph visually. Trace a plausible walk from the hall, listing its tentative doors. Keep unconfirmed gaps closed. Give me the preview path and any points a person must check. Do not edit the validator to make a plan pass. Do not publish.

## Import and annotate

Open [Mapper](../web/mapper.html#plan) and choose **Single floor tools**. Expand **Paste a floor reference from ChatGPT**. The copy button supplies the same prompt as this checkout. Send it with the picture only if the picture can be shared with that service. Paste the JSON and press **Use reference**. The paste workflow is local. To extract a picture inside the hosted card, use the [Gemini service instructions](../service/README.md). In this panel, **Send crop to Gemini** uploads the crop. The [surveyor editor](EDITOR.md) also offers **Convert on host** for a full picture.

1. Check the printed dimensions, orientation, site, building and floor. These fields are descriptive until a steward binds them to stable IDs. Set the start just inside the entrance.
2. Select **Place or edit label** and tap the grid, or click a name below it. Enter the name and a landmark, then **Update label**. An empty name removes that label. Use wall, door and unknown tools to fix the drawing. Pan and zoom for narrow openings. Undo reverses the latest plan edits. A saved walk prevents wall edits across it until the walk is removed.
3. For an editable file use **Save → Export floor draft**. Reopen it from **Save** or paste the draft back into the reference box. Preserve the source JSON separately. Edited grids may contain shapes that the compact box format cannot express.
4. The **MiniHack JSON** export needs a start. Its grid can be passed directly to MiniHack's `WorldMap.load`. The **Text map** uses `-` and `|` for walls, `.` for possible floor, `+` for candidate openings, `@` for start, and blanks for unknown. These are schematic views. `floor.json` retains the annotations and walks.

### Run locally with the sources

Node 22 was used for the converter. No npm dependencies are needed for compilation. The directory argument is optional. Supplying it overwrites the generated files of the same names. Use a fresh private directory for each new plan.

```sh
node walk/convert.cjs example/evacuation/plan.json
node walk/convert.cjs example/evacuation/plan.json private/evacuation --preview
node walk/test_floor.cjs
```

Open `private/evacuation/preview.html` in a browser. Regenerate older previews to pick up the pencil. A draft with no start can use `--preview` and skips writing world.json. Use an empty output folder to avoid confusing an older world export with this draft. **Compare image** lets you reattach the original picture. The generated preview embeds the draft, so keep it with the same audience as the plan. The main plugin page only embeds a synthetic example. For a raw `nina.floor/1` file the CLI performs the same validation before export. The source [compiler](reference.js) and [validator](floor-core.js) are shared with the browser.

## Local conversion from a photograph

Choose **Floor picture**. Rotate the source until the walls are horizontal and vertical. **Crop** takes two opposite corner taps on the picture. **Set scale** takes two endpoints of one printed dimension. Enter its length in metres and the desired metres per cell. Select **Convert** and toggle **Compare image**. The source overlay is available in this tab until replaced. Without calibration the grid width controls the conversion and the result is explicitly unscaled.

The [line detector](scan.js) computes pixels per cell as the distance between the two clicked pixels divided by the known length, multiplied by metres per cell. It scans for long dark horizontal and vertical strokes at five nearby slopes, drops small isolated components, and projects the remaining strokes onto square cells. Raising sensitivity admits lighter strokes. It accepts a crop up to 64 × 80 cells. Phone perspective, lettering, window frames, double walls and short lines can produce errors. The scale is uniform. Check it against another dimension near the far edge. If it varies substantially, use a flatter photograph or the measured box input.

The detector classifies unmarked paper as potential floor. Check the perimeter first, fill gaps and mark uncertain areas as unknown. Use a wall to close off margins or printed gaps. A door is a possible crossing. Seeing white paper cannot prove access. Graphic conversion does not determine room identities. The [worked example](../example/evacuation/README.md) shows a manual transcription of a public evacuation diagram.

## Match walks to the floor

Use **Calibrate from two points** with a manually counted straight stretch. Enter its step count before tapping its two ends. This estimates cells per step independently of the drawing scale. Initially a metric plan assumes a 0.70 m step. Replace the assumption with the person's measured count.

Choose **Walk**, set the initial direction, then record one straight leg per stop. Count manually or start motion before turning, hold the screen up with the phone top forward and stop at each sign. The [motion API](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent/rotationRate) exposes angular velocity. Following the [W3C rotation convention](https://www.w3.org/TR/orientation-event/#rotationrate), the flat-phone trial integrates the negative Z rotation rate for clockwise-positive turns. A missing sample axis, substantial tilt or a gap over 300 ms invalidates the turn estimate. Check each estimate and use manual turns on browsers without motion support. Raw samples are discarded. See the [step counter notes](README.md#what-the-phone-measures).

For each new leg [matchWalk](floor-core.js) revisits previous bends. It tests straight moves through floor or candidate openings, stops at walls and unknown cells, and admits headings within 60° of the observed turn. Length tolerance is the greater of 1.05 cells and 28% of the expected count times cells per step. Scores add squared normalized length and angle errors, using 40° as the angular scale. It keeps at most two histories per endpoint and heading and 96 overall. These are heuristic bounds. The displayed count is the number of retained alternatives. One match still needs verification.

Compare alternatives or pin a known endpoint. Add labels and approach cues. **Keep this walk locally** records the chosen hypothesis. Walk the reverse direction separately. Repeated walks overlay the same grid and retain their own cues. They never confirm doors automatically. The limit is 24 legs per walk and 30 saved walks per draft. Export before closing.

## Review and handoff

The [field model](../field.yaml) gives the future provider a place for each part of the survey. Resolve site, building and storey against known IDs. Give the draft its own floor plan revision and coordinate frame. Groups of boxes can describe one space. An internal seam in a hall needs no door entity. Inspect genuine portals on both sides. Store each walk as observations with approach-dependent cues. Require explicit public visibility, operating conditions, mobility review and a checked directed passage before [publication](../DESIGN.md). No import path in this card grants those permissions. Staff previews have no authentication or hosted storage.

After editing browser sources run `python3 walk/build.py`. With the [browser test prerequisites](README.md#nina-integration-and-reproducible-checks), run `node walk/test_plan_browser.cjs`.
