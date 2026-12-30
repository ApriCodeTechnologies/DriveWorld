// Downloads the OpenStreetMap data a city needs, once, for baking into static files.
//   npm run map:fetch -- <city>      reads map-source/<city>/config.json, writes map-source/<city>/osm.json
// Uses the public Overpass API politely: a handful of requests per city, spaced out, run by a developer. The game itself
// never contacts a map server.
import fs from 'node:fs';
const city = process.argv[2]; if (!city) throw new Error('usage: npm run map:fetch -- <city>');
const cfg = JSON.parse(fs.readFileSync(`map-source/${city}/config.json`, 'utf8')), box = cfg.bbox.join(',');
const URL_ = process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter';
const parts = {
  roads: `way[highway](${box});way[railway](${box});`,
  buildings: `way[building](${box});relation[building](${box});way["building:part"](${box});`,
  ground: `way[natural](${box});relation[natural](${box});way[landuse](${box});way[leisure](${box});relation[leisure](${box});way[waterway](${box});way[amenity=parking](${box});`,
  points: `node[natural=tree](${box});node[highway~"^(traffic_signals|crossing|street_lamp|stop)$"](${box});`,
};
const seen = new Map(); let date = '';
for (const [name, q] of Object.entries(parts)) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(URL_, { method: 'POST', headers: { 'User-Agent': 'DriveWorld-map-bake/0.1 (one-off developer download)', 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(`[out:json][timeout:180];(${q});out body geom;`) });
    if (r.ok) { const j = await r.json(); date = j.osm3s?.timestamp_osm_base || date; for (const e of j.elements) seen.set(e.type + e.id, e); console.log(name, j.elements.length); break; }
    if (attempt === 4) throw new Error(`${name}: HTTP ${r.status}`); console.log(name, 'busy, waiting'); await new Promise((f) => setTimeout(f, 30000 * attempt));
  }
  await new Promise((f) => setTimeout(f, 8000));
}
fs.writeFileSync(`map-source/${city}/osm.json`, JSON.stringify({ osm3s: { timestamp_osm_base: date, copyright: '© OpenStreetMap contributors, ODbL' }, elements: [...seen.values()] })); console.log('wrote', seen.size, 'elements. Now: npm run map:bake --', city);
