# Earth Lab

Earth Lab builds top-down driving scenes from map data. Blender bakes the
environment as an optional quality upgrade; the browser draws runtime scenery
and drives a dynamic car using the copied RacingVibes
vehicle, gearbox and Planck physics runtime.

**The maintained game is `batch_v13/`, renderer `streaming-v13.31`, on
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

If a chat link previews the launcher, open the repository folder in File
Explorer and double-click **Play Earth Lab.cmd** there. With the server
running, use [Play Earth Lab](http://127.0.0.1:47855/) directly. Closing
the browser leaves the server running.
**Stop Earth Lab.cmd** stops it. Open the Gallery from the footer to see earlier
outputs. Try `53.768121, -1.849015` for Bradford or `53.726298, -1.859909`
for Halifax. Select a point, generate the area, then drive when its roads are
accepted. Blender scenery is an optional upgrade under Streaming & diagnostics.
It can take several minutes to finish a detailed district.

If the car slows for unverified road ahead, the game is still preparing the
next area. You can turn back or wait. The car can move forward again as soon
as that crossing passes its checks. If the message asks you to retry, open
**Earth Lab → Streaming & diagnostics → Retry scenery / surroundings**.
An edge that fails the road or height checks stays closed. Try another street
or pick a new location with **M**.

| Control | Action |
| --- | --- |
| W / S or up / down | Accelerate, brake and reverse |
| A / D or left / right | Steer |
| Space / P / R | Brake, pause or recover |
| M / Escape | Open the world map or return to the car |
| L | Toggle beacons in a police car or ambulance |
| Earth Lab menu | Switch vehicles, adjust time, weather and traffic, save or continue |

The atlas switches between street maps and satellite imagery. Click to choose a
destination and set a waypoint or bookmark. A route appears on connected roads
when available. Distant targets show a direct bearing. Switching locations is
a separate action. The car stays in the existing scene during preparation.

Live local time and live weather are independent. Both use the selected game
location rounded to 0.01 degrees with Open-Meteo. The desktop clock supplies
the current instant. Custom time supports a frozen clock and speeds up to 60×.
Traffic is simulated. Choose the driving side manually when regional guesses
are wrong. Saved drives refer to the local job and a safe point on its road.
Keep the same browser profile and local server address to use them.

Read the [test report and remaining limits](docs/free-drive.md) before relying
on long trips. Fresh downloads and dense junctions can still outrun preparation.

Generation uses the existing Earth Python environment (including Shapely,
NumPy, Pillow and the installed map readers), adapters under
`%LOCALAPPDATA%/Programs/BeamNG.Earth.Landmark.Exploration/server`, and portable
Blender at `tools/blender-4.5.14-windows-x64/blender.exe`. Downloaded source facts
reuse `%LOCALAPPDATA%/beamng-earth/cache`. These machine-local dependencies are
not distributed in Git. Do not create a separate dependency stack or modify
the installed adapters as part of routine development.

## Journey storage

Selecting **Drive area** for another location on the map or in search
clears the trip you leave once the new car and scene load. This includes
the previous drive save, generated roads, streamed areas and detailed
scenery for that trip in this build. A long drive keeps every generated
area until then. Bookmarks, settings and shared provider data stay.
Multiple tabs share one disk store. A tab still on the retired trip will
need to start a new trip. Opening the map or generating a preview alone
does not clear a trip. A failed switch keeps the previous drive available.

There is no fixed disk quota. New areas need at least 3 GiB free before
preparation starts, including the first area of the destination. The game
warns below 6 GiB. See [storage details](docs/free-drive.md#journey-storage).

## Development and verification

[The edition README](batch_v13/README.md) explains streaming, readiness and
current acceptance. [Development notes](docs/development.md) describe the code,
design decisions, sources, historical recovery and remaining limits.
The [implementation plan](docs/implementation-plan.md) covers continuous
driving, the world map, Blender artwork, vehicles, weather and traffic.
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
The desktop tests cover selected routes and simulated traffic. Android support,
worldwide accuracy, full 3D suspension and tunnel interiors remain open.
