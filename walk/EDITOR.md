# Survey a floor

Open [Map a floor](../web/mapper.html#plan) to crop, rotate or calibrate a photograph, import a reference or match a walk. The **pencil** in the map corner opens the same grid in the editor. Close the panel with **×** for a plain view of the edited map. The original survey remains available under **Floor plan**. The editor works on a copy. Download before loading a different floor or leaving.

The [standalone editor](../web/mapper.html#editor) opens with an invented office. It needs no build or network. Choose **Upload / Open** to load JSON, drag a picture onto the page, or choose **Photo of the plan**. Use **Trace grid locally** for offline line detection. Choose the pencil to inspect a file you opened. **?** shows shortcuts.

## Phone trial

Once the [service environment](../service/README.md) is installed, run this from the repository root.

```sh
private/.venv/bin/python -m service.app --editor-lan
```

Open the printed URL on a phone on the same trusted Wi-Fi. You can specify a private interface with `--editor-lan IP` and change the default port with `--port 8792`. This trial serves only the card, its configuration and staff plan conversion. HTTP exposes the picture and the staff code to anyone able to intercept the connection. Use public test material. For sensitive work use the offline file or an approved HTTPS deployment.

1. Choose **Photo of the plan**. Photograph the whole plan straight on in good light. Avoid glare. The browser may offer the rear camera or a file picker. **Upload / Open** also takes existing pictures.
2. Select **Convert on host**. Enter the separate staff code from the file printed by the server, usually `private/staff.code`. It is created on first LAN start. Keep the Gemini key on the server. Only use this option with plans approved for sharing with Google. The host uses Flash 3.8 by default and offers 3.6. Closing the dialog cancels the browser request. A model call already sent can still complete.
3. Choose **Convert** and watch the elapsed time. The host checks the image, sends pixels to Gemini with the v2 prompt, validates observations and rasterizes them into a floor draft. A failed upload leaves the previous map intact. Successful conversion replaces the whole open map. To add a picture of the same floor, choose **Underlay on this level** instead.
4. Review the dashed items. Use **Download → Building map + editor notes** and reopen the JSON with **Upload / Open**. Reattach underlays with **Reload**. Photos stay out of downloads. Maps still contain sensitive names and geometry. Keep them private.

## Correct the map

Use the vertical icon bar on the left. Hover to see a name and shortcut, or tap to see the tool name and instructions above the map. On phones the inspector sits below the map.

| Key | Action |
| --- | --- |
| V | Select or drag an item. Use the inspector and **Apply changes** to name it, adjust its class or set access. Use team names only. Choose **Level** for site, building, floor and orientation. |
| H | Drag to pan. Alt-drag also pans. Scroll to zoom or use the buttons. **0** fits the floor. |
| W | Tap a cell to toggle its wall. Start a drag on a wall to clear walls, or on floor to add walls. Doors and landings are preserved. Shift forces clearing. |
| S | Drag out a named space. The menu switches to a brush or extends a selected space. Select a space to **Join** with another or **Split** a rectangle off. Joining keeps the selected space's settings. |
| D | Place a door on a boundary. Check whether it opens, its direction, audiences and step-free status. Plan doors start closed. |
| P | Pick start and end. Choose one or both directions. Check the gate settings after moving or removing a stroke. |
| X / M / T | Add an exit, landmark or label. A label is a landmark with text. Record an orientation cue in its inspector. |
| U | Add a stair or lift. Use **+** beside the level switcher to add a floor first. Name both landings and place the second one on the destination level. |
| E | Click an item to remove it or drag to clear cells. Delete removes a selection. |
| R | Pick two cell centres and enter their distance in metres. This resamples the current level to a one-metre grid. Check narrow rooms. Doors that would merge must be resolved first. |

Use **Ctrl+Z** and **Ctrl+Shift+Z** for undo and redo. Esc cancels an active tool. Click a check repeatedly to visit each problem. These are review hints. A neighbouring door does not prove a continuous route. Missing scale, unassigned cells, spaces without a neighbouring gate and questionable passages do not block downloads.

Use **Layers** to compare grid, geometry, names and photos. **Overlay photo** asks for two widely spaced map points and then the same two points on the picture in the same order. This aligns by translation, rotation and uniform scale. It cannot remove perspective distortion. Up to eight pictures per floor can be attached. Adjust opacity independently.

## Interchange

- **Open** accepts `nina.floor/1`, `nina.plan/1`, `nina.walk/1`, the building file and a single wrapped map. The legacy grid's `#` means wall. The editor translates it to `|`. A legacy walk uses one draft cell per step until measured. Save original observations separately.
- **Building map + editor notes** uses the Go `place.File` shape with a top-level `editor` extension. Each level has a storey ID and rows. Positions are zero-based [column, row], downwards from the top left. Levels use array indices. Zones encode containment. Spaces own cells. Gates control doors. Links join levels. Marks locate points. Holds assign teams. The extension stores pin transforms, scale state, passage drawings, cues and source notes. Plan observations start at 0.65 trust, walks at 0.90 and staff edits at 1. Dashed outlines indicate trust below 0.7.
- **Building map only** omits the extension. The world infers movement from floor `.`, hallway `#`, door `+`, landing `<`, walls `|` and `-`, and blank cells outside. A one-way stroke sets the direction of gates it crosses straight through. A line alone cannot enforce one-way movement. Review flagged strokes. Standalone arrows, image pins, names of landings and editor-only evidence need the default download.
- **Staff events** is a JSON array with a full `map_edit` followed by applicable `map_told` rows for audience, closure and step-free assertions. These are staff assertions. Check every level first. No upload publishes a route or modifies a running world.
- A draft keeps the input resolution. For a known non-metre grid choose the conversion button in **Level**. Until calibrated to one metre, `metres_per_cell` is 0 and the editor keeps the source pitch when known. Go treats 0 as the default. Do not rely on distances or apply staff events before calibration.

## Developer checks

```sh
python3 walk/build.py
node walk/test_level.cjs
node walk/test_editor.cjs
bash walk/test_place.sh
private/.venv/bin/python -m unittest service.test_service evacuation.test_converter
private/.venv/bin/python -m service.browser_test
```

The browser tests use Playwright with Chromium and optional `CHROME`. The service tests use invented data and an injected extractor. Install the service test dependencies for QR decoding. The Go test reads a revision of the local metis-worlds repository through git archive. Set `METIS_WORLDS` and `PLACE_REVISION` to override. Pass additional JSON files as arguments to check actual downloads. The bundled HTML must be regenerated after editing the sources in walk/.
