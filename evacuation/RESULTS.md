# Evacuation poster prompt trials · 16 December 2026

**Use [v2](v2.txt) for staff transcription.** On six labelled posters it matched 13 of 27 directed runs and produced 28 unmatched runs. That leaves too much uncertainty for unattended navigation. The results describe one tuning set and one successful response per available image and prompt. No holdout accuracy or repeatability is implied.

## Method

The [source register](SOURCES.md) lists 19 examples. Six openly licensed posters received manual annotations before inspecting model answers. The sample includes German diagrams and Asian hotel and residential or arcade plans. The UK, US, Romanian and hand-drawn examples were inspected only. Their performance is unknown.

Count enclosed rooms, continuous hallways, stair cores and lift shafts by kind and centre. Count marked floor exits, including distinct marked accesses to an exit stair. Exclude legend and inset symbols, equipment, windows and assembly signs from exits. Trace a row of same-direction arrows as one run, splitting at turns and branches. Exclude arrows embedded in sign icons. Do not assign direction to shading alone.

The [scorer](score.py) uses maximum one-to-one matching in normalized whole-image coordinates. Space centres must have the same kind and be within 50 units. Exit centres must be within 45. Directed runs must have corresponding tails and tips within 65 each and differ in heading by at most 45 degrees. These tolerances allow drawing error and can also credit a nearby wrong mark. The raw response is scored before deduplication, graph compilation or any hand repair. This measures location and direction agreement. It does not evaluate walls, doors, sign typing, access, walkability or end-to-end route correctness.

## Results

All scored calls used Gemini 3.6 Flash through the same schema and image preparation. Spaces and exits show matches / labelled (predicted). Runs show matches / predicted / labelled. Precision divides matches by predictions. Recall divides by labelled. Totals pool counts. A dash means undefined or unavailable. Missing responses are excluded.

| Prompt | Plan | Spaces | Exits | Runs | Precision | Recall |
|---|---|---|---|---|---|---|
| v1 | frp | 20/24 (26) | 0/3 (0) | 0/14/3 | 0.0% | 0.0% |
| v1 | din | 13/14 (15) | 1/2 (1) | 1/8/5 | 12.5% | 20.0% |
| v1 | hotel | 8/9 (8) | 0/2 (0) | 0/1/3 | 0.0% | 0.0% |
| v1 | hk2 | 22/25 (25) | 2/2 (3) | 2/15/8 | 13.3% | 25.0% |
| v1 | de | 15/16 (16) | 3/4 (4) | 0/0/0 | — | — |
| v1 | hk | 6/9 (11) | 2/2 (2) | 2/13/8 | 15.4% | 25.0% |
| v1 | scored | 84/97 (101) | 8/15 (10) | 5/51/27 | 9.8% | 18.5% |
| v2 | frp | 21/24 (27) | 3/3 (3) | 2/5/3 | 40.0% | 66.7% |
| v2 | din | 13/14 (14) | 1/2 (1) | 3/7/5 | 42.9% | 60.0% |
| v2 | hotel | 7/9 (7) | 0/2 (0) | 1/1/3 | 100.0% | 33.3% |
| v2 | hk2 | 22/25 (25) | 2/2 (3) | 3/15/8 | 20.0% | 37.5% |
| v2 | de | 16/16 (17) | 3/4 (4) | 0/0/0 | — | — |
| v2 | hk | 6/9 (10) | 2/2 (3) | 4/13/8 | 30.8% | 50.0% |
| v2 | scored | 85/97 (100) | 11/15 (14) | 13/41/27 | 31.7% | 48.1% |
| v3 | frp | missing | — | — | — | — |
| v3 | din | missing | — | — | — | — |
| v3 | hotel | 8/9 (9) | 1/2 (1) | 1/1/3 | 100.0% | 33.3% |
| v3 | hk2 | 21/25 (25) | 2/2 (3) | 2/10/8 | 20.0% | 25.0% |
| v3 | de | 15/16 (16) | 3/4 (4) | 0/0/0 | — | — |
| v3 | hk | 5/9 (9) | 2/2 (2) | 3/13/8 | 23.1% | 37.5% |
| v3 | scored | 49/59 (59) | 8/10 (10) | 6/24/19 | 25.0% | 31.6% |

[Baseline v1](v1.txt) often returned a separate segment per printed icon. V2 specifies how to group repeated marks, distinguish the legend, handle stair entries and preserve shared junctions. [V3](v3.txt) starts with the arrowheads and gives explicit axis examples. On the four common plans (hotel, hk2, de, hk), v1 scored 4/29/19, v2 scored 8/29/19 and v3 scored 6/24/19. V3 improved exit matches on this subset from 7 to 8 of 10 but lost directed runs.

## Failures worth retaining

- **frp** · V1 fragmented the three reference runs into 14 predictions with no matches and missed every exit. V2 recovered three exits and two runs. No predicted run met an exit exactly.
- **din and hotel** · V2 missed one of two marked exits on din and both hotel endpoints. The one correct dotted hotel run gives 100% precision with just 33.3% recall.
- **hk2 and hk** · Branches, short runs, perspective and direction errors remain. On hk2 only three of 15 v2 runs met both endpoint and heading tests. A route cannot be repaired by orienting every stroke toward the nearest exit.
- **de** · All three prompts correctly returned no route arrows for a shaded diagram with sign icons. V2 matched three of four exits despite returning four candidates.
- **Connectivity** · Of 41 v2 runs, 32 had no exact directed chain to an observed endpoint. Some stop slightly short of an exit or meet another stroke mid-segment. Keep them visible for review. The nine reaching a target still need independent arrowhead checks.
- **Availability** · The first Gemini 3.8 Flash baseline batch produced four timeouts and two HTTP 503 responses. Switching the entire comparison to 3.6 Flash yielded six usable v1 and six v2 responses after retries. V3 lost frp and din after HTTP 503 responses and a daily quota limit. These failures have no accuracy score.

## Repeat locally

The images, labels and model answers stay under ignored `private/evac/`. The source register gives the original hashes. A fresh checkout requires manual annotations or access to the private set. For each plan ID, `gold.json` contains arrays keyed by room, hallway, stairwell, elevator_shaft and exits (centre pairs), and arrows (tail and tip quadruples). All arrays are required, including empty ones. Preserve the same labels across versions.

```sh
# Live example for one cleared public input. Use a fresh prefix on repeat trials.
python -m evacuation.extract private/evac/frp.img private/evac/repeat-v2-frp.json --version v2 --model gemini-3.6-flash

# Offline scoring of existing <prefix>-<id>.json observations
python -m evacuation.score private/evac/gold.json v36-v1 v36-v2 v36-v3
python -m evacuation.score private/evac/gold.json v36-v1 v36-v2 v36-v3 --paired
```
