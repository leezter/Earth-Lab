# Free drive on Windows

Build `streaming-v13.24` runs the top-down game in `batch_v13/` on port 47855.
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
- Real-time simulated drivers follow directed roads with inferred lane offsets,
  stop and signal controls, turn restrictions when present, speed limits,
  gaps, some junction reservations and nearby collision bodies. Choose left or
  right manually if the inferred driving side is wrong. The time of day affects
  demand. Weather changes speed, visibility and grip.
- **M** pauses the drive and opens the atlas. Street and satellite layers,
  bookmarks, car position, closure overlays and a waypoint are available.
  Routing uses loaded connected roads. A direct bearing appears when a route
  cannot be verified. Satellite imagery is the 2016 EOX overview mosaic and
  enlarges past native zoom 14. Live weather is an Open-Meteo model reading.
  Both live settings use the game coordinates, rounded to hundredths of a degree.
  Current readings are cached for ten minutes. When the reading gets too old,
  the HUD indicates fallback. Without time zone data, civil time is approximate.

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
No automatic deletion or quota management was introduced.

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
the server from the repository root. The following commands assume the v13.21
jobs above and a synthetic grid generated with latitude 0 and longitude 179.99.
The drive and endurance checks can prepare new jobs. The feature check uses
public map tiles and the live weather endpoint.

```powershell
node batch_v13/verify_drive.cjs
node batch_v13/verify_turns.cjs
node batch_v13/verify_turns.cjs --traffic --stream
node batch_v13/verify_return.cjs
node batch_v13/verify_endurance.cjs
node batch_v13/verify_handling.cjs
node batch_v13/verify_features.cjs region-123880603c5c1013 region-7f74937818010cba region-345fd454d3882965
& $earthPython batch_v13/verify_corridor.py 8b9baf04714dc39e
& $earthPython batch_v13/verify_packages.py region-345fd454d3882965
& $earthPython batch_v13/verify_packages.py region-01ecea399caac416
```
