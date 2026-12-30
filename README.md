# DriveWorld

A driving simulator that runs in the browser from static files. You drive real cars through a real, true-scale section of
Miami: 6 × 6 km of Downtown, Brickell, Little Havana, PortMiami and the MacArthur and Rickenbacker causeways, built from
OpenStreetMap roads, names, limits, building footprints and heights.

## Publish it on GitHub Pages

1. Create a repository on GitHub and push this folder to its `main` branch:
   ```sh
   git init -b main && git add . && git commit -m "DriveWorld"
   git remote add origin https://github.com/<you>/<repo>.git
   git push -u origin main
   ```
2. In the repository, open **Settings, Pages** and set **Source** to **GitHub Actions**.
3. Open the **Actions** tab. If the first run started before step 2, press **Re-run jobs**.
4. The game is at `https://<you>.github.io/<repo>/`. Every later push to `main` redeploys it.

No secrets, keys or server are needed. All paths are relative, so any repository name works.

## Run it locally

Node 22 or newer.

| Command | Does |
|---|---|
| `npm install` | installs the build tools |
| `npm run dev` | development server |
| `npm run build` | type-checks and writes the static site to `dist/` |
| `npm run preview` | serves `dist/` |
| `npm run validate` | drives every car on a test strip and compares it with published figures |
| `node tests/e2e/logic.mjs <url>/?debug&q=low` | plays the game in headless Chrome: driving, earnings, crashes, traffic, saves (`npm run dev` first; set `CHROME` to your Chrome binary) |

## Controls

W or Up accelerates, S or Down brakes and then reverses, A/D or Left/Right steer, Space is the handbrake. C camera, M map,
H horn, L headlights, E/Q shift, R recover, Esc pause. Drag to look around. Keys can be changed in Settings. A gamepad works.
Phones get a steering wheel or buttons, pedals that respond to where you press, and the rest as buttons.

## What is done and what is not

| Stage in the brief | State |
|---|---|
| 1 Core simulator | Done |
| 2 Real Miami | Done, except terrain: the ground is flat (Miami is 1 to 5 m above the sea), and bridge heights are derived, see `docs/MAP_DATA.md` |
| 3 Advanced physics | Done: suspension, combined-slip tyres, load transfer, engine, clutch, gearboxes, differentials, ABS, TC, ESC, aero, wet roads, damage |
| 4 Mobile | Done; tested in an emulated phone only, not on real devices |
| 5 Economy and garage | Done |
| 6 Visual realism | Done, except interiors: only the Ferrari 458 has one, so the cockpit and driver's seat cameras exist only there. Its mirrors show the sky, not the road behind |
| 7 Traffic | Done: lanes, limits, signals, stop lines, gaps, turns, parked cars. No pedestrians, no lane changes, no roadside signs |
| 8 Other cities | Not started. The bake tool accepts any city's OpenStreetMap data; New York, Paris and Italy are listed in the game as not built |
| 9 Final optimisation | Partly. LOD, streaming, instancing, adaptive resolution and quality levels are in. Frame rate has not been measured on a real GPU. No texture compression to KTX2, no WebGPU renderer (WebGL 2 only), no occlusion culling |

Other gaps: car damage changes handling, power and steering but not the bodywork. The PortMiami tunnel is left out. Eleven of the
brief's 18 brands have no car yet, because no model with a clear licence was found: see `ASSET_LICENSES.md`.

## How it is put together

- `tools/bake-map.mjs` turns raw OSM data into 428 static 250 m chunks. The browser never contacts a map server.
- `src/world` streams chunks around the car. A Web Worker triangulates them and builds the collision and surface data.
- `src/physics` is a self-contained 300 Hz vehicle model with no engine dependency, so it can be tested in Node. It replaces
  Havok, whose vehicle needs would have been met only by its rigid-body solver.
- `src/engine` holds the sky, light, weather and the two shader plugins that draw the ground and the building facades.
- `src/traffic`, `src/audio`, `src/cameras`, `src/controls`, `src/mobile`, `src/economy`, `src/storage`, `src/dealership`, `src/ui`: as named.

More: `docs/MAP_DATA.md` (what is surveyed, what is derived, how to add a city), `docs/VEHICLES.md` (figures, sources, test
results), `ASSET_LICENSES.md` (every asset).

## Saves

Progress is kept in IndexedDB, in one browser on one device. Clearing site data deletes it. Player profile has export and
import as a JSON file.
