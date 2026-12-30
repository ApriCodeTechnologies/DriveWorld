# Asset licences

Nothing here was extracted from a commercial game by this project. Everything was obtained from public repositories; the
notes say where a licence statement was taken on trust and should be confirmed before any commercial use.

## Car models (CC BY 4.0)

Licence: [Creative Commons Attribution 4.0](https://creativecommons.org/licenses/by/4.0/). Attribution is required and is
shown in the game under Settings, Credits. The converted files (rescaled, wheels separated, materials labelled, textures
re-encoded) come from [shahidfoy/TheOpenSpace](https://github.com/shahidfoy/TheOpenSpace), whose `public/models/CREDITS.txt`
records title, author, source and licence for each. This project re-tints paint, replaces glass, lamp and rubber shading,
and bakes simplified versions for traffic (`tools/make-traffic.mjs`).

| File | Original title | Author | Source |
|---|---|---|---|
| `cars/prius.glb` and traffic | Toyota Prius 2012 | Doz3 | https://sketchfab.com/3d-models/04eaf6b288cc466785365b7d985e3b29 |
| `cars/civic.glb` | Honda Civic Type R -98 (Free Asset) | tiedtke | https://sketchfab.com/3d-models/b9604dd71c6546ec842702682019492a |
| `cars/ae86.glb` | Toyota Corolla AE86 Trueno | Lexyc16 | https://sketchfab.com/3d-models/fe02fba6302e450ea8424591493341ea |
| `cars/camry.glb` | Toyota Camry 2020 | ItsDiyor | https://sketchfab.com/3d-models/236a5a6e2fa6420fbdf641f4800cd544 |
| `cars/crv.glb` and traffic | 2025 Honda CR-V 1.5 VTEC Turbo CVT | palma123.jaat | https://sketchfab.com/3d-models/91c6673859444597bf006a0ef8570005 |
| `cars/rav4.glb` | 2021 Toyota RAV4 Hybrid | tonielpro520 | https://sketchfab.com/3d-models/de74fe4e98004c92b1103947597d1b53 |
| `cars/f150.glb` | Ford F-150 | Car2022 | https://sketchfab.com/3d-models/c205cde66b1d4f14b1820b89de7b8d23 |
| `cars/gclass.glb` and traffic | Mercedes Benz G-class W263 | Lexyc16 | https://sketchfab.com/3d-models/1a2a52b16cad4e618af347461817895c |
| `cars/model3.glb` and traffic | Tesla M3 model | wintrez | https://sketchfab.com/3d-models/3a602469d7874d1397efa67182198705 |
| `cars/challenger.glb` | ( FREE ) Dodge Challenger SRT | Lambo_SC04 | https://sketchfab.com/3d-models/38a1fd572beb433fa2d26d8c1070c8fa |
| `cars/p930.glb` | Porsche 911 (930) Turbo 1975 | Lexyc16 | https://sketchfab.com/3d-models/de1ffd344c41481892511f7fd332c136 |
| `cars/r34.glb` and traffic | Nissan Skyline R34 GT-R | Lexyc16 | https://sketchfab.com/3d-models/ff8fb2251dfa4bb9979e7022c5a6666c |
| `cars/nsx.glb` | Honda NSX 1990 | Lexyc16 | https://sketchfab.com/3d-models/1cc15628a00a4739a6b6c01128927c8d |
| `cars/traffic.bin` | [FREE] Ford Crown Victoria 2005 | Velrifea | https://sketchfab.com/3d-models/91b2d4d7fe5b4197928c2f0315e24a67 |
| `cars/traffic.bin` | Low Poly 2013 Toyota HiAce | Alvin.Woodly | https://sketchfab.com/3d-models/f83b4ed4d8534efb81def77b6c1b642d |
| `cars/traffic.bin` | Mazda Miata MX-5 NA | Lexyc16 | https://sketchfab.com/3d-models/d51fcd44b74f4daf8012c41e0400c041 |

**Usage note.** The licence is the one each uploader declared on Sketchfab. The uploaders' own right to publish was not
independently checked. If you find a model that was not the uploader's to license, remove its file and its entry in
`tools/make-vehicles.mjs`.

**Trademarks.** Makes, model names and badges belong to their manufacturers. A model licence does not grant trademark rights.
DriveWorld is not affiliated with or endorsed by any of them.

## Ferrari 458 Spider

`cars/f458.glb`: "Ferrari 458 Italia" by vicent091036, https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6, taken
from the [three.js examples](https://github.com/mrdoob/three.js/tree/dev/examples/models/gltf), which credit the author.
**To confirm:** the Sketchfab licence page could not be opened from the build environment. Check it before commercial use.

## Map data

| Asset | Source | Licence | Attribution and restrictions |
|---|---|---|---|
| `map-source/miami/osm.json` | OpenStreetMap API extract dated 2026-11-20, from [kelloggjoe/miami-3d-district](https://github.com/kelloggjoe/miami-3d-district) | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) | "© OpenStreetMap contributors", shown on the main menu. A changed database that you publish must also be offered under ODbL |
| `map-source/miami/signals.json` | OpenStreetMap via Overpass, 2026-11-26, from [ZoneTwelveWorkspace/slop-miami](https://github.com/ZoneTwelveWorkspace/slop-miami) | ODbL 1.0 | same |
| `public/maps/miami/**` | derived from the two files above by `tools/bake-map.mjs` | ODbL 1.0 | same |

Only the raw OpenStreetMap data was taken from those repositories, none of their code or models.

## Textures, lighting, vegetation

| Asset | Source | Licence | Notes |
|---|---|---|---|
| `textures/asphalt*.{jpg,webp}`, `cracks.webp` | Poly Haven "asphalt_02", copy in [BabylonJS/Assets](https://github.com/BabylonJS/Assets) `meshes/TrafficCone` | CC0 | resynthesised without the cracks, cracks kept as a mask |
| `textures/grass.jpg` | http://opengameart.org/content/dark-grass via three.js examples | CC BY 3.0 | resized, desaturated |
| `textures/sand.jpg`, `env/studio.env` | [BabylonJS/Assets](https://github.com/BabylonJS/Assets) | CC BY 4.0 | sand colour adjusted |
| `textures/water_n.jpg` | [three.js](https://github.com/mrdoob/three.js) examples | MIT | resized |
| `textures/leaf.webp`, `bark.jpg`, `vegetation/trees.json` | [ez-tree](https://github.com/dgreenheck/ez-tree) by Daniel Greenheck | MIT | trees grown with the library, leaf colour adjusted |
| `textures/palm.webp`, `palmbark.jpg`, `noise.png` | drawn by `tools/make-textures.py` | MIT (this project) | |
| Building facades, road paint, sky, clouds, rain | shader code in `src/engine` | MIT (this project) | |

## Sound

Every sound is synthesised in the browser (`src/audio`). There are no recordings.

## Software

Babylon.js (Apache 2.0), earcut (ISC), Draco decoder (Apache 2.0), meshoptimizer decoder (MIT), Archivo typeface (SIL OFL 1.1).
Build tools: Vite (MIT), TypeScript (Apache 2.0), clipper-lib (BSL 1.0), glTF-Transform (MIT).

## Not found or not used

| Needed for the brief | Status |
|---|---|
| BMW, Audi, Lamborghini, McLaren, Bugatti, Rolls-Royce, Bentley, Nissan (modern), Chevrolet, Range Rover, Volkswagen models | Not included. Candidates exist on Sketchfab under CC BY, but many uploads are rips from commercial games or are non-commercial. Each needs its origin checked by a person |
| Detailed interiors for cars other than the 458 | The converted models have none. Needs models with modelled cabins |
| Terrain elevation (USGS 3DEP or Copernicus GLO-30, both free) | Not reachable from the build environment. See `docs/MAP_DATA.md` |
| Satellite imagery | Not used. Free global imagery is too coarse for street level, and commercial tiles forbid redistribution |
| Recorded engine sounds | Not used. Synthesised instead |
