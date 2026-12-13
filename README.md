# Earth Lab

Earth Lab builds top-down driving scenes from map data. Blender bakes the
environment as an optional quality upgrade; the browser draws runtime scenery
and drives a dynamic car using the copied RacingVibes
vehicle, gearbox and Planck physics runtime.

**The maintained game is `batch_v13/`, renderer `streaming-v13.17`, on
http://127.0.0.1:47855/.** Earlier games and duplicate development snapshots
have been removed from the working tree. The directory name stays unchanged
because source paths participate in renderer and cache identities.

## Run

On this Windows setup, double-click **Play Earth Lab.cmd**, or run from the
repository root in PowerShell:

```powershell
$earthPython = "$env:LOCALAPPDATA\Programs\BeamNG.Earth.Berlin.Realism\.venv\Scripts\python.exe"
& $earthPython launch.py
& $earthPython stop.py
```

Launch opens the gallery; follow its driving link, or open `/` directly.
Closing the browser leaves the server running. **Stop Earth Lab.cmd** stops it.
Search or click the map, select a location and generate it. Existing accepted
areas remain playable during generation. WASD/arrows drive, S brakes then
reverses, Space brakes, P pauses and R recovers.

Generation uses the existing Earth Python environment (including Shapely,
NumPy, Pillow and the installed map readers), adapters under
`%LOCALAPPDATA%/Programs/BeamNG.Earth.Landmark.Exploration/server`, and portable
Blender at `tools/blender-4.5.14-windows-x64/blender.exe`. Downloaded source facts
reuse `%LOCALAPPDATA%/beamng-earth/cache`. These machine-local dependencies are
not distributed in Git. Do not create a separate dependency stack or modify
the installed adapters as part of routine development.

## Development and verification

[The edition README](batch_v13/README.md) explains streaming, readiness and
current acceptance. [Development notes](docs/development.md) describe the code,
design decisions, sources, historical recovery and remaining limits.
[AGENTS.md](AGENTS.md) gives maintenance rules.

```powershell
& $earthPython tools/check_project.py
& $earthPython -m unittest discover -s batch_v13 -p 'test_*.py'
foreach ($check in Get-ChildItem batch_v13/test_*.cjs) {
    node $check.FullName
    if ($LASTEXITCODE) { throw "Failed: $($check.Name)" }
}
```

The project check verifies frozen inputs, material checksums and browser asset
dependencies without generating scenes. Browser integration scripts are described
in the edition README. Saved reports are historical evidence, not a new test run.

This is a desktop generation prototype. Playable map previews, accepted detailed
meshes and completed image packages are separate states. New cells and detailed
imagery can lag driving; unvalidated boundaries remain closed. Inferred roofs,
vegetation, widths, bridge profiles and terrain are not surveyed reconstruction.
Android, worldwide visual accuracy, full 3D suspension/falling, tunnel interiors,
traffic, audio and live lighting have not been delivered.
