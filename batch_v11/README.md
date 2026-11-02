# Generation performance and connected areas

Independent performance edition on **http://127.0.0.1:47853/**, gallery at
`/gallery.html`. V10 remains frozen and available on 47852. This edition retains
192 m scenes, nine 2048-square ground tiles, 32 pixels/metre, 48 Cycles samples,
the existing materials and transparent bridge passes. It copies the v10 isolated
vehicle runtime; it does not change the separate RacingVibes checkout.

Current identity: **performance-v11.9**. Earlier development identities, their
builds and diagnostics are retained. The viewer now imports one app module under
one URL, preventing duplicate driving loops and restoring strict pause behavior.

V11.8 fixes location fallback delivery: progress retains the original rejection,
nearby attempt count and elapsed time; successful alternatives open the drive,
resume it and focus its controls. Known tunnel failures from older jobs are
reused while generation-model hashes match, even if their old retry flag was
incorrect. Existing accepted images retain their original bake identities.
`alexanderplatz-verification.json` records the actual selection, cached nearby
result and keyboard driving; no tunnel support or exact-square build is claimed.

V11.9 permits surface scenes containing mapped underground roads. Tunnel ways are
retained as explicit `surface_only_omission` records with source tags, and omitted
from the supporting road network rather than rejecting the crop. Existing aligned
baseline removal keeps them out of ground carriageways; crossing surface roads
remain separate. This does not add underground driving, portal geometry or tunnel
ceilings, and does not place artificial barriers across roads above a tunnel.
The viewer states when underground sections were omitted. Other unsupported bridge
and ambiguous-layer checks remain in force; layer numbers are not metric heights.

## Performance work

`performance.py` defines an instrumented `baseline` and `fast` policy. The fast
policy bypasses polygon intersections/tessellation for full canonical terrain
cells, constructs roof fittings with Blender's data API, avoids repeated scene
object scans, omits unused leaf UVs, retains render data between passes and uses
three encoding workers. WebP quality 95 / method 6 and lossless bridge alpha are
unchanged. Rendering remains serial, with four Blender CPU threads.

Every new job retains `timings.json`, `geometry-timings.json`,
`blender-timings.json` and `encoding-timings.json`, including failed stages.
Nested stages overlap their parents and must not be added together. The Blender
report separates object construction, ground render and transparent passes.
Queue time is separate from generation. Source acquisition, retained-input
replay, cached output reuse and browser loading are different measurements.

Fresh serial A/B replay builds under v11.1 measured **90.2 → 61.2 s** for the
London case and **161.0 → 100.3 s** for Oberbaum: 32.2% and 37.7% reductions.
These are two measured cases, not a universal speedup. Ground/transparent-image
comparisons have at most 0.67/255 mean absolute error after compositing, with
identical bridge alpha. Transparent RGB values alone are not a visual metric.
V11.2-v11.4 retain these render policies and geometry/render/encoding algorithms;
subsequent fixes concern runtime delivery, import naming, timing-file contention
and viewer lifecycle. V11.4's actual mapped-source London build completed in
79.7 s with nine ground tiles and its required bridge pass. Its OSM response and
shared terrain/landcover sources were cached; this is not a cold-download result.
V11.5 changes viewer files only: boundary handoffs update the saved area URL,
bookmarked cells restore even when absent from the examples list, and explicit
connected-area retries create new attempts. Its accepted v11.4 images have new
job/content identities and repeated output acceptance, recorded in
`viewer-upgrade-report.json`; they are not fresh v11.5 renders.

V11.6 fixes connected-area source coverage: every adapter cell intersecting the
840 m generation context is read, features are merged by ID, split land-use
polygons are united, and source-cell/provenance hashes join the build identity.
The 5 m land-cover/canopy grid is anchored to the fixed world frame rather than
restarting at each 192 m centre. The installed adapter remains unchanged.
These changes affect connected-area source preparation; the measured A/B replay
geometry/render/encoding kernels and render policies remain unchanged.
V11.7 changes only the viewer camera: it follows smoothly within decoded-area
bounds, preventing blank bands beyond the loaded crop and preserving camera
coordinates through handoffs. Its v11.6 images are explicitly reused under new
job/content identities after repeated acceptance. The four mapped vehicle
traversals were rerun with that final viewer.

Run the A/B harness using the existing environment:

```powershell
$earthPython = "$env:LOCALAPPDATA\Programs\BeamNG.Earth.Berlin.Realism\.venv\Scripts\python.exe"
& $earthPython -m unittest discover -s batch_v11 -p 'test_*.py'
& $earthPython batch_v11/benchmark.py --fixture overpass
& $earthPython batch_v11/benchmark.py --replay batch_v10/custom/PLACE_ID --repeat 2
& $earthPython batch_v11/launch.py
```

