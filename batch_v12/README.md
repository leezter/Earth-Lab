# Shared preparation and incremental tiles

Independent edition on port **47854**. V11 on 47853 and its immutable scenes are
preserved. This edition prepares one 384 m square region (four 192 m cells), then
renders and publishes its 36 individual 64 m tiles. Each core is 2048 square at
32 pixels/metre and retains 48 Cycles samples. A two-pixel sampling gutter around
each core prevents filtered texture seams; stored textures are 2052 square.

Source assembly, terrain and road solving, validation, roof/ground meshes and
Blender scene construction are shared by all 36 tiles. The immutable prepared
files and their independent acceptance certificate are content hashed. Reusing
that certificate is reported separately from fresh preparation or rendering.
All source evidence, omission reports, tile attempts, logs and timings are kept
under ignored `custom/`. Corrupt preparations fail explicitly; they are never
silently treated as valid cache hits.

A tile becomes detailed only after its ground image and every required transparent
deck/overhead pass pass hash, dimension, alpha and coverage checks. Each package
is published atomically. Missing or failed detailed tiles retain a clearly labelled
map preview made from validated source geometry; previews are not Cycles renders
or geographic visual acceptance. Collisions and supporting surfaces use the same
validated geometry throughout, without a moving-car world rebuild.

The browser keeps a bounded LRU of individual tile packages, rather than decoding
a full region atlas. Viewport and direction requests prioritise detailed tiles.
Preparation of the next region can overlap serial GPU rendering, with bounded
worker counts. Region boundaries require the existing full-edge seam checks.
Priority changes apply within each prepared region. The GPU queue still completes
one region demand set before loading another Blender scene; a validated map
preview can cover the frontier while that queue drains. It does not yet promise
full-quality imagery at driving speed.
No tunnel interiors are added: mapped underground roads remain explicit omissions.

First preparation, first accepted tile, full 36-tile completion, prepared-cache
reuse and image-cache loading are separate measurements. Bigger initial coverage
and previews do not establish enough sustained full-quality throughput for an
uninterrupted worldwide drive. Cross-datum/far-frame transitions, traffic, full
3D suspension and worldwide acceptance remain outside this prototype.

Use the existing Earth Python environment for `launch.py`, `stop.py` and
`python -m unittest discover -s batch_v12 -p 'test_*.py'`. The installed Earth
adapters and existing Blender are reused without modification or new dependencies.
Source/material licences and mapped-versus-inferred limits remain as documented
in [v11](../batch_v11/README.md) and the earlier linked editions.

## Executed development checks (2 November 2026)

`incremental-v12.2` synthetic grid: preparation 11.75 s, first accepted tile
20.58 s from submission, all 36 accepted in 205.16 s. A later deliberate disk
corruption was repaired by rendering one tile from the retained Blender scene;
preparation stayed at one run. First-completion evidence is retained independently
from repair timings.

The real Simplonstraﬂe region uses existing downloaded source caches, not a cold
network benchmark. Its shared preparation took 450.49 s: source/surface assembly
264.18 s, spatial/parking acceptance 55.13 s, mesh preparation 105.75 s and
independent geometry acceptance 23.39 s. The first accepted tile took 569.39 s
including queueing, Blender construction and rendering; all 36 packages (including
two bridge passes) passed independent acceptance at 875.63 s. These larger-area timings
do not establish a shorter initial wait than v11. Shared preparation and progressive
publication are infrastructure for further optimisation; geometry processing
remains the main initial-loading cost.

Executed browser checks drove a loop through all four 192 m quadrants with the
same moving body, zero recoveries, about 60 fps and a maximum 387,384,768 bytes
(369.44 MiB) of decoded tile images. Tiles were evicted during that loop. Pause,
recovery, reload, real cached selection, scene switching, controlled preparation
failure/retry and image corruption/retry were checked. A validated 384 m neighbour
was entered with the same body while its detailed-tile count was zero. That is
preview streaming acceptance, not detailed-imagery throughput acceptance.

The 384 MiB tile-cache limit excludes sprite images, geometry, network buffers,
transient decode copies, browser canvas/GPU copies and Blender. The real Blender
log reports much larger scene/device allocations; this is not a 384 MiB total
application-memory claim. Browser checks use desktop Edge, not Android.

Repeat checks with the existing Earth Python:

```powershell
& $earthPython -m unittest discover -s batch_v12 -p 'test_*.py'
node batch_v12/test_tile_cache.cjs
```

`verify_*.cjs` scripts exercise retained custom development IDs and write their
fresh results to ignored `custom/`; adapt their IDs for a new set of builds. They
require the existing Playwright/Edge installation. Saved reports alone are prior
evidence. Initial v12.1 attempts are retained with their failures and are not
claimed as successful v12.2 builds. Frozen source snapshots remain separate.

Bridge fixture checks drove the upper approach/deck/approach route at a maximum
5.05 m and the separate lower road at 0 m, with accepted transparent passes,
no recoveries and the same moving body in each traversal. The regional bridge
fixture is a bounded regression; it is not a mapped landmark reconstruction.
Fresh result summaries are in `acceptance-verification.json` and
`browser-verification.json`; detailed logs and rendered images remain in custom/.

The current identity is `incremental-v12.4`. V12.3 serialises manifest publication
against cache invalidation across processes, retains the first completion time
after repair, rejects regeneration with a mismatched renderer identity, handles
retry failures and clips transparent packages to their tile cores. A browser
canvas check confirms alpha 128 on both sides of a package boundary, avoiding
double composition. V12.4 retains outer wall/fence geometry out to the regional
shadow margin: Blender emitted the expected wall mesh at x=180 m. Earlier v12
builds remain retained as development evidence; their timings and omissions are
not relabelled as v12.4 generation results.

A renderer update can display compatible retained tile packages. Missing or
corrupt packages from an older renderer must be regenerated under the current
identity, keeping the previous outputs intact. No source hashes are refreshed
in place. Server stop closes its listening socket; requested generation workers
may finish their existing work. Crash recovery of queued workers is not yet an
unattended generation service guarantee.

Final v12.4 fresh synthetic build: 12.05 s preparation, 21.14 s to the first
accepted tile, 201.31 s for all 36, with independent package verification.
Its four-quadrant driving loop again retained the same body with zero recoveries.
A separate real-image cache-window exercise loaded all 36 packages, evicted 13,
and stayed at or below 387,384,768 decoded bytes; controlled image corruption
and retry again preserved the car. The v12.4 wall correction was checked using
an actual Blender mesh at x=180 m; a full mapped v12.4 rebuild was not run.
