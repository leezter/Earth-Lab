# Continuous generation while driving

Independent prototype on port **47855**. V11 (47853) and V12 (47854) retain their
frozen renderers and output. V13 keeps 384 m cells, 36 detailed tile cores of
2048 square, 32 pixels/metre, 48 Cycles samples and full transparent bridge passes.

Playable source geometry is accepted and hashed before detailed mesh preparation.
The browser can connect a map preview while a separate bounded mesh worker builds
and independently validates the detailed meshes. Only accepted complete ground /
bridge / overhead packages enter the detail manifest. A mesh or image failure
retains the already accepted playable geometry and existing car.

A shared renderer reconsiders every region after at most two complete tile
packages, remaining resident when it still has the most urgent work. It yields
at a package boundary when another region needs the GPU. Camera demand expires after eight seconds and refreshes
while visible. Visible tiles and predicted entry tiles outrank offscreen completion; old camera positions
do not keep permanent priority. A running tile and all of its transparent passes
finish atomically before yielding. Saved Blender scenes avoid rebuilding scenery
when a cell returns to the renderer. Initial scene construction still takes time.

The driving client prepares up to three cells along the driving corridor, tracks
concurrent preparation independently from rendering, and validates all available
cardinal seams before exposing a new area. Direction changes reprioritise queued
preparation. Six region metadata sets and a 384 MiB decoded tile-package cache
bound the window. This budget excludes sprites, geometry, transient buffers,
canvas/GPU copies, the Python workers and Blender.

Geometry acceleration caches unchanged exclusion buffers, uses spatial indexes
for bridge/width matching and memoises deterministic plant candidates. It retains
mapped evidence, inferred fallbacks, conservative unsupported-layout rejections,
spatial checks and final mesh/plane acceptance. Underground roads remain explicit
surface-only omissions. A preview is labelled as a map preview, not final imagery.

Continuous background processing does not guarantee that detailed images or even
new playable cells keep up at every driving speed and location. Unvalidated
boundaries stay closed. The fixed local frame is not worldwide/datum acceptance.
No traffic, live lighting, tunnel interiors or new vehicle dynamics are added.

Use the established Earth Python, installed adapters and existing portable Blender:

```powershell
& $earthPython batch_v13/launch.py
& $earthPython -m unittest discover -s batch_v13 -p 'test_*.py'
& $earthPython batch_v13/stop.py
```

Custom attempts, phase logs, certificates and output stay under ignored `custom/`.
Source snapshots and explicit renderer identities remain separate. Retained-input
replays and cached source reads are not cold-acquisition benchmarks. Licences and
source inference limits remain as documented in [v12](../batch_v12/README.md).

## Development evidence, 4 November 2026

The retained-input kernel comparison used actual San Francisco map inputs:
furniture 3.95 -> 0.16 s, access features 0.38 -> 0.14 s, bridge matching
2.08 -> 0.015 s. Records and geometry were compared for equivalence. A separate
profile of the larger SF source assembly fell from 206.85 to 56.97 s, but both
attempts rejected the same ambiguous bridge approach (way 28843606). Those
failed diagnostics establish neither successful generation nor geographic
acceptance of the larger SF crop, and their acquisition cache states differ.

The fresh v13.1 real Berlin preparation reached independently accepted playable
geometry in 159.22 s, compared with the retained v12.2 total preparation of
450.49 s. Source reads reused downloaded caches; this is not a cold-network
comparison. The new acceptance point deliberately precedes detailed mesh
construction. Detailed geometry and full imagery have separate timing records.

The mixed-workload v13.1 driving experiment retained the car and map handoffs but
exposed a long wait behind offscreen Blender construction. Its failed detail-
latency assertion remains in `custom/automatic-streaming-v13.1-contention.json`.
V13.2 adds predicted-entry demand, waits for urgent mesh work before starting an
offscreen scene and keeps a useful Blender scene resident between priority
checks. This is a measured correction, not a relabelled successful v13.1 test.

`reuse_preparation.py` supports an explicit scheduler-only preparation upgrade.
It refuses changes to geometry, materials, physics or validation inputs, checks
the retained certificates and Blender hash, and repeats full mesh acceptance
under a new content identity. It copies no accepted images. Such runs are clearly
marked as retained preparation / Blender-scene reuse, never fresh acquisition,
mesh construction or scene construction. Earlier source, output and failures
remain intact. The v13.2 Berlin demonstration uses this v13.1 preparation reuse;
its new image packages are rendered and accepted by the current dispatcher.

The current identity is **streaming-v13.10**. A real mapped Berlin seam exposed
floating-point projection differences at approach-embankment endpoints. Python
and browser sampling now use the same 0.1 micrometre endpoint tolerance rather
than exact equality. The height, grade and geometry acceptance thresholds are
unchanged. Across the first Berlin edge, the resulting maximum ground step is
0.096 mm and grade difference is 0.00001675. Three consecutive edges across four
real cells pass geometry, terrain, material and vegetation checks; this is edge
acceptance, not driving acceptance of every road or bridge route.

`rebuild_support.py` explicitly rebuilds supporting terrain/network geometry
from retained map/DEM facts. It retains compatible XY tessellations and repeats
full geometry acceptance. Compatible cached Blender objects are reprojected
under a bound old/new terrain model before any new rendering; the maximum
numeric error is recorded separately from the intended height change. Accepted
images are never copied. The Berlin demonstration uses these retained inputs
and scene objects, so its timings are not cold acquisition or scene construction.
The v13.5 helper also checks the actual clipped building scope rather than
requiring roof meshes for unrendered buildings in the wider source context.

