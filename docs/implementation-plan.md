# Earth Lab implementation plan

**Goal** — Pick a street anywhere on Earth, choose a vehicle and keep driving.
The next road should already be under the wheels when the car gets there.
Weather, traffic, lighting and scenery should stay continuous through every crossing.

**First playable milestone** — Drive out of Bradford, take an unplanned turn,
reverse and return through previously evicted cells without a loading screen,
forced stop, teleport or manual retry. Repeat with optional Blender rendering busy.
Prove this before adding traffic to the same roads.

**Rendering decision** — Keep the fixed top-down view and the existing 2D driving
simulation with height-aware bridges. Use Blender to create reusable 3D assets
and materials for that view. Separate scene data from drawing so a future renderer
can consume the same roads, vehicles and lights. A full real-time 3D conversion
would still need the same streaming fixes. Discuss its cost and visual benefit
with the user before starting one.

This is the original desktop plan for `batch_v13/` on port 47855. Read the
[implementation and test report](free-drive.md) for what has shipped locally
and which acceptance tests remain open.

## Playable builds

| Build | What the player can try | Work required |
| --- | --- | --- |
| Continuous drive | Take a 20 km route, miss a turn, reverse and come back. | Step 1, including a basic road graph. |
| Bradford after dark | Press M, pick a destination, switch from a hatchback to a bus and drive the same junction in daylight and rain at dusk with other drivers. | A small working example from steps 3–6. Compare visuals, handling and frame times before producing the full fleet. |
| Long trips | Cross multiple coordinate frames, save a drive and continue it the next day. | Step 2 can start as soon as the streaming tests pass. Use the same geographic IDs in the map and traffic work. |
| Full game | Drive the entire fleet in different regions, with live conditions or custom settings. | Expand steps 3–6 and pass the combined checks in step 7. |

## What is slowing the game down

The starting point is `streaming-v13.17` at Git revision `0ee6cdc`.
The browser can already drive on validated geometry before Blender finishes.
The investigation identified three ways the game can fall behind.

| Observation | Evidence | Consequence |
| --- | --- | --- |
| Preparation can fall behind | The 19 saved Bradford jobs in frame `8b9baf04714dc39e` took 6.8–47.6 s each, median 19.1 s. The median for the broad source and surface stage alone was 16.8 s. | One serial preparation worker can run out of road. Requesting more cells ahead buys time only temporarily. |
| The request can point the wrong way | In a simulated reverse approach to the west edge, the speed was reset to zero after a temporary failure. When retry became due, `WorldStream` selected the east cell. | Keep demand for the blocked edge until the player turns away or the retry resolves. |
| Work can repeat unnecessarily | With immediate mock responses and 12 updates at 25 m/s, the browser requested the sixth cell ahead seven times. The current cell plus six ahead exceeds the six-scene window. | Separate server preparation from browser residency. Avoid repeated downloads, seam checks and sprite decoding. |

I verified the retained playable file hashes for all 19 cells and ran
`world_grid.seam` on all 24 adjacent pairs, once per pair. All passed. These
are checks on saved inputs in one area. The timing figures come from saved jobs,
and the two scheduling reproductions used simulated inputs. A fresh drive with
uncached sources remains necessary to diagnose the reported stops.

There is a separate reliability issue to reproduce. The saved v13.17 server log
contains eight permission errors reading `render-state.json`. Check whether
optional detail activity can interrupt job status or delivery of accepted roads.

### How much time is available

At a steady rate of travel across the map, a 384 m cell gives the following
time budget. From a centre spawn the first straight edge is only 192 m away.

| Ground speed | Full straight crossing | Centre to first edge |
| --- | ---: | ---: |
| 50 km/h | 27.6 s | 13.8 s |
| 100 km/h | 13.8 s | 6.9 s |
| 130 km/h | 10.6 s | 5.3 s |

Use actual displacement per wall-clock second for these measurements. Turns,
diagonal travel and near-edge starts can require two neighbours almost together.
Track how many seconds of connected road remain and how early each edge becomes
usable. Average generation time alone can hide a stall.

## 1. Make streaming reliable and fast

Work in `web/streaming.js`, `web/app.js`, `region_jobs.py`, `region_prepare.py`,
`scene_builder.py`, `batch_server.py` and `world_grid.py` in this order.

1. **Capture a repeatable drive.** Record position, input, speed, target edge,
   queue age, source reads, individual geometry stages, acceptance, seam time,
   transfer, decode, first draw, collision installation and frame times. Attach a
   reason to every stop. Replay the two scheduling cases above as regression tests.
   Include a server restart with an unfinished job and a failed scene switch.
