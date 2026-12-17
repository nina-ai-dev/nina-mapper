# Survey a floor

## Site catalog

Open [Floor plan](../web/mapper.html#plan). The site, building and selected floor share one card. On a phone the tree button switches between the hierarchy and the current view. The breadcrumb takes you back up a level.

1. Name the site and select **Create site**. Choose **Add building**, name it and specify a floor number or an inclusive range. For example, `-2:3` creates −2, −1, 0, 1, 2 and 3. Floor 0 is ground. **Add floors** appends a different number or range to this building. Each building can have up to 64 floors.
2. Select a floor to photograph an evacuation plan, upload a scan or an existing single-floor draft, or draw from scratch. Use the host conversion steps below. Imports replace only the chosen floor and preserve its number. Remove any vertical links on that floor before replacing the plan. Links stay within one building.
3. Use the **pencil** for changes and **×** for the plain map. On phones **Inspector** replaces the drawing temporarily. Choose **Map** to return. The site and building catalog have no drawing tools.
4. Choose **Save site** to download the whole project. Open it again with **Open site file**. Drafts are held in this tab until downloaded. Photos remain outside the file. **Export** on a mapped floor exports just the active building, including placeholders for pending floors. Verify all levels before using a building export.
5. The `nina.site/1` file wraps independent building drafts under `buildings` with a site `name`. Each has a site, building and storey hierarchy. IDs are local to the building. A floor's `editor.floors[i].number` is separate from index `i` so adding floors preserves existing link endpoints. A pending floor has a blank one-cell placeholder until its first import. Connections between buildings are outside this version.

Use **Single floor tools** from the site page to crop or rotate a picture, paste a reference, calibrate or match a walk. Save the draft and import it into the target floor. Generated previews still open directly on the embedded grid.

The [standalone editor](../web/mapper.html#editor) opens with an invented office. It needs no build or network. Choose **Upload / Open** to load JSON, drag a picture onto the page, or choose **Photo of the plan**. Use **Trace grid locally** for offline line detection. Choose the pencil to inspect a file you opened. **?** shows shortcuts.

## Place buildings on a public map

1. Open a site in [the hosted catalog](http://127.0.0.1:8791/#plan). Search for a public street address with the city, or enter decimal coordinates as `latitude, longitude`. Select the correct match. The blue dot marks the address. Drag to pan and use + or − to zoom. The home button returns to the address.
2. **Add building** creates the record and prompts for a tap on the map. For a building already in the catalog, select its name and use **Place pin**. Use **Move** and tap the new location to correct it. Removing a pin preserves the building and floor plans.
3. Tap a named marker or select a building and choose **Floors**. Select the floor to open its map or add a scan. The breadcrumb returns to the site. Save with **Save site**. Older projects can add a location at any time.

The optional `geography` field in `nina.site/1` stores the address, anchor, view and markers in degrees. Each marker references the unique building name in this site. A marker indicates a building location. It gives no entrance, walking path or visitor permission.

**Network use.** Find sends only the submitted address to [Photon](https://github.com/komoot/photon#demo-server) for occasional site setup. Coordinates bypass address search. Displaying the map, including reopening a saved site, loads visible tiles from [OpenStreetMap](https://operations.osmfoundation.org/policies/tiles/), which reveals the general area. The overlay labels and indoor drawings stay local. The site file excludes tile images. The offline HTML still supports the catalog and coordinate markers without street tiles. Use your own services for sustained or private deployments.

Map and geocoding data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL.

## Phone trial

Once the [service environment](../service/README.md) is installed, run this from the repository root.

```sh
private/.venv/bin/python -m service.app --editor-lan
```

Open the printed URL on a phone on the same trusted Wi-Fi. You can specify a private interface with `--editor-lan IP` and change the default port with `--port 8792`. This trial serves only the card, its configuration and staff plan conversion. HTTP exposes the picture and the staff code to anyone able to intercept the connection. Use public test material. For sensitive work use the offline file or an approved HTTPS deployment.

1. Choose **Photograph evacuation plan** on the target floor, or **Scan** to replace a plan. Photograph the whole plan straight on in good light. Avoid glare. The browser may offer the rear camera or a file picker. **Upload scan or floor file** also takes existing pictures.
2. Select **Convert on host**. On the LAN, enter the separate staff code from the file printed by the server, usually `private/staff.code`. A [local preview](../service/README.md) started with `--local-staff` skips this prompt on the host. It is created on first LAN start. Keep the Gemini key on the server. Only use this option with plans approved for sharing with Google. The host uses Flash 3.8 by default and offers 3.6. Closing the dialog cancels the browser request. A model call already sent can still complete.
3. Choose **Convert** and watch the elapsed time. The host checks the image, sends pixels to Gemini with the v2 prompt, validates observations and rasterizes them into a floor draft. A failed upload leaves the previous map intact. In standalone mode successful conversion replaces the whole open map. In a site it affects only the selected floor. To add a picture of the same floor, choose **Underlay on this level** instead.
4. Review the dashed items. Use **Save site** for the complete site. In standalone mode use **Download → Building map + editor notes** and reopen the JSON with **Upload / Open**. Reattach underlays with **Reload**. Photos stay out of downloads. Maps still contain sensitive names and geometry. Keep them private.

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
node walk/test_catalog.cjs
node walk/test_site_map.cjs
bash walk/test_place.sh
private/.venv/bin/python -m unittest service.test_service evacuation.test_converter
private/.venv/bin/python -m service.browser_test
```

The browser tests use Playwright with Chromium and optional `CHROME`. The service tests use invented data and an injected extractor. Install the service test dependencies for QR decoding. The Go test reads a revision of the local metis-worlds repository through git archive. Set `METIS_WORLDS` and `PLACE_REVISION` to override. Pass additional JSON files as arguments to check actual downloads. The bundled HTML must be regenerated after editing the sources in walk/.
