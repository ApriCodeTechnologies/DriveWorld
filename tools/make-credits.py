"""Writes public/data/credits.json and the model table in ASSET_LICENSES.md from one list."""
import json
S='https://sketchfab.com/3d-models/'
M=[('prius','Toyota Prius 2012','Doz3','04eaf6b288cc466785365b7d985e3b29'),('civic','Honda Civic Type R -98 (Free Asset)','tiedtke','b9604dd71c6546ec842702682019492a'),('ae86','Toyota Corolla AE86 Trueno','Lexyc16','fe02fba6302e450ea8424591493341ea'),('camry','Toyota Camry 2020','ItsDiyor','236a5a6e2fa6420fbdf641f4800cd544'),('crv','2025 Honda CR-V 1.5 VTEC Turbo CVT','palma123.jaat','91c6673859444597bf006a0ef8570005'),('rav4','2021 Toyota RAV4 Hybrid','tonielpro520','de74fe4e98004c92b1103947597d1b53'),('f150','Ford F-150','Car2022','c205cde66b1d4f14b1820b89de7b8d23'),('gclass','Mercedes Benz G-class W263','Lexyc16','1a2a52b16cad4e618af347461817895c'),('model3','Tesla M3 model','wintrez','3a602469d7874d1397efa67182198705'),('challenger','( FREE ) Dodge Challenger SRT','Lambo_SC04','38a1fd572beb433fa2d26d8c1070c8fa'),('p930','Porsche 911 (930) Turbo 1975','Lexyc16','de1ffd344c41481892511f7fd332c136'),('r34','Nissan Skyline R34 GT-R','Lexyc16','ff8fb2251dfa4bb9979e7022c5a6666c'),('nsx','Honda NSX 1990','Lexyc16','1cc15628a00a4739a6b6c01128927c8d'),('traffic','[FREE] Ford Crown Victoria 2005','Velrifea','91b2d4d7fe5b4197928c2f0315e24a67'),('traffic','Low Poly 2013 Toyota HiAce','Alvin.Woodly','f83b4ed4d8534efb81def77b6c1b642d'),('traffic','Mazda Miata MX-5 NA','Lexyc16','d51fcd44b74f4daf8012c41e0400c041')]
O=[['Ferrari 458 model','vicent091036, as distributed with three.js','https://sketchfab.com/models/57bf6cc56931426e87494f554df1dab6'],['Map data','OpenStreetMap contributors, ODbL','https://www.openstreetmap.org/copyright'],['Asphalt scan','Poly Haven, CC0','https://polyhaven.com'],['Grass texture','OpenGameArt, CC BY 3.0','http://opengameart.org/content/dark-grass'],['Sand texture and studio lighting','Babylon.js Assets, CC BY 4.0','https://github.com/BabylonJS/Assets'],['Broadleaf trees','grown with ez-tree by Daniel Greenheck, MIT','https://github.com/dgreenheck/ez-tree'],['Typeface','Archivo, SIL OFL 1.1','https://github.com/Omnibus-Type/Archivo']]
json.dump({'models':[[t,a,S+u] for _,t,a,u in M],'other':O},open('public/data/credits.json','w'),indent=1)
rows='\n'.join(f'| {"`cars/"+k+".glb`"+(" and traffic" if k in("prius","crv","gclass","model3","r34") else "") if k!="traffic" else "`cars/traffic.bin`"} | {t} | {a} | {S+u} |' for k,t,a,u in M)
open('ASSET_LICENSES.md','w').write(f'''# Asset licences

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
{rows}

**Usage note.** The licence is the one each uploader declared on Sketchfab. The uploaders\' own right to publish was not
independently checked. If you find a model that was not the uploader\'s to license, remove its file and its entry in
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
| `textures/asphalt*.{{jpg,webp}}`, `cracks.webp` | Poly Haven "asphalt_02", copy in [BabylonJS/Assets](https://github.com/BabylonJS/Assets) `meshes/TrafficCone` | CC0 | resynthesised without the cracks, cracks kept as a mask |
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
''')