2. **Keep the next crossing scheduled.** Predict exits from road connectivity,
   actual velocity, steering, reverse and distance to each edge. At junctions,
   cover likely alternatives. At corners prepare both cardinal neighbours and
   the connecting path. Retain the most recent exit demand while stopped.
   Prioritise by time to arrival and measured preparation cost. Expire stale
   requests after turns, deduplicate jobs and reserve capacity for urgent work.
3. **Separate queued, prepared and resident cells.** Keep distant accepted jobs
   on the server. Load the active scene, immediate exits and a return path into
   the six-scene browser window. Protect connecting cells during handoffs.
   Bound failed entries, retry records and diagnostics too. Reconcile orphaned
   queued or preparing jobs after restart. Give polls a progress deadline and
   recover temporary file contention without masking corrupt evidence.
4. **Reduce work per cell.** Profile polygon unions, clipping, pavements, sites,
   parking, vegetation and export separately. Reuse indexed source features
   across overlapping 1,224 m contexts in the single preparation worker. Key
   reuse by source versions, frame, extent and build identity. Share identical
   calculations and defer purely cosmetic work. Keep all geometry, collision,
   closure, material and vegetation evidence required for acceptance.
5. **Make handoffs cheap.** Cache verified edge results against both content
   hashes, direction and validator version. Stage compact browser data, spatial
   indexes, preview drawing and collider descriptions before arrival. Share
   decoded vehicle assets. A missing sprite gets a visible substitute matching
   its real footprint. Install nearby fixtures between physics steps and retain
   the moving body, velocity, gearing, support level and camera.
6. **Handle real outages.** Keep the current area playable. Distinguish temporary
   source failure, queue delay, invalid geometry, low disk space and optional
   detail failure. Show the affected road, retry progress and available detours.
   Slow smoothly before an unavailable edge when necessary. Count every forced
   slowdown as a missed deadline. Never cross an unvalidated edge.

**Exit test** — Run a 20 km mixed route with turns, reversal and motorway speeds
on cached source facts but newly generated cells. Require zero generation stops,
forced slowdowns, unintended recoveries or body replacements. Target a sustained
average under 8 s per new straight-route cell and a 5 s margin before most
crossings. Report the worst margin and every miss. Repeat with fresh acquisition
and report it separately. Test the fastest vehicles at their actual top speeds
on long, straight courses and publish the sustained speed reached before the
first missed deadline. If throughput still falls short, benchmark compiling
a corridor of adjacent cells together before adding more preparation workers.

## 2. Remove the distance ceiling

The current fixed projection, ±10,000-cell index limit and latitude/longitude
guards in `region_jobs.py` and `world_grid.py` impose real limits. Removing the
guards alone would let distance and alignment errors grow.

- Give roads, cells and saved positions stable geographic identities. Keep
  physics near a local origin. Prepare an overlapping fixed frame before the
  current projection exceeds a measured distortion budget.
- Derive the transition from common geographic source samples. Express both
  edges in the same metric frame and compatible vertical reference. Validate
  geometry, heights, grades, material, plants, obstacles, lane links and deck
  connections across the entire edge. Preserve separate ground and deck support.
- Switch frames on a simulation tick. Transform all nearby bodies, velocities,
  headings, camera and route state together. Keep the same physics world.
  Wrap longitude at the date line and supply a polar projection where supported
  by sources. Make selection, search, generation and saved positions agree.
- Bound memory and disk growth. Keep a small moving window, paged location
  history, pinned saves and a quota for new disposable streaming data. Preserve
  existing caches, accepted outputs and failure evidence. Provide storage usage
  and a low-space warning before new work stalls.
- Track coverage gaps explicitly. Add supported tunnels, passages and complex
  interchanges in stages with portals, clearance and collision tests. Offer the
  nearest verified road when a selected point has no safe vehicle spawn.

**Exit test** — Force frequent frame changes on mapped roads including a bridge,
then replay a synthetic journey beyond the old 3,840 km per-axis limit. Test
both directions, the date line, high latitudes, save/reload and incompatible
height sources. Run a separate 100 km mapped drive with bounded resource use.
An unlimited trip length still depends on connected roads and available data.

## 3. Upgrade the driving view and world map

Begin the artwork and map work once the scene interface in step 1 is stable.

**Everyday scenery.** The current runtime view omits several details already
produced by `scene_builder.py`. Deliver compact, visible subsets of mapped road
paint, crossings, kerbs, parking, furniture, trees and shrubs through
`viewer_payload.py`. Draw them in the correct height order. Vary vegetation,
roof finishes and wear deterministically across cell boundaries. Preserve the
distinction between mapped and inferred features. Never invent road markings.