The fresh synthetic v13.4 browser test automatically requested five surrounding
cells and completed two handoffs in 120.24 s, retaining the same physics body,
with zero recoveries or edge waits. Frontier imagery appeared before the first
region finished (5/36 packages then). Six region metadata sets were retained;
peak decoded tile imagery was 252,642,240 bytes. These are synthetic driving
results, separate from the mapped Berlin checks. V13.5 changes the replay helper;
the cold generation and browser source match v13.4.

A subsequent mapped test crossed into the neighbouring Berlin cell using normal
keyboard input after an explicit initial placement on a collision-clear ground
corridor. The car rolled back while braking, so that run demonstrates a round
trip, not neighbour-detail latency. A stricter paused-on-arrival test exceeded
120 s waiting behind an already running offscreen Blender scene construction.
Both records remain in `custom/`. Scene construction is still indivisible; once
an offscreen build has started, a new camera request cannot immediately preempt
it. The two-package yield policy applies after that construction completes.
That particular fresh Blender construction took 368.32 s; after one complete
package it yielded to the active neighbouring cell. A longer v13.5 test then
confirmed actual neighbour imagery, pause/resume and preservation of the car
without recovery. It does not turn the earlier timeout into a latency pass.

V13.6 fixes an additional browser handoff issue: the initial cell has no incoming
seam record, so checking that record alone hid its scenery and excluded it from
camera bounds after departure. Visibility now follows the validated connections
among loaded cells, excluding disconnected remnants after eviction. A browser
test crosses the actual mapped edge and returns using ordinary keys, checks both
camera bounds and that the starting cell is drawn after departure, and retains
the same car body without recovery. This test uses retained accepted preparation
and Blender scenes with newly rendered image packages; prior images remain under
their original identities. Screenshots are under `custom/mapped-handoff.png`
and `custom/mapped-round-trip.png`; the final browser report and independent
output check are `custom/final-mapped-verification.json` and
`custom/current-acceptance.json`. The 177 Python tests plus the tile-cache,
terrain-endpoint and reciprocal-handoff JavaScript checks pass.

## Source/search and boundary fixes, 4 November 2026

V13.7 fixes an inherited, inaccessible `SSLKEYLOGFILE` diagnostic pipe that
prevented Python HTTPS requests before contacting Photon/OSM. Earth Lab clears
this optional setting only in its own server/worker processes; certificate and
hostname validation remain enabled. Source failures retain diagnostics, are
reported as retryable failures, and never become an empty successful map.
Search returns bounded JSON failures, permits editing/cancelling stale queries,
and has a 15-second browser deadline. Temporary surrounding-source failures get
three automatic retries with backoff. Permanent geometry failures remain closed
with an explicit reason and manual retry control. Accepted cells keep playing.

North Bridge at 53.726298, -1.859909 passed fresh source/geometry preparation in
63.06 s using downloaded caches, fresh meshing in 65.92 s, and a fresh Blender
construction in 12.16 s under v13.7. All 36 packages and 27 transparent passes
were independently rechecked. A keyboard driving test retained the body and
North Bridge supporting surface with no recovery. This is bounded local
acceptance with inferred bridge profiles, not surveyed accuracy or acceptance
of all routes through the wider interchange.

The real Berlin extension at cell (0, -3) then exposed a separate seam failure:
survey coordinates used each cell's latitude scale while OSM used the fixed
world scale. V13.9 applies that same fixed scale to survey geometry. A mapped
polygon regression reproduces a 0.314 m2 mismatch before correction and checks
shared-edge identity afterwards. Existing acceptance tolerances are unchanged;
cached cells compiled with the old projection must be generated afresh together.

The extension also exposed near-coincident clipped roof edges that confused
triangulation/union and failed independent coverage by 0.763 m2. V13.9 stabilises
those edges on a 1 nm grid while retaining the original coverage test and roof
height function. The real-footprint regression passes. The unsuccessful v13.8
experimental snapshot is preserved; it was not used for accepted generation.
Current checks include 182 Python tests and JavaScript checks for retries,
permanent boundary rejection, reciprocal handoffs, image-cache bounds and
terrain endpoints. v13.7 evidence remains separately identified in `custom/`.

V13.10 additionally nodes the road material boundaries together on the same
millimetre grid before assigning ownership. Sequential differences followed by
independent export rounding could reintroduce overlaps and reject otherwise
playable extensions. Material priority and the original spatial validation
thresholds are retained. The new regression checks actual retained road geometry
after export; it eliminates its 0.055 m2 material overlap. The full Python suite
now contains 183 tests. Earlier successful North Bridge generations, failed
Berlin attempts and the unsuccessful v13.8 experiment remain separately stored.

The final v13.10 North Bridge build has all 36 accepted packages and 27 declared
transparent passes; the actual North Bridge route, full-detail display and reload
were checked in the browser. Its models, meshes, Blender scene and images were
new builds from cached downloaded map facts. Both rebuilt Berlin cells passed
playable and detailed-mesh acceptance. Their shared-edge road difference fell
from 0.30199 to 0.000773 m2 and pavement difference from 0.40788 to 0.000474 m2,
with matching vegetation and unchanged acceptance limits. An ordinary keyboard
crossing from an explicit initial clear ground position retained the same moving
body with zero recovery; this is not acceptance of every road route. Search
typing, live North Bridge results, timeout/cancellation/retry, and a controlled
temporary source failure followed by automatic mapped-cell recovery were checked.
Records are in `custom/reported-issues-v13.10.json` and `verification.json`.
Preparation and rendering can still lag driving; the finite cache is a moving
window, not a fixed end of the map.
