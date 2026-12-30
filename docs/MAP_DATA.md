# Map data

## Taken directly from OpenStreetMap

Road centre lines, names, classes, one-way rules, lane counts and speed limits where tagged; 11,581 buildings (10,095 with a
tagged height, 220 with a floor count); coastline, river, parks, beaches, parking lots, pools; 2,275 trees; 461 street lamps;
marked crossings; elevated rail; signalised junctions (216 after grouping).

## Derived, because OpenStreetMap does not record it

| What | Rule |
|---|---|
| Road width | tagged width, else lanes × 3.3 m (3.6 m on freeways) plus shoulders by class |
| Bridge and ramp height | OSM records the order of levels, not metres. One level = 6.2 m, ramps limited to 6.5 to 7.5 % grade |
| Ground height | flat. Real relief here is 1 to 5 m |
| Height of 1,266 buildings | estimated from type and footprint |
| Building appearance | chosen by type, height and size. Shapes are real, facades are representative, not portraits of each building |
| Sidewalks and kerbs | 2.6 m beside streets, 13 cm kerb |
| Extra palms, trees and lamps | placed along streets and in parks to fill in what is not mapped |
| Signal timing | fixed two-phase plan |
| Lane paint | from lane counts, trimmed at junctions |

Left out: the PortMiami tunnel, covered and underground roads.

## Add a city

1. Create `map-source/<city>/config.json` like Miami's: bounding box (south, west, north, east), origin, spawn point, places.
   Keep it near 6 × 6 km for a first try.
2. `npm run map:fetch -- <city>` downloads the data once from the public Overpass API. This script has not been run yet: the
   build environment could not reach that server.
3. `npm run map:bake -- <city>` writes `public/maps/<city>`.
4. In `src/main.ts`, `world.load('miami')` and the city id passed to the odometer are fixed to Miami. Selecting between cities
   in the game still has to be written.

Hilly cities also need elevation. Copernicus GLO-30 (free, worldwide, 30 m) and USGS 3DEP (free, United States, up to 1 m) are
suitable. The ground query in `src/world/world.ts` (`sample`) and the chunk worker are the two places that assume flat ground.
