# Free drive on Windows

Build `streaming-v13.31` runs the top-down game in `batch_v13/` on port 47855.
[Play and controls](../README.md) · [Original plan](implementation-plan.md) ·
[Development notes](development.md)

### What changed

- Each 384 m area can be driven once geometry and its content hashes are
  accepted. The browser requests surrounding areas based on velocity, steering
  and time to the edge. It retains the previous exit when a temporary failure
  stops the car. A later retry of the critical exit can recover after a longer
  outage. Each edge must pass full continuity checks before crossing.
- New roads can use the current Overture release when older releases expire.
  The reader checks for a complete local release before consulting the catalogue.
  New map acquisitions preserve the source version. Failed evidence is retained.
- Background drawing uses a 3072-square browser canvas per loaded scene.
  Blender supplies street vehicle artwork, material textures and optional
  detailed ground and elevated layers. The simulation remains top-down with
  separate height-aware road, approach and deck support.
- The garage includes 16 original street and service models and 151 existing
  motorsport variants. Traffic uses the street fleet. The box truck is rigid.
  Power delivery, steering, dimensions, braking and grip use model parameters.
  Vehicle characteristics are gameplay estimates.
- Simulated drivers use lane counts and turn lanes where mapped. Lane
  offsets are inferred. They account for signals, stop controls, vehicle
  size, speed limits, weather and some junction reservations. Buses can
  pause at mapped stops. Collision checks respect the road level. Choose left or
  right manually if the inferred driving side is wrong. The time of day affects
  demand. Weather changes speed, visibility and grip.
- **M** pauses the drive and opens the atlas. Street and satellite layers,
  bookmarks, car position, and a waypoint are available.
  Routing uses loaded connected roads. A direct bearing appears when a route
  cannot be verified. Satellite imagery is the 2016 EOX overview mosaic and
  enlarges past native zoom 14. Live weather is an Open-Meteo model reading.
  Both live settings use the game coordinates, rounded to hundredths of a degree.
  Current readings are cached for ten minutes. When the reading gets too old,
  the HUD indicates fallback. Without time zone data, civil time is approximate.

### Terrain and crossing checks in v13.30 and v13.31

At 53.709476, -1.907327, v13.29 had 24 playable areas with three rejected
edges. The largest height difference on the Town Hall Street edge was
0.982 m. The bridge solver now compares each road against its own fitted
profile before calling it a raised approach. An approach replacing a ground
road applies just the change in height over the existing shoulder. Browser
sampling outside the canonical grid uses the same calculation.

Another v13.29 crossing at Berlin frame `89bd9d9798840bf5`, from (-6, -6)
to (-7, -6), had 9.97 m² of conflicting water coverage. A mapped waterway
on one side disabled raster fallback over the entire area. In v13.31 a
20 m neighbourhood around mapped water protects its banks. Elsewhere,
inferred water needs a 3 × 3 block of aligned 5 m samples. Small or narrow
features supported only by coarse land cover can be omitted. Vector water
retains priority. The edge rejection limits are unchanged.

To repeat the driving check with the two relevant areas prepared, run
`node batch_v13/verify_canal.cjs --town-hall`. It spawns a car on the
north side, drives south with the keyboard, checks the physics body and
reloads the destination. Check every adjacent pair with
`verify_corridor.py c19066d3cf4d1ddd` and `verify_corridor.py 89bd9d9798840bf5`.

In v13.31 all 33 boundaries around Town Hall Street and the Berlin pair
passed in both directions. The three previously blocked UK edges had
maximum steps of 0.00983 m, 0.00927 m and 0.000081 m. The Town Hall Street
keyboard crossing with traffic disabled kept the same car body through the
handoff, with no slowdown, stop or recovery. Reload restored the destination.
The 24 UK areas averaged 4.13 s to playable geometry on a repeat visit.
The Berlin pair averaged 12.10 s. These were new builds using local caches.

For `region-2a13e5b8822a9fe0`, playable preparation took 5.08 s. Detailed
mesh preparation took 24.94 s and independent acceptance 10.07 s. The new
Blender build delivered its first tile at 60.64 s and finished at 351.83 s
from submission. The disk verifier passed 36 ground packages and all six
transparent passes. Chromium displayed the detailed view with four tiles
cached, 36 available and no failed tiles. The project checker, 228 Python
tests and 15 JavaScript test scripts passed.

