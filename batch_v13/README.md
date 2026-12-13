# Continuous generation while driving

The maintained Earth Lab game runs on **port 47855**, with renderer identity
**streaming-v13.27**. Root `launch.py`/`stop.py` are the normal entry points;
the same scripts here remain available. Setup, controls and quick checks are in
the [root README](../README.md). Earlier games and duplicate source snapshots
are retained through Git history rather than parallel working trees.

## Free drive (V13.18 through V13.27)

V13.27 removes the red road overlays from the drive and map. Restrictions
still guide traffic and start selection. Players can cross an excluded route
on existing terrain wherever the physical geometry allows. No extra tunnel
or deck is created. The V13.14 collision and overlay notes below are historical.

See [the current driving and rendering checks](../docs/free-drive.md).
The viewer keeps up to six loaded scenes while the server can prepare further
ahead. Heading, reverse velocity, steering, measured preparation time and the
last blocked exit inform the next requests. Traffic and navigation use directed
roads. Each crossing requires the existing shared-edge acceptance.

A dedicated browser worker prepares each 3072 × 3072 ground preview. The
fallback draws on the main thread if worker drawing fails. Each RGBA preview
uses 36 MiB, up to 216 MiB for six scenes, excluding temporary copies, textures,
physics and GPU resources. The separate detailed tile budget remains 384 MiB.
The original 1536-square measurements below describe the older build.

## Historical streaming changes (V13.16 / V13.17)

V13.17 adds independent temporary files for concurrent atomic state writes.
Repeated seam checks no longer race on one shared temporary filename.

New areas prepare playable geometry without automatically scheduling Blender.
Runtime scenery includes road materials, pavement, spatial land-cover colours,
footprints, inferred building shadows and material grain. Each region caches one
1536-square runtime canvas (9 MiB RGBA, at most six regions / 54 MiB, excluding
browser copies); disposal releases it. Baked scenery upgrades are optional in
the driving menu; Retry scenery also explicitly requests detailed tiles.

Pavement fallback presence now follows road class rather than a cell-wide
building-density threshold. Mapped presence, absence, widths and surfaces still
win; inferred pavement remains inferred. Spatial land-cover masks supply mapped
variation over one common unclassified substrate, avoiding dominant-class seams.
Boundary validation remains strict. These changes do not guarantee that all
other source/topology discrepancies have disappeared.

Lookahead spans three to six cells according to speed (90-second prediction),
with a lateral candidate while turning. Queued preparations outside the current
corridor, including other locations, have lower priority. Saturated preparation
queues are retryable. Active source work is still indivisible; one source worker
can still lag fast driving. Runtime rendering is Canvas, not a new 3D engine. The root stop command also
terminates the verified launcher process tree after HTTP shutdown, preventing
retired queues from continuing to render in the background.

## Runtime and readiness

V13.14 uses explicit partial road coverage. Unsupported road levels, underground
routes and existing access/building-passage exclusions are retained as source-
attributed closures, with conservative inferred footprints. Known unsolved
structure constraints close the affected connected structure pieces and their
incident approaches, while the solver retries the remaining supported network.
Unexpected exceptions, source failures and independent geometry/height acceptance
are not bypassed. No replacement height or flat bridge is invented.

Closed corridors are removed from drivable material/support ownership. Runtime
collision edges and swept footprint checks block them at every driving level.
Red/yellow hatching remains visible over previews and completed imagery; the
menu gives local counts and reasons, and the picker discloses partial coverage.
These markings indicate unavailable routes, not surveyed physical barriers.
The same closure masks participate in seam acceptance, and moving-car identity
is retained through recovery/handoffs. Source tags and versions remain in
`road_closures[].source` and the immutable input evidence.

This does not implement tunnel interiors or full interchange support. A location
can still fail for unavailable/corrupt facts, unrelated validation errors or lack
of any safe spawn. V13.21 adds navigation on connected streets. Generate a fresh
area to use closure masks; accepted earlier caches retain their original identity.

The reported Berlin location completed as `region-551822affcf47ab8`, with 36
independently accepted ground packages and one transparent bridge pass. The
reported OSM way 1375681154 remains in closure evidence with its original tags,
version and geometry. Browser checks covered ordinary driving with the same
body, closure support/collision rejection, preview and completed-image hatching,
warnings and reload. A translated-mask seam check accepts matching exclusions
and rejects mismatched ones. Results are in
`custom/closure-output-verification-v13.14.json` and
`custom/closure-browser-verification.json`. Models, meshes, Blender scene and
images were fresh builds using cached downloaded facts; this is not cold-network
or worldwide acceptance.

V13.13 fixes rejection of the reported Brooklyn location (40.691052,
-73.986525) by irrelevant outer-context features. An unmatched elevated
baseline road outside the mesh plus vegetation halo is omitted with provenance,
never flattened. Its width is included in the reach test; crossings and roads
reaching the output halo still require matched OSM evidence. Material coverage
is required over the full ground/vegetation output halo, while unused outer
planning context is not treated as rendered pavement. Coverage tolerances are
unchanged. Roof sample points now share the existing 1 nm precision model before
Delaunay triangulation as well as after clipping, avoiding a reproduced GEOS
vertex-location failure. These were pre-existing data/geometry failures, not
dependencies on the removed editions. Failed jobs remain preserved.

The reported coordinates completed as `region-7246f215967673dd`: all 36 ground
packages were independently checked (no transparent passes declared in this
crop). Fresh models/meshes/Blender/images used cached downloaded map facts.
Driving, pause and full-detail reload passed in a fresh browser. Records are
`custom/outer-context-verification.json` and `custom/brooklyn-browser.json`.