**Blender workflow.** Build a reusable library of asphalt, paving, roofs, trees,
street furniture and vehicle models with consistent scale. Export top-down
colour, normals, roughness, ambient occlusion and light masks. Apply sunlight,
wetness, shadows and illumination at runtime. Start with one Bradford junction
and one elevated crossing. Compare identical camera positions in dry daylight,
rain at dusk and night before expanding the library. Keep optional high-detail
tiles visually consistent with the base view and blend complete packages in
without obsolete daytime shadows or bright square patches at night.

**World map.** Extend the existing Leaflet picker in `web/world-map.js`. Press
**M** to open a full-screen map centred on the vehicle with heading, search,
coordinates, saved places, waypoints, route, coverage and closures. Switch
between **Map** and **Satellite** without losing zoom or selection. Support
zooming out to Earth. M or Escape returns to the previous pause state. Clear
held keys and keep background generation running. Moving to a new start is an
explicit action, with the current drive retained until the new spawn is safe.

Evaluate the installed imagery adapter and [EOX global imagery](https://maps.eox.at/)
for overview coverage. Check resolution, age, allowed use and credits per layer.
Test a high-resolution source at street zoom where coverage permits. One option
is [MapTiler Satellite](https://www.maptiler.com/satellite/), whose
[Tiles API](https://docs.maptiler.com/cloud/api/tiles/) needs a key. No paid
service is assumed. Keep attribution visible and follow the
[OSM tile policy](https://operations.osmfoundation.org/policies/tiles/).
Keep map imagery requests independent of driving lookahead. Fall back to the
local road overlay when offline.

**Exit test** — Confirm map and car alignment after frame changes, keyboard
focus, failed imagery, location switching and reload. Record before/after
captures while driving through a partially upgraded region with no seams,
duplicate objects or changes to collisions.

## 4. Build one drivable fleet

The player selector exposes four vehicles. The parking manifest contains 21
kinds and 151 artwork variants. Audit those dimensions, assets, colliders and
handling profiles before expanding the selection.

- Replace separate player, parking and traffic lists with one versioned catalogue.
  Every model and livery appearing on a road or in a parking space must be
  selectable in the garage. Use the same dimensions, lights and collision hull
  in each role. Check clearance before switching and offer a nearby suitable
  spawn if a bus cannot fit.
- Start the new Blender fleet with a hatchback, saloon, SUV, sports car, van,
  rigid truck, city bus, police car and ambulance. Add estates, taxis, pickups,
  coaches, delivery vehicles and articulated lorries. Give trailers a physical
  joint and test reversing and swept turns. Keep race cars available in the
  garage and rare in everyday traffic.
- Tune wheelbase, mass, inertia, axle loads, tyres, steering lock, suspension
  load transfer, torque, gearing, braking and drag per vehicle. Preserve the
  existing 30 units per metre and intentional 60 Hz / 1⁄75 s engine step while
  calibrating against measured distance and time. Use measured specifications
  where available and document estimates for original vehicles.

**Exit test** — Automatically spawn, drive, brake, reverse, recover and switch
every entry. Record acceleration, stopping distance, turning circle, slalom,
hill start, wet grip and clearance on the same courses. Verify visible body
size, contact points and collision response. Compare the hatchback, bus and
loaded truck side by side before tuning the full fleet.

## 5. Add local time, weather and night driving

- **Time** — Separate **Live local time** and **Custom**. Use UTC, the vehicle's
  geographic time zone, daylight-saving rules and solar position. Custom mode
  has date, time, freeze, 1×, 5×, 15× and 60×. Keep physics, signal phases and
  driver reactions on simulation time. Resynchronise live time on resume.
- **Weather** — Offer **Live weather** independently of the clock plus clear,
  cloudy, fog, drizzle, heavy rain, storm and snow. Use the installed Earth
  weather reader as a reference and evaluate [Open-Meteo current conditions](https://open-meteo.com/en/docs).
  Its current values are model estimates at 15-minute intervals. Display source,
  local observation or model time, age and stale status. Check the
  [service terms](https://open-meteo.com/en/terms) before distribution.
- **Continuity** — Fetch by coarse location and time in the background,
  deduplicate, respect provider limits and retry with backoff. Blend changes
  across cells. Keep the last relevant reading through a short outage and show
  a clearly labelled fallback when it expires. Never carry Bradford weather
  into a newly selected city. Explain which coordinates go to providers.
- **Effects** — Drive sun direction, cloud shadows, fog visibility, rain,
  spray, standing water and accumulating snow from a shared environment state.
  Feed the existing physics weather input from local wetness and snow cover.
  Use the same traction and visibility for traffic. Allow roads to dry gradually.
- **Night** — Fade street lamps, varied window lights and shop signs in at
  dusk. Use mapped lamp positions, opening hours and lighting tags when present.
  Label inferred placement and schedules. Add headlights, brake lights,
  indicators, reverse lights and emergency beacons. Keep signals legible all
  day and prevent light from leaking through bridges and buildings.

**Exit test** — Compare local clock and sun transitions in multiple time zones,
including daylight-saving changes, fractional offsets and polar day/night.
Replay recorded weather, cross a forecast boundary, disconnect and reconnect.
Verify longer wet stopping distances, readable road edges and continuous lights
while crossing between cells.

## 6. Simulate traffic in real time

The initial traffic system simulates individual drivers. A later congestion
feed could adjust traffic volumes and speeds where suitable data exists.
Represent live measurements and simulated behaviour separately in settings.

1. Build a directed lane graph shared by map routing, lookahead and traffic.
   Start this graph during step 1. Use mapped driving side, access, one-way
   rules, turn restrictions, speed limits, junctions and supported surfaces.
   Infer missing lane paths conservatively and keep them separate from painted
   markings. Exclude closed roads, invalid seams and unsuitable vehicle routes.
2. Replace the illustrative two-axis signal loop in `web/signals.js` with
   persistent intersection controllers. Share phases between lamps, drivers
   and adjacent cells. Model stop and yield priority, amber, all-red clearance,
   roundabouts, turn conflicts and blocked exits. Prevent conflicting greens.
3. Give drivers destinations, reaction time, following distance, gap acceptance,
   lane changes, merge behaviour and safe braking. Add bus stops where supported,
   truck restrictions and yielding to emergency vehicles. Vary density by road,
   local hour and weather. Include traffic off and density controls.
4. Simulate nearby vehicles with collision bodies in the player's world.
   Use cheaper lane movement further away and aggregate distant demand.
   Keep stable vehicle identities at boundaries. Spawn and retire out of sight,
   preserve queues and avoid overlapping the player. Traffic may use only
   validated roads and must never monopolise the player's preparation queue.

**Exit test** — Run seeded junction and motorway scenarios, then drive through
left-hand traffic in Bradford and right-hand traffic in Berlin and Brooklyn.
Check red-light stops, turns, queues, emergency yielding, player collisions,
bridge separation, handoffs and recovery from blocked lanes. Require no
duplicate vehicles, visible spawn jumps or unresolved simulation deadlocks.

## 7. Finish the game and verify it

Replace the developer panel with a start screen, **Continue drive**, world map,
garage and settings. Save location, vehicle, waypoints, time, weather and
preferences. Keep a compact speed, gear, next-turn and local conditions display.
Put diagnostics behind a toggle. Add smoothly damped follow and zoom controls,
remappable input, readable high-contrast signals, reduced flashes and separate
volume controls for engines, tyres, traffic, weather and ambience.

| Release check | Evidence required |
| --- | --- |
| Smoothness | Target 60 fps at 1080p on the reference PC, 95th percentile frame time ≤20 ms and 99th ≤33 ms. Report worst frames, missed physics steps, traffic count, hardware and settings while streaming at night in rain. |
| Resource stability | Run for two hours, revisit evicted cells and track browser, server, GPU and disk use separately. Preserve the six-scene window and 384 MiB decoded tile cache. Check for growth in sprites, bodies, fixtures and queues. |
| Real driving | Cover dense cities, open roads, hills, bridges, rural areas with sparse data and abrupt turns. Include cold downloads, warm facts, retained jobs, network loss and optional GPU work. Use ordinary driving inputs without repositioning between edges. |
| Recovery | Exercise actual HTTP requests and rendered pages for pause, vehicle changes, map focus, save/reload, failed location changes, retries, restart, low disk and damaged detail packages. |
| Generation | Record terminal job results for acceptance scenes. Independently validate all 36 ground packages and every declared bridge and overhead pass, including hashes, dimensions, alpha and coverage. Report browser display separately. |

### Delivery rules

Keep the maintained game playable after each milestone. Preserve prior source
inputs in Git. For each behaviour-changing build use a new
`freeze_renderer.py --id streaming-v13.N` identity and separate outputs. Keep
the single preparation, mesh and GPU workers. Leave the installed Earth adapters,
shared cache and separate RacingVibes checkout intact.

Run the [project checks](../README.md#development-and-verification), focused
regressions and browser drives for each affected build. Store new runs under
ignored `batch_v13/custom/` with unique names. Preserve failures and distinguish
fresh downloads, cached facts, playable geometry, reused or new meshes and
Blender scenes, first tile, all packages and browser loading. Publish a short
comparison for each milestone showing which routes passed, where the game still
stopped and what remains unverified.
