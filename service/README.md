# Gemini floor extraction and visitor QR handoff

The Nina card can use this companion over the same origin. Opening the HTML directly still works for local surveys. It does not enable Gemini or QR handoff. The phone page is a separate document with no staff controls.

[Phone preview](phone-preview.png) · [Floor editing guide](../walk/TECHNICIAN.md) · [Server](app.py) · [Geometry conversion](vision.py)

## Run on a staff machine

From the repository root, use Python 3.10 or later. These commands create a virtual environment and a private Mapper access code. The exclusive file creation preserves an existing code. Keep the code separate from Google's API key.

```sh
mkdir -p private
python3 -m venv private/.venv
private/.venv/bin/python -m pip install -r service/requirements.txt
(umask 077; private/.venv/bin/python -c 'from pathlib import Path; import secrets; p=Path("private/staff.code"); p.exists() or p.open("x").write(secrets.token_urlsafe(24))')
private/.venv/bin/python -m service.app --staff-file private/staff.code
```

Open [the loopback preview](http://127.0.0.1:8791). No apartment plan or private file is served. Without `--catalog` this uses the three synthetic office routes. Without `--staff-file` extraction is disabled. Read the access code locally from the file using a trusted editor. Do not enter a Google API key in the card.

To skip code entry on a trusted single-user workstation, launch the local preview with the following command.

```sh
private/.venv/bin/python -m service.app --staff-file private/staff.code --local-staff
```

Open [the floor catalog](http://127.0.0.1:8791/#plan) or [localhost](http://localhost:8791/#plan). This option trusts users and processes on the host. The server checks its staff file and accepts conversion requests from the loopback interface with matching browser origin and host. The browser receives no staff code. Keep this listener off proxies and tunnels. The option is incompatible with `--origin` and `--editor-lan`. Those modes still require a staff code.

For the [surveyor editor](../walk/EDITOR.md), use [the site catalog](http://127.0.0.1:8791/#plan) or run `private/.venv/bin/python -m service.app --editor-lan` for a trusted Wi-Fi trial with public material. This prints the phone URL. The new staff-only `POST /mapper-api/plan` takes the picture and optional model, and returns a validated floor draft. The phone trial uses HTTP and excludes visitor routes and QR handoff. The normal listener remains on loopback.

**Try Gemini.** Select Floor plan → Single floor tools, choose the picture, rotate, crop and set a scale using a known printed length. Open **Extract with Gemini Flash**, enter the Mapper staff code if prompted, then choose **Send crop to Gemini**. Only this action sends the crop. A smaller side length than 32 pixels, grid overflow, invalid geometry or a room with no interior cells can cause rejection. The original drawing and current draft remain available on failure. Use **Convert** for local line detection.

The backend reads Nina's owner-only `~/.config/fsttm/gemini.key`. Set `MAPPER_GEMINI_KEY_FILE` for another file. Rotate the staff code by replacing its file. The access check reads it per request. Protect the staff UI and extraction endpoint with the deployment's existing staff controls as well. Any person at an open shared card can read unexported drafts.

The server sends the selected crop as a metadata-free PNG to [Gemini 3.8 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-3.8-flash). Google lists a [free tier and different data-use conditions by tier](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.8-flash). Confirm permission and project terms before sending sensitive plans. The service does not check billing or automatically retry. The crop is sent without site metadata, draft contents or staff credentials. Visible text inside the crop is still part of the picture.

Gemini returns room polygons, solid wall segments and candidate internal gaps in normalized coordinates. The server validates coordinates and bounds. It fills room interiors, leaves overlapping interiors unknown, paints wall segments, then opens a wall cell only where the model marked a gap and different room interiors are on opposite sides. Collapsed rooms are rejected. Compare the image, check skipped openings and set a start. The exported draft retains geometry and scale metadata, so the same geometry can be rasterized again using `raster(geometry, cols, rows, metres)`. A new model call may produce different geometry. No plan import publishes routes.

## Serve a QR code to a phone

Select a destination, then **Continue on your phone**. The visitor scans the QR with the phone's camera app and opens the link in their regular browser. A loopback link only works on that same machine. To serve actual phones use a trusted HTTPS origin reachable on the visitor network. This repository does not provision DNS, certificates or tunnels.

```sh
private/.venv/bin/python -m service.app --origin https://office.example.org \
  --staff-file private/staff.code --catalog private/published.json
```

Point the matching routes on Nina's HTTPS front end at the local listener. For example, inside an existing Caddy site block the following routes forward the companion paths. Keep the existing handler for Nina's plugin assets. A standalone kiosk can instead proxy the card at /plugins/mapper/mapper.html to the same listener.

```caddyfile
@visitor path /breadcrumbs /breadcrumbs/client.js /mapper-api/resolve
reverse_proxy @visitor 127.0.0.1:8791
@kiosk path /mapper-api/routes /mapper-api/breadcrumbs /mapper-api/extract
reverse_proxy @kiosk 127.0.0.1:8791
```

Allow the visitor paths without a Nina login. Scope the kiosk paths to reception and staff. Apply rate limits, preserve the origin, allow the upload size and a 130-second extraction timeout, and disable logging of request bodies or Authorization headers. Run one process because route tickets live in memory. Restarting clears tickets. The QR contains an opaque random fragment. The phone removes the fragment from its address bar and sends the ticket in a POST body. Links are bearer links, reusable for up to five minutes. Scanning again is necessary after a full reload.

| Request | Result |
|---|---|
| GET /mapper-api/routes | Public kiosk route choices, revisions and feature flags |
| POST /mapper-api/breadcrumbs | Exact destination key and revision in, QR PNG data URL, expiry and link out |
| GET /breadcrumbs | Visitor-only page |
| POST /mapper-api/resolve | Ticket in, current route signs and remaining seconds out. HTTP 410 for changed, withdrawn or expired routes |
| POST /mapper-api/extract | Mapper staff bearer code, multipart picture, cols, rows and optional metres in. An unreviewed nina.floor/1 draft out |

For Nina's task handler, choose an exact destination from the route list. Clarify duplicate names before issuing the QR. In demo mode an example request body is `{"destination":"Cedar · Building A","revision":12}`. Display the returned QR at reception. No ticket, phone sensor values or private map data need to enter the LLM prompt.

### Reviewed catalog

A trusted operator or publishing service supplies the file. The card cannot write it. The example below is deliberately expired. Use a real Unix expiry in seconds from the inspection, with enough time left to complete the route. Replace the file atomically on a change. Only published, public, confirmed, step-free routes with public stops are eligible. The file is the operator's attestation. This handoff does not verify physical conditions itself.

```json
{
  "state":"published", "expires":0,
  "routes":{
    "Blue clock · Building A":{
      "revision":12, "seconds":15, "public":true, "confirmed":true, "step_free":true,
      "stops":[
        {"public":true,"x":0,"y":0,"label":"Reception","site":"Mill","building":"A","floor":"G","kind":"reception","cue":"Start at reception.","facing":"Face the blue line.","steps_from_here":18},
        {"public":true,"x":5,"y":0,"label":"Blue clock","site":"Mill","building":"A","floor":"G","kind":"corridor","cue":"Follow the blue line to the clock.","facing":"Check the clock sign."}
      ]
    }
  }
}
```

Coordinates are schematic integers from −100 to 100. Give every bend and floor change a stop. A stop's cue is the instruction for reaching it. Its facing text orients the visitor before leaving it. Omit step estimates when unknown or riding a lift. Trips are limited to five minutes. Longer trips need another handoff point. Withdrawal is checked on scan, on advance, when returning to the foreground and about every 30 seconds. Use a fresh route if the network fails.

The visitor can navigate using the signs alone. [Browser motion](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent) is optional and starts only on a tap. Hold the phone flat with its top forward. Estimated steps and turn angles reset at each confirmed sign. Hiding the page pauses motion. A count never advances a visitor or identifies their location. There is no native Android bridge.

## Checks

```sh
private/.venv/bin/python -m pip install --only-binary=:all: zxing-cpp
private/.venv/bin/python -m unittest service.test_service
private/.venv/bin/python -m service.browser_test
```

The browser check needs Playwright and Chromium as in the [card checks](../walk/README.md). It injects geometry and sensor samples. The service tests decode a real QR PNG. The optional command `private/.venv/bin/python -m service.smoke` sends a **synthetic two-room plan** to Google using the configured key and may count against quota. It never uses the apartment example.
