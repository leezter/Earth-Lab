# Development map and retained decisions

## Code and data flow

`batch_v13/batch_server.py` serves `web/` and JSON APIs. Its `/rv/` route uses
isolated `batch_v13/runtime/` first, then two shared files in root `web/rv/`
(Planck and authored colliders). `earth_backend.py` supplies installed map-reader
access and HTTP primitives; retain it despite removing the root Canvas game.
No earlier edition is imported.

`region_jobs.py` owns jobs, bounded preparation/mesh/render queues and camera
demand. `region_prepare.py` assembles facts and accepts playable geometry;
`region_mesh.py` runs `prepare.py` and independent mesh acceptance.
`incremental_render.py` invokes Blender's `bake.py`, retains scenes and publishes
complete packages through `tile_publish.py`. `region_integrity.py` binds source,
mesh and image certificates to content. Frozen `custom_places.py`/`custom_worker.py`
and nearby-place tools remain supporting utilities; the active server uses
`region_jobs.py`.

`scene_builder.py`, `road_*`, `roof_styles.py`, `pavements.py`, `site_*`,
`landcover.py` and `v9_*` assemble scenery. The `v9_` names identify current street
modules, not another game. `bridge_*`, `surface_network.py`, `layered_network.py`,
`terrain*` and `surface_mesh.py` solve surfaces, terrain, clearances and meshes.
`performance*` retains stage timing, spatial indexes and deterministic caches.

Browser `app.js` owns input/car; `streaming.js` owns the region window/handoffs.
`baked.js`/`tile-cache.js` manage image packages, `preview.js` draws map geometry
and `elevation.js` resolves support. `bridge-collision.js`/`bridge-compositing.js`
separate contact and visual ordering. `picker.js`/`world-map.js` select locations.

The map reader selects one complete local Overture release or consults the
adapter catalogue on a miss. `map_release.py` records the release in source
evidence and retries a retired release against the whole extent. Discovery
is local to Earth Lab. Separate jobs can use different releases, so full
boundary validation still applies. The shared adapter installation is unchanged.

`web/scenery-worker.js` paints the ground ahead of travel. `traffic.js` owns
the lane graph, nearby bodies and junction reservations. `navigation.js` traces
paths over verified links. `conditions.py` and `web/environment.js` supply
weather, local time, lighting and grip. The new Blender vehicles come from
`tools/build_fleet.py`. Build into a fresh ignored review directory, inspect
the images and dimensions and use a new freeze for accepted asset changes.
Git attributes reproduce the required source line endings on checkout.

## Decisions future changes must preserve

- Physics positions/velocities use **30 engine units per metre**. Authored
  inertia/collider dimensions are distinct from metre-scaled sprite artwork.
  As of v13.21 the engine advances at 75 fixed steps per second of elapsed
  time. The previous 60 steps at 1/75 second advanced 0.8 simulation seconds
  per second. Interpolation now uses the same fixed interval. Original copied
  hashes are in `racingvibes-source-snapshot.json`.
- Roads have exclusive material ownership on a shared millimetre grid. Node
  boundaries together before ownership/export: separate rounding reintroduces
  overlaps. Keep independent coverage and overlap acceptance.
- Mapped attributes precede labelled inferred fallbacks. Roof finish inference
  is deterministic and independent of geometry randomness. Pavements, cycle/bus
  lanes, crossings, bays and furniture require supported evidence. Unsupported
  layered/enclosed parking is omitted from surface paint.
- Roof/ground triangulation preserves courtyard holes and mesh coverage.
  Near-coincident roof edges are stabilised on a 1 nm grid without relaxing
  coverage or changing the roof height function.
- Each mapped trip uses one rotated spherical Mercator frame. Use
  `projection.py` and `web/projection.js` together. The origin is on the
  rotated equator. X wraps by a circumference. Always invert bridge clips
  through the same projection. Keep the 612 m source and DEM context.
  The water surface uses a 30 m neighbourhood around each mapped DEM post
  and two smoothing steps. A single level for the whole region made adjacent
  canal crops disagree. Old mapped jobs require regeneration in the new
  frame. Python and browser terrain endpoints use a 0.1 micrometre tolerance.
- Terrain layers share canonical planes. Deck/ground support is separate; OSM
  layers establish ordering, not metric heights. Profiles, slabs, approaches
  and clearances are constrained inference. Same-slab members must not occlude
  each other; higher roofs use separate sparse passes. A mapped shared-node
  portal permits bank/deck transfer, not jumps to unrelated roads. Unknown
  building intersections remain blocking.
- Validate complete edges (geometry, material, height, grade, vegetation) before
  connecting. Keep reciprocal connectivity and the same car body. Do not erase
  rejection reasons or widen tolerances to force a location through.