### Journey storage

A journey is a map origin and all its connected area addresses in the same
build. On a successful **Drive area** switch to another origin, the server
retires the exact outgoing job instances. Old queued requests are cancelled.
An active worker can finish before its files are released. A journal allows
interrupted cleanup to resume. Trips are shared across tabs. The map and
search use the same action. Opening **Explore** in the prepared list, loading
a link, selecting a waypoint, saving, reloading or crossing an edge does not
trigger deletion. Reopening the same origin keeps its trip.

The server removes playable geometry, generated scene files, pavement inputs
and tile images. Under `custom/retired` it keeps diagnostic metadata, manifests
and logs, compressing large render logs. Failed builds retain their evidence.
Unselected previews, old builds, shared downloads and unrelated locations
are outside this cleanup. Disk use can still grow, especially on long drives.

### Free drive in v13.27 and v13.28

Red exclusion overlays and artificial walls are removed from play and the
atlas. The menu still describes route exclusions. Traffic avoids these areas.
A missing tunnel or bridge has no new road surface. Building collisions,
deck support, clearance and terrain acceptance still apply.

### Manhattan material coverage fix for v13.26

At 40.712728, -74.006015 the west and south neighbours both failed the
pavement coverage check on v13.25. Export discarded individual material
polygons below the size cutoff even when the pavement they covered survived.
The exporter now keeps those finishes on retained roads and pavements.
The independent geometry and material acceptance limits are unchanged.

On 13 December 2026 the centre and four neighbours took an average of
16.29 s per playable model on a repeat visit with local source caches.
All four shared edges passed. Two browser checks with controlled starts
and traffic disabled drove across Murray Street westbound and Spruce Street
southbound, each with one crossing, the original physics body, no slowdown,
no stop and no recovery. Reload restored the destination in both cases.
These checks cover the identified gaps. They do not measure cold downloads.
For the western area, detailed mesh generation took 56.11 s and independent
mesh acceptance took 22.16 s. A new Blender build delivered the first tile
121.78 s after submission and all 36 in 381.35 s. The disk verifier passed
all 36 packages. No transparent passes were declared. The browser reported
36 available, three cached and the detailed view active without errors.
The other four areas were checked at playable geometry level.
The project check, 221 Python tests and 15 JavaScript test scripts passed.

### Streaming and driving checks for v13.25

These measurements come from the Windows desktop on 13 December 2026.
The browser rendered the top-down game in Chromium. Tests used local copies
of the installed source readers. The three types of time below have different
meanings. Playable preparation runs from the start of the worker to accepted
geometry. Rendering runs from submission to published packages. Frame timings
are intervals between browser animation callbacks.

#### Playable preparation

| Mapped area | Geometry | Evidence |
| --- | ---: | --- |
| Bradford, 13 cells | 2.45–6.08 s per cell, mean 3.98 s | Cached OSM responses. All 15 adjacent pairs passed. |
| Berlin canal, two cells | 15.31 s and 9.95 s | Cached OSM responses. The complete shared edge passed in both directions. |
| North Bridge, Halifax | 12.28 s | Cached OSM response. Detailed output is timed separately. |
| High Arctic at 78.220600, 15.646000 | 49.81 s | Fresh OSM request. Map features took 41.10 s, overlapping the OSM read. DEM available. |

These jobs built new models for this identity. A cached topology response says
nothing about the cache status of the other providers. Earlier, the eastern
Berlin cell took 13.69 s with a fresh OSM request on v13.23. Its canal edge
was rejected because the two crops inferred water levels 21 cm apart. The new
inference uses the same nearby mapped water samples for each DEM post. The
largest step in the corrected pair was below 0.000051 m across 193 samples.
A different off-route cell in Bradford had a 0.183 grade after interpolation.
The plane fitter now constrains the sampled slope on the shared terrain grid.
That cell passed with one local adjustment. Grade, height, geometry, material,
vegetation and clearance tests retain their original rejection limits.

#### Driving and loading