Each benchmark has new job identities, retained source hashes, terminal output
acceptance, image comparisons and a unique report in ignored `custom/`.
Repeated runs alternate policy order. Replayed inputs measure fresh geometry,
rendering, encoding and acceptance; they do **not** measure cold network fetches.
No shared source cache is purged to manufacture a cold-cache result.

## Connected-area prototype

Check **Generate connected areas** before generating a map selection. Its centre
stays on a fixed local metric grid rather than snapping each adjoining area to a
different road. Select a road within the outlined crop. Enabling **Generate
surroundings while driving** starts one direction-prioritised background request.
Manual requests have priority over queued background work; an active render
finishes normally. Closing the browser does not stop the local generation server.

Each frame retains one tangent projection, 192 m generation-cell addresses and
global 64 m tile addresses. Material UVs and procedural plant candidates share
that frame. Each cell still has its own source/build identity and acceptance.
Frames and jobs live under this edition's ignored `custom/`, never v10 evidence.
Disk-cache reuse survives reload. Failed retries retain their old job and create
a new attempt. Previous driving remains available on generation/image failure.

Before connecting cells, the server compares their entire common edge: canonical
ground planes and grades, road/pavement/water geometry, building/boundary collision
geometry, inferred vegetation and elevated crossing identities/heights. Existing
profile, clearance, reciprocal-connection and output checks still apply. A rejected
edge remains closed and reports diagnostics. Height tolerances are prototype
acceptance criteria, not surveyed accuracy.

Only the active cell and one neighbour are decoded. The combined image budget is
512 MiB, with a reserve before loading; actual browser/GPU/process memory is
higher, and transient loading allocations are separate. Distant images and static collision bodies are released; completed output
stays on disk. A handoff changes the local coordinate frame and scenery fixtures,
preserving the moving car body, velocity, gearbox and steering state. Missing or
rejected terrain holds the car at the boundary without rebuilding its body.

This is a local-frame streaming prototype, not worldwide acceptance. Independent
bridge solves can disagree; rejected seams are not hidden by blending, dropping
bridges or teleporting between levels. Sustained generation must eventually beat
travel: at 50 km/h a 192 m corridor is consumed in about 14 seconds. Prefetching
alone cannot fix lower sustained throughput. Cross-datum terrain, far-distance
projection changes, tunnels, traffic and full 3D suspension remain outside scope.

The actual v11.4 background-generation browser run covers three cells (27 ground
tiles), two ordinary-control handoffs with the same car body, no recoveries and
one eviction. It held 288 MiB of decoded imagery, measured 17 ms p99 frame time
and a 98.8 ms maximum loading hitch. Its unmodified evidence is retained under
`custom/acceptance-performance-v11.4/`; the final viewer's cached traversal and
reload checks are recorded separately in the current root reports.

Synthetic connected fixtures are explicitly labelled and do not establish mapped
geographic or visual accuracy. See `performance-report.json` and
`streaming-verification.json` for checks actually executed in this edition.

Two fresh v11.6 Berlin cells also pass the unchanged full-edge seam gate: mapped
roads, pavements, water, building/boundary geometry and inferred vegetation agree
across the tested edge. GT, F1, Bubble and Truck each traverse its mapped Neue
Bahnhofstrasse road using keyboard controls after initial spawn, with the same
car body and zero recoveries. `mapped-streaming-verification.json` retains build
and seam evidence; `mapped-streaming-driving.json` records the four traversals.
The original v11.5 rejection remains under `custom/acceptance-performance-v11.5/`
and its source-specific seam report. No seam tolerance was relaxed.

Those richer Berlin cells took 157.0 and 147.2 seconds end to end, including source
preparation and validation. This is one tested adjoining pair, not worldwide
acceptance or sufficient throughput for uninterrupted fast driving. Shared
intermediate geometry and faster scene/validation processing remain worthwhile
next performance targets; rendering alone does not account for the whole wait.

## Reproducibility and sources

`freeze_renderer.py --id performance-v11.N` creates a new immutable identity and
source snapshot. Do not refresh an existing identity. V10 and all earlier frozen
editions remain unchanged. Retain failed builds and timing reports.

Mapped/inferred distinctions and all source/material licences remain as in
[v10](../batch_v10/README.md), including Overture / OpenStreetMap, ESA WorldCover,
Meta/WRI canopy, Geoportal Berlin, Mapterhorn / upstream terrain providers,
Poly Haven CC0 materials and RacingVibes vehicles and physics.
