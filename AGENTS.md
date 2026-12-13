# Working in Earth Lab

Read `README.md`, `batch_v13/README.md` and `docs/development.md` before changing
behavior. `batch_v13/` is the only maintained game, on localhost port 47855.
Root `launch.py` and `stop.py` delegate to it. Older editions are recoverable
from Git; do not recreate them as parallel maintained games.

## Boundaries and reproducibility

- Inspect Git status and diffs first; preserve existing user work.
- `batch_v13/freeze.json` binds renderer, viewer, isolated driving runtime,
  shared adapter and material manifest. Never refactor or format frozen files
  as cleanup, or refresh hashes in place. Behavior changes require an explicit
  new `streaming-v13.N` identity with `freeze_renderer.py --id ...` and separate
  cache/output identity. Preserve prior inputs in Git before replacement.
- Historical `development-*` snapshots are recoverable as described in
  `docs/development.md`. Do not commit duplicate historical trees routinely.
  Keep an exact snapshot locally when a retained-input replay requires it.
- Generated jobs, provenance, logs, certificates and tiles belong under ignored
  `batch_v13/custom/`. Never overwrite failed evidence to imply success, copy
  accepted images between identities, or treat a submission as completion.
- Keep shared `assets/materials/`, editable
  `assets/materials/reference/road-materials.blend`, `web/rv/` dependencies and
  `racingvibes-source-snapshot.json`. Preserve licences and attribution.
- Do not bulk-delete caches, renders, tools or local evidence. Do not commit
  server tokens, environments, downloaded Blender binaries or numbered Blender
  backups. The completed edition cleanup intentionally superseded the old
  requirement to retain every edition in the active checkout.
- `earth_backend.py` uses installed Earth adapters and the shared downloaded
  cache. Do not modify that installation, start BeamNG, or change the separate
  RacingVibes repository as incidental cleanup.

## Implementation and acceptance

- The active server is `batch_server.py`; `region_jobs.py` coordinates one
  preparation worker, one detailed-mesh worker and one GPU worker. Keep the
  current scene playable while another cell builds or fails.
- Playable source geometry, detailed meshes and atomic ground/bridge/overhead
  tile packages have independent acceptance. A preparation or first tile is
  not completion of all 36 packages. Keep content hashes and rejection gates.
- Cells use a fixed local frame. Connect only after full-edge geometry, height,
  grade, material and vegetation checks. Keep the same moving physics body
  through handoffs; do not rebuild its world to switch scenery.
- Maintain shared canonical ground planes, reciprocal surface connections,
  clearance/profile acceptance, height-aware collision and separate deck/ground
  support. OSM layer numbers are never heights in metres.
- Retain mapped evidence and label inferred roofs, widths, plants, wear, bridge
  profiles and regional defaults. Do not invent markings from absent data.
- The six-region metadata window and 384 MiB decoded tile cache are distinct
  from total application/GPU memory. Camera/frontier demand expires; an already
  running Blender scene construction is not immediately preemptible.

## Run and check

Run from the repository root in PowerShell with the existing environment:

```powershell
$earthPython = "$env:LOCALAPPDATA\Programs\BeamNG.Earth.Berlin.Realism\.venv\Scripts\python.exe"
& $earthPython launch.py
& $earthPython tools/check_project.py
& $earthPython -m unittest discover -s batch_v13 -p 'test_*.py'
foreach ($check in Get-ChildItem batch_v13/test_*.cjs) {
    node $check.FullName
    if ($LASTEXITCODE) { throw "Failed: $($check.Name)" }
}
& $earthPython stop.py
```

Choose checks that exercise the change. Confirm actual HTTP and rendered-page
behavior for server/viewer changes, including driving, pause, recovery, switching,
reload and failure/retry where affected. Generation changes require terminal job
status and independent checks of all 36 ground packages and every declared
transparent pass. Do not trigger Blender for documentation-only changes.
Separate fresh acquisition, cached source reads, retained mesh/scene reuse,
first tile, complete output and browser loading in reports. Saved verification
JSON is prior evidence. Desktop success is not Android or worldwide acceptance.