- A rain drive with traffic and active background requests covered about
  588 m of Bradford streets. The keyboard driver reversed once. Two handoffs,
  seven scene evictions, zero streaming stops or slowdowns, no recovery and
  the same car body. There were 15 simulated drivers at the end. Of 5,617
  frame intervals, p95 was 16.8 ms and p99 was 17.0 ms. Two exceeded 33 ms.
  The worst was 133.3 ms. Display latency was not measured.
- The east Berlin cell has no road within 70 m of the centre. Initial placement
  now tries the rest of the accepted area after the nearby search. A separate
  controlled start on a service road crossed the previously rejected edge
  without losing the car body, slowing, stopping or triggering recovery.
  Reload opened the correct destination cell.
- The high-latitude browser check drove 28 m with traffic. This tests one
  real town. The latitude limit and long-distance transformations also have
  mathematical round-trip checks. Data at the limit is unverified.
- Injected temporary failure, automatic retry, pause, recovery and reload passed
  in Bradford. A separate test held the next area back until the car stopped
  at 186 m. Keeping W down moved the same car beyond 217 m after release.
  A return drive reloaded an evicted cell after four crossings.
- In an overload trial two browser drives shared the preparation worker
  with a fresh 49.81 s Arctic request. The synthetic car slowed at 8.70 km
  and the strict no-slowdown test failed. The loading queue had filled.
  The geometry remained gated. Previously queued low-priority requests can
  yield to the current corridor, but an active provider call can still block it.
- Saves from v13.21 and v13.23 were opened in a test profile. The older
  projection resolves to a new start near the original GPS coordinates.
  The existing save stays intact until the player chooses Save drive again.

#### Detailed output and endurance

- Halifax North Bridge `region-33fec2ff04872475` reached **built**.
  Detailed mesh preparation took 33.05 s and independent acceptance 17.22 s.
  Blender built a new scene in 8.14 s and used it for all 36 tiles. From
  submission, the first tile took 82.60 s and the full set took 377.87 s.
  The disk verifier checked 36 ground packages and all 27 transparent passes.
  Chromium reported 36 available, eight cached, no failed requests and no
  preview visible. Other mapped checks used playable geometry and previews.
- At 1920 × 1080 in Bradford at night with heavy rain, 13 of 14 drivers moved
  over ten seconds. The browser averaged 60.0 fps with p95 16.8 ms, p99
  16.9 ms and a maximum interval of 17.0 ms. Both atlas layers loaded.
  The live source returned Europe/London. A simulated HTTP 503 showed the
  clear weather fallback. Advancing the retry timer restored the live reading.
  Switching locations after a failed switch and restoring a saved ambulance,
  satellite view and waypoint after reload passed.
- All 167 garage choices spawned and accelerated. On isolated flat asphalt
  all 16 street vehicles needed more braking distance in heavy rain.
  The hatchback stopped from 95 km/h in 32.11 m dry and 38.97 m in heavy rain.
- The repeat keyboard drive on a synthetic straight road without traffic
  crossed the date line and covered **20.008 km** in about 422 s. It used
  both previously prepared and newly generated areas. All 52 crossings kept
  the same car body. There were zero slowdowns, stops or recoveries, five
  missed physics steps and six scenes loaded at the end. Measured speed
  over the last 20 s was 172.37 km/h. The shortest time from the next
  area becoming ready to crossing was 8.83 s. At 1280 × 720, p95 was
  16.9 ms, p99 17.0 ms and worst 17.8 ms over 25,255 frames. All 60 shared
  edges across the 61 prepared grid cells passed a separate check. This
  exercises streaming on simple level geometry with no remote downloads.
- The project checker, 220 Python tests and 15 JavaScript test scripts passed.
  All 294 frozen input hashes matched the staged checkout.

### Earlier measurements for v13.21 on 13 December 2026

These tests used the local Windows PC with an i7-12700K, RTX 4070 and integrated
graphics, the installed Earth Python environment and a headless desktop browser.
Browser frame callbacks measure scheduling. They do not measure display latency
or total CPU, GPU and memory use. Each run has separate local evidence under
`batch_v13/custom/`. Earlier build outputs were left in place.