Each 384 m region has 36 detailed 64 m tile cores, 2048 square at 32 pixels/metre,
48 Cycles samples and two-pixel sampling gutters (2052-square stored textures).
Transparent bridge/overhead passes accompany each ground tile where required.

Playable source geometry is independently accepted and hashed before detailed
meshing. The browser can connect this labelled map preview while a separate
bounded worker builds and validates meshes. Only complete accepted ground /
bridge / overhead packages enter the detail manifest. A mesh or image failure
retains accepted playable geometry and the existing car. Corrupt preparations
fail explicitly; a damaged image package can be retried under its original
current identity without silently accepting changed inputs.

One preparation worker, one mesh worker and one GPU worker bound concurrency.
The dispatcher reconsiders regions after at most two complete tile packages,
keeping a useful Blender scene resident while it has the most urgent work.
Camera demand expires after eight seconds and refreshes while visible. Visible
and predicted-entry tiles outrank offscreen completion. A running package and
all its transparent passes finish atomically before yielding. Initial Blender
scene construction is indivisible and may still delay newly urgent work.

The client prepares up to three cells along the driving corridor, reprioritises
queued preparation after direction changes and validates all available cardinal
seams before exposing an area. Six region metadata sets and a 384 MiB decoded
tile-package LRU bound the window. That budget excludes sprites, geometry,
transient buffers, canvas/GPU copies, Python workers and Blender. Generation can
lag driving and unvalidated boundaries stay closed. Fixed local frames do not
establish worldwide/datum acceptance.

Source/network failures retain diagnostics and are retryable rather than empty
successful maps. Temporary surrounding-source failures get three automatic
retries with backoff. Permanent geometry failures remain closed with a reason
and manual retry. Search has a 15-second browser deadline and supports stale-query
cancellation. `network_runtime.py` clears an inaccessible optional `SSLKEYLOGFILE`
pipe only in Earth Lab processes; TLS validation stays on.

## Earlier verification and evidence

The Python suite has 203 tests, plus ten JavaScript checks in the root README.
Tests use retained real geometry regressions and authored fixtures. `testdata/`
is regression input, not another playable edition.

Integration scripts use accepted local jobs under ignored `custom/` and the
existing Playwright/desktop Edge installation. Set `PLAYWRIGHT_MODULE` to the
installed module directory if Node cannot resolve it; `EDGE_EXECUTABLE` can
override the browser path. No second dependency stack is installed.

```powershell
node batch_v13/verify_browser.cjs
node batch_v13/verify_search_fix.cjs
node batch_v13/verify_stream_recovery.cjs
node batch_v13/verify_corrected_edge.cjs
node batch_v13/verify_north_bridge.cjs
node batch_v13/verify_full_north_scene.cjs
& $earthPython batch_v13/verify_reported_issues.py
```

`verify_browser.cjs [region-id]` checks assets, driving, pause/resume, recovery,
vehicle/scene switching, a controlled data failure/retry and reload. It suppresses
new surrounding generation. Mapped scripts target current North Bridge region
`region-42456827fbabf68e` and Berlin pair `region-69552d4b7510103c` /
`region-6d48ff82da32ffc1`; caches are local, not bundled samples. Adapt IDs and
initial placement for new jobs. North Bridge's full-output script may request
missing packages. `verify_reported_issues.py` rechecks stored certificates, all
North Bridge packages and the seam, then collects separately executed browser
reports; it does not rerun those browser checks. Fresh cleanup results go to
`custom/cleanup-verification.json`; cleanup does not rewrite historical
`verification.json`.

Recorded v13.10 acceptance on 4 November 2026: North Bridge had all 36 packages
and 27 transparent passes, normal-key driving on its supporting surface,
full-detail display and reload. Both Berlin seam cells passed playable and mesh
acceptance. Road-edge difference was 0.000773 mÂ² and pavement difference was
0.000474 mÂ², with matching vegetation and unchanged thresholds. A keyboard
crossing after explicit initial clear-ground placement retained the same body
without recovery. These used cached downloaded map facts and new models,
meshes, Blender scenes and images. This is bounded local acceptance, not
all-route or surveyed accuracy. Original records remain in `verification.json`
and local `custom/reported-issues-v13.10.json`.

Earlier synthetic streaming checks established corridor requests and handoffs.
Earlier mapped runs also exposed timeouts behind offscreen scene construction;
those failures remain failures. Corrections, recovery, source licences and
inference limits are in [development notes](../docs/development.md). Those earlier checks predate traffic and live lighting.

Streaming-first verification: V13.16 completed six fresh mapped preparations
(four Bradford and two Berlin), four strict seams, two consecutive Bradford
physical handoffs and one Berlin handoff using controlled near-boundary starts.
Car bodies were retained, recoveries and runtime image requests were zero.
All 36 Bradford baked packages were independently checked (no elevated passes
in this crop); optional upgrade and reload passed. Model/mesh/images were fresh
using cached source facts. Timing was affected by overlapping retired workers;
these are not cold-network throughput or uninterrupted exploration benchmarks.
V13.17 is a persistence-race correction over that geometry/rendering behavior.
Reports: custom/streaming-v16-{seams,browser,packages,optional-bake}.json.

Final V13.17 checks: 203 Python tests, frozen/dependency checks and twelve
concurrent HTTP seam requests passed. The three controlled handoffs passed
again using the retained V13.16 mapped inputs with the V13.17 server/viewer.
A fresh V13.17 Bradford preparation completed in 34.3 seconds from cached facts;
no detailed mesh or image work was requested for it. Source latency and abrupt
turns can still outrun preparation; larger-scale continuous acceptance is pending.