- Playable geometry, mesh, first tile, all 36 packages and browser decode are
  separate measurements. Cached downloads, meshes and Blender scenes are not
  fresh acquisition/builds. Scene construction can block priority changes;
  two-package fairness starts afterwards. Worldwide throughput is unproven.

## History and recovery

Cleanup baseline: Git commit `a766805a5c860c65e80583c86db52e9b6f2f2d41`
(4 November 2026). It contains the removed root Canvas game, `study/`, `batch/`,
v2â€“v12, their reports and duplicate development snapshots. For example:

```powershell
git show a766805a5c860c65e80583c86db52e9b6f2f2d41:batch_v10/README.md
git log --all -- batch_v4/road_materials.py
```

The progression was Canvas â†’ Blender bake â†’ shared multi-location pipeline â†’
land cover/canopy â†’ roofs â†’ road materials â†’ pavements â†’ sites/boundaries â†’
markings â†’ geometry/parking â†’ street details â†’ bridges/terrain â†’ connected
cells/performance â†’ shared regional preparation â†’ continuous priority rendering.
Applicable roof, ground, spawn, signal, bridge-compositing and elevation regression
tests were moved into v13; obsolete streaming tests use superseded APIs.
The current code incorporates these capabilities. The old bridge plan is
historical; current implementation/tests take precedence over its proposals.

Machine-local retired folders, jobs, logs, shortcuts and screenshots moved intact
to `../Earth-Lab-retired-2026-11-04/`. Its `retirement-manifest.json` records original
paths and baseline commit. This local archive is not a runtime dependency or a
substitute for Git. Current v13.10 jobs/frames remain in `batch_v13/custom/`.
The editable material study and image moved to `assets/materials/reference/`;
its numbered recovery backup remains in the retired folder.

`freeze_renderer.py --id streaming-v13.N` creates a new identity for real renderer/
viewer changes. Its exact local `development-*` snapshot is ignored; commit the
maintained sources and freeze together. Cleanup changed none of v13.10's 252
frozen input bytes or cache identity. Never run the freezer to bless a mismatch.

`reuse_preparation.py` permits explicitly checked scheduler-only adoption;
`rebuild_support.py` permits constrained retained-fact/support reconstruction.
Neither copies accepted images. Both need the source identity's exact
`development-<identity>/source-manifest.json`; reprojection can need its terrain
module. For historical replay, restore just that snapshot and source job from
the local archive (or snapshot from baseline Git) to their original paths first.
Validate source hashes/certificates, preserve failures and label all reuse.
Normal fresh generation needs no historical snapshots.

Earlier timeouts and unsuccessful experiments, including v13.8, are not accepted
builds. `verification.json` retains v13.10 evidence; the archive/Git retain the
chronology. Desktop checks do not establish Android, all-route, cross-datum,
full 3D, or worldwide visual acceptance.

## Sources and licences

- The atlas credits OpenStreetMap contributors and [EOX Sentinel-2 cloudless](https://maps.eox.at/),
  2016, containing modified Copernicus Sentinel data, CC BY 4.0. Imagery is
  for the map. The street scene uses generated geometry and materials.
- [Open-Meteo](https://open-meteo.com/) supplies modelled current conditions
  and time zone names in live modes. Check provider terms for distribution.

- Map geometry: Overture Maps and upstream OpenStreetMap contributors, Microsoft,
  TomTom and other providers. Retain [Overture attribution](https://docs.overturemaps.org/attribution/)
  and [OSM ODbL attribution](https://www.openstreetmap.org/copyright). Berlin
  survey/provider provenance remains in each job's inputs.
- Land cover: Zanaga et al. (2022), **ESA WorldCover 10 m 2021 v200**, CC BY 4.0,
  [dataset](https://doi.org/10.5281/zenodo.7254221). A 5 m sampling grid does not
  improve source resolution; masks are smoothed and overridden by vectors.
- Canopy: **High Resolution Canopy Height Maps by Meta and WRI**, CC BY 4.0,
  [registry and imagery notice](https://registry.opendata.aws/dataforgood-fb-forests/),
  product `forests/v2/global/dinov3_global_chm_v2_ml3/chm/`. Source imagery is
  Maxar; tree positions, species, crowns and shrubs remain inferred.
- Terrain: [Mapterhorn/upstream providers](https://mapterhorn.com/attribution)
  (including Geoportal Berlin where used) and
  [AWS Terrain Tiles/upstream attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
  Retain actual provider licences; use relative local heights rather than
  assuming common datums or fusing OSM `ele` without conversion.
- Photographic materials: **Powered by Poly Haven**, [CC0](https://polyhaven.com/license).
  `assets/materials/batch-manifest.json` retains exact URLs, authors, dimensions
  and checksums. Family appearance and procedural wear are inferred.
- Vehicle artwork/physics: user's RacingVibes snapshot. Planck's bundled licence
  header and Leaflet's `LICENSE` remain with those dependencies. Blender Cycles
  renders the environment. No BeamNG game materials are redistributed.