| Location | Accepted playable preparation | Inputs and scope |
| --- | ---: | --- |
| Bradford, three adjacent areas | 6.97, 6.22, 3.34 s | Cached source facts, new geometry, two validated edges. Earlier v13.17 samples were 34.3, 29.0 and 16.4 s. |
| North Bridge, Halifax | 19.39 s | Cached facts, new geometry, detailed meshes and rendering. |
| Wernigerode | 29.17 s | Four adapter cells with no compiled vector or raster hits. Source map stage 8.77 s, OSM 2.80 s and land cover 3.25 s. Raw range blocks can be shared. |
| Goslar | 11.26 s | Warm after resolving an expired release. The separate fresh vector acquisition took 10.27 s and OSM another 3.26 s. |
| Brooklyn | 13.39 s | Cached source facts. At Gallatin Place the starting direction faces a restricted corridor. Straight acceleration stopped within half a metre. Reversing moved the car about 35 m. |
| Berlin | 24.31 s | Cached facts including the survey. Short drive and rainy night view checked. |

Times above exclude queueing. During concurrent fresh acquisition of Wernigerode
a Bradford retry exceeded the browser test's 35 s deadline. The queued job then
completed. The separate repeat passed without changing the timeout. One serial
preparation worker can still miss a deadline. At 130 km/h the player can cross
384 m in 10.6 s. The browser will slow and hold at an unvalidated edge.

The project check verified 291 frozen inputs, 33 materials and 34 browser
dependencies. All 211 Python tests and 14 JavaScript test scripts passed.
The checks include source expiry, adjacent
geometry, closure, collision, routing, signal, weather and asset regressions.

**Driving checks**

- Bradford, controlled edge starts. Two handoffs, injected temporary failure,
  automatic retry, pause, recovery and reload passed. A separate failure on a
  scene switch kept the original physics body. Retry and saved-drive restore passed.
- Bradford, continuous keyboard drive. Started on Ashbourne Crescent and followed
  seven roads to Moor Close Parade in evening rain. Approximately 582 m, two
  crossings, zero stops, slowdowns, recoveries or body replacements. Surrounding
  preparation was bounded to the three accepted cells. Traffic was off for this run.
- With unrestricted generation on the same Bradford route, the no-traffic
  run finished despite two temporary queue-full responses. The worst frame
  was 116.5 ms. The initial scripted traffic runs collided with oncoming
  traffic. Changing the test driver to keep left and reverse out of blocked
  turns allowed the combined traffic and streaming test to finish. It covered
  about 596 m, backed up twice, crossed twice and finished with 22 simulated
  drivers, zero boundary stops, zero streaming slowdowns and no recoveries.
  At 1920 × 1080 in evening rain, 6,051 frame intervals gave p95 16.8 ms,
  p99 17.0 ms and worst 66.6 ms. One frame exceeded 33 ms. The simulation
  reported four missed steps at the start of sampling and four at the end.
  The two unrestricted drives left 23 distinct Bradford cells, including the
  original three. Their latest preparations averaged 4.48 s. All 33 adjacent
  edge pairs passed the HTTP continuity check. This area had a mix of warm
  sources and new acquisitions. Some directions were repeatedly evicted.
- Synthetic date-line road. Held W for 20.01 km in the Sport with traffic off
  and actual streamed generation. 52 crossings, maximum six resident scenes,
  zero forced slowdowns, stops, body replacements or recoveries. Final measured
  speed 172.3 km/h. The median crossing margin was 31.99 s, minimum 3.79 s and
  51 of 52 margins were at least 5 s. At 1280 × 720, p95 frame interval was
  16.8 ms, p99 17.0 ms and worst 17.9 ms. Three missed physics steps were
  recorded. A separate W/S return drive reloaded an evicted cell after reversing
  with the same body and four crossings.
- Generated synthetic pairs at signed cell addresses ±12,000 and ±12,001.
  Both edges passed. A keyboard drive crossed from 12,000 to 12,001 without
  changing the physics body. This checks addressing 4,608 km from the origin,
  separately from measuring distance actually driven. The synthetic east cell
  `region-01ecea399caac416` also completed a full Blender bake. Geometry took
  0.56 s, mesh construction and acceptance took 10.82 s, the first package
  appeared at 36.33 s and all 36 packages at 206.06 s from original submission,
  including time before requesting details. All ground packages passed a
  separate disk check. No transparent layers were declared.
- Prepared Bradford scene at 1920 × 1080 in heavy rain at night. Over ten
  seconds, 14 simulated drivers, 60.0 fps, p95 and p99 16.9 ms, worst 17.0 ms.
  The night-time density adjustment was enabled. The atlas fetched both live
  layers. Open-Meteo returned Europe/London and weather data. A forced outage
  showed the fallback. Advancing the retry deadline restored live data.
- All 167 garage selections spawned and accelerated in separate browser checks.
  On isolated level asphalt, starting near 95 km/h, the hatchback stopped in
  32.1 m dry and 39.0 m in heavy rain. The bus took 48.3 m dry and 61.5 m wet.
  All 16 street vehicles took longer to stop in heavy rain. This test removed
  external collision fixtures and compared the simulation under the same inputs.
- North Bridge `region-345fd454d3882965` reached **built**. Detailed mesh
  preparation took 33.25 s and independent mesh acceptance 17.91 s. The first
  package completed at 89.82 s and all 36 at 379.79 s from submission. The
  Blender scene was constructed for this build and reused across batches.
  A second pass from disk validated all 36 ground packages and 27 transparent
  passes against their source, mesh and image evidence. A browser view on
  North Bridge displayed 10 cached packages and 22 patches without a visible
  preview gap. Driving onto the connected road needed no recovery. All other
  v13.21 towns above were tested as playable geometry and previews only.
  After restarting the server, both complete districts reopened with detailed
  tiles and the Bradford save resumed successfully.

### What remains open

The browser retains local coordinates through handoffs. Longitude wraps and
the trip has no preset driving distance. In mapped trips a rotated spherical
Mercator projection preserves local angles. Its scale grows with distance from
the rotated equator. At a northward map displacement of 1,000 km the scale
factor is about 1.012. The Earth model is spherical. Extreme distances still
distort dimensions. The picker accepts latitudes up to 85.04° north or south,
leaving space for a source halo. Map coverage and the presence of drivable
roads within those bounds depend on providers. Polar caps remain unsupported.
The low-space indicator warns below 6 GiB. New jobs need at least 3 GiB free.
The free-space checks are admission limits. They do not enforce a fixed quota.

Road closures include unavailable tunnels, some bridges and restricted access.
New starts prefer 15 m of clear roadway, with a shorter fallback when needed.
A clear start cannot predict the next bend. Switching the vehicle
or continuing a save chooses a safe nearby road pose. Exact moving state is not
saved. Traffic can queue or collide, has no live congestion feed, and lacks full
multi-lane, roundabout and emergency response logic. Signals and lighting
schedules are approximations. Roof, lamp, shop and vegetation details include
inference. Lighting can spill across structures and baked shadows are static.

The 20 km mixed mapped drive with cold downloads, the 100 km real-world route,
intercontinental driving and a two-hour memory soak remain unverified.
The automated tests cover selected conditions and routes. They cannot establish
seamless generation worldwide.

### Repeating the checks

Use the [project checks](../README.md#development-and-verification) and start
the server from the repository root. For v13.26, use `verify_corridor.py 055578632c1c2a3d` for the Manhattan
frame and `verify_packages.py region-1c22b93657dd6c3a` for its western area.
The following historical commands assume the v13.25 checkout, the v13.25
jobs above and a synthetic grid generated with latitude 0 and longitude 179.99.
The drive and endurance checks can prepare new jobs. The feature check uses
public map tiles and the live weather endpoint.

```powershell
node batch_v13/verify_drive.cjs
node batch_v13/verify_canal.cjs
node batch_v13/verify_resume.cjs
node batch_v13/verify_turns.cjs
node batch_v13/verify_turns.cjs --traffic --stream
node batch_v13/verify_return.cjs
node batch_v13/verify_endurance.cjs
node batch_v13/verify_handling.cjs
node batch_v13/verify_features.cjs region-d8d6e190ebaf16e9 region-297423aa73a1fdca region-33fec2ff04872475
& $earthPython batch_v13/verify_corridor.py 749e3b39a3169419
& $earthPython batch_v13/verify_corridor.py 108825ad142a6a17
& $earthPython batch_v13/verify_corridor.py 5714802e8b5b28ec
& $earthPython batch_v13/verify_packages.py region-33fec2ff04872475
```
