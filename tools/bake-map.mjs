// Bakes raw OpenStreetMap data into the static, streamable world the game loads.
//   node tools/bake-map.mjs miami
// Input : map-source/<city>/osm.json (OSM/Overpass JSON with `nodes` ids and `geometry`), optional signals.json
// Output: public/maps/<city>/{map.json, chunks/<cx>_<cz>.json, skyline.json}
// Everything geographic (road lines, names, lanes, limits, footprints, heights, coast, trees, crossings) is OSM.
// What is *derived* here because OSM does not hold it is listed in docs/MAP_DATA.md.
import fs from 'node:fs';
import path from 'node:path';
import C from 'clipper-lib';

const city = process.argv[2] || 'miami';
const cfg = JSON.parse(fs.readFileSync(`map-source/${city}/config.json`, 'utf8'));
const raw = JSON.parse(fs.readFileSync(`map-source/${city}/osm.json`, 'utf8'));
const out = `public/maps/${city}`;
const [S, W, N, E] = cfg.bbox;
const lat0 = cfg.origin[0], lon0 = cfg.origin[1];
const KZ = 111132.92 - 559.82 * Math.cos(2 * lat0 * Math.PI / 180);
const KX = 111412.84 * Math.cos(lat0 * Math.PI / 180) - 93.5 * Math.cos(3 * lat0 * Math.PI / 180);
const px = (p) => [(p.lon - lon0) * KX, -(p.lat - lat0) * KZ]; // x east, z south (metres)
const [X0, Z0] = px({ lat: N, lon: W }), [X1, Z1] = px({ lat: S, lon: E });
const CH = 250;                       // chunk size, metres
const CURB = 0.13;
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a);
const r2 = (v) => Math.round(v * 100) / 100, r1 = (v) => Math.round(v * 10) / 10;
const hash = (n) => { let h = Math.imul((n ^ 0x9e3779b9) >>> 0, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const num = (v) => { const m = /-?\d+(\.\d+)?/.exec(v || ''); if (!m) return NaN; let n = +m[0]; if (/ft|'/.test(v)) n *= 0.3048; return n; };

// ---------- clipper helpers (centimetre integers)
const SC = 100;
const toI = (ring) => ring.map(([x, z]) => ({ X: Math.round(x * SC), Y: Math.round(z * SC) }));
const fromI = (ring) => ring.map((p) => [p.X / SC, p.Y / SC]);
const NZ = C.PolyFillType.pftNonZero;
function op(type, subj, clip = [], fill = NZ) {
  const c = new C.Clipper();
  if (subj.length) c.AddPaths(subj, C.PolyType.ptSubject, true);
  if (clip.length) c.AddPaths(clip, C.PolyType.ptClip, true);
  const o = new C.Paths(); c.Execute(type, o, fill, NZ); return o;
}
const union = (a) => op(C.ClipType.ctUnion, a), diff = (a, b) => b.length ? op(C.ClipType.ctDifference, a, b) : a, inter = (a, b) => (a.length && b.length) ? op(C.ClipType.ctIntersection, a, b) : [];
function tree(type, subj, clip) { const c = new C.Clipper(); if (subj.length) c.AddPaths(subj, C.PolyType.ptSubject, true); if (clip.length) c.AddPaths(clip, C.PolyType.ptClip, true); const t = new C.PolyTree(); c.Execute(type, t, NZ, NZ); return C.JS.PolyTreeToExPolygons ? C.JS.PolyTreeToExPolygons(t) : C.Clipper.PolyTreeToExPolygons(t); }
function offset(paths, d, join = C.JoinType.jtRound, end = C.EndType.etClosedPolygon) { const o = new C.ClipperOffset(2, 12); o.AddPaths(paths, join, end); const r = new C.Paths(); o.Execute(r, d * SC); return r; }
const area = (ring) => { let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1]); return a / 2; };
const inside = (x, z, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const a = ring[i], b = ring[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; };
const rectI = (x0, z0, x1, z1) => toI([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
const bounds = (ring) => { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of ring) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); } return [a, b, c, d]; };

const els = raw.elements, ways = els.filter((e) => e.type === 'way' && e.geometry), nodes = els.filter((e) => e.type === 'node'), rels = els.filter((e) => e.type === 'relation' && e.members);
const inBox = ([x, z], m = 0) => x > X0 - m && x < X1 + m && z > Z0 - m && z < Z1 + m;

// ---------- land from OSM coastlines (land lies to the left of the drawing direction)
function buildLand() {
  let segs = ways.filter((w) => w.tags?.natural === 'coastline').map((w) => ({ ids: w.nodes.slice(), pts: w.geometry.map(px) }));
  for (let again = true; again;) { again = false; outer: for (const a of segs) for (const b of segs) if (a !== b && a.ids.at(-1) === b.ids[0]) { a.ids.push(...b.ids.slice(1)); a.pts.push(...b.pts.slice(1)); segs = segs.filter((s) => s !== b); again = true; break outer; } }
  const x0 = X0, x1 = X1, z0 = Z0, z1 = Z1, rings = [], open = [];
  const per = (p) => { const w = x1 - x0, h = z1 - z0; const d = [Math.abs(p[1] - z0), Math.abs(p[0] - x1), Math.abs(p[1] - z1), Math.abs(p[0] - x0)], m = Math.min(...d); return m === d[0] ? p[0] - x0 : m === d[1] ? w + p[1] - z0 : m === d[2] ? w + h + x1 - p[0] : 2 * w + h + z1 - p[1]; };
  const cut = (a, b) => { // parameters where a→b crosses the box
    const ts = []; const dx = b[0] - a[0], dz = b[1] - a[1];
    for (const [v, d, lo, hi, ax] of [[x0, dx, z0, z1, 0], [x1, dx, z0, z1, 0], [z0, dz, x0, x1, 1], [z1, dz, x0, x1, 1]]) { if (!d) continue; const t = (v - a[ax]) / d; if (t <= 0 || t >= 1) continue; const o = ax ? a[0] + dx * t : a[1] + dz * t; if (o >= lo && o <= hi) ts.push(t); }
    return ts.sort((p, q) => p - q).map((t) => [a[0] + dx * t, a[1] + dz * t]);
  };
  for (const s of segs) {
    const closed = s.ids[0] === s.ids.at(-1); const all = s.pts.every((p) => inBox(p));
    if (closed && all) { rings.push(s.pts.slice(0, -1)); continue; }
    let pts = s.pts; if (closed) { const k = pts.findIndex((p) => !inBox(p)); pts = [...pts.slice(k, -1), ...pts.slice(0, k + 1)]; }
    let cur = inBox(pts[0]) ? [pts[0]] : null;
    for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; for (const c of cut(a, b)) { if (cur) { cur.push(c); open.push(cur); cur = null; } else cur = [c]; } if (cur && inBox(b)) cur.push(b); }
    if (cur && cur.length > 1) open.push(cur);
  }
  // z points south, so "left of travel" on the map is right-handed here: walk the box edge the matching way round
  const P = 2 * (x1 - x0 + z1 - z0), corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map((c) => ({ t: per(c), p: c })); corners[0].t = 0;
  const starts = open.map((o, i) => ({ i, t: per(o[0]) })), used = new Set();
  for (let i = 0; i < open.length; i++) {
    if (used.has(i)) continue; const ring = []; let k = i;
    do { used.add(k); ring.push(...open[k]); const t = per(open[k].at(-1)); let best = null, bd = 1e18; // counter-clockwise on the map = decreasing t here
      for (const s of starts) { let d = (t - s.t + P) % P; if (d < bd) { bd = d; best = s; } }
      const cs = corners.map((c) => ({ ...c, d: (t - c.t + P) % P })).filter((c) => c.d < bd).sort((a, b) => a.d - b.d); ring.push(...cs.map((c) => c.p)); k = best.i;
    } while (k !== i && !used.has(k));
    rings.push(ring);
  }
  // land rings run counter-clockwise on the map → negative area in x/z-south; water rings (bays closed by coast) the other way
  const land = rings.filter((r) => area(r) < 0), sea = rings.filter((r) => area(r) >= 0);
  log('coast rings', land.length, 'land,', sea.length, 'water; land km²', (land.reduce((s, r) => s - area(r), 0) / 1e6).toFixed(2));
  return diff(union(land.map((r) => toI([...r].reverse()))), sea.map(toI));
}
let land = buildLand();
function areaRings(match) {
  const o = [];
  for (const w of ways) if (w.tags && match(w.tags) && w.geometry.length > 3 && w.nodes[0] === w.nodes.at(-1)) o.push(toI(w.geometry.slice(0, -1).map(px)));
  const fix = (r) => (area(fromI(r)) < 0 ? r.reverse() : r); let u = o.map(fix);
  for (const r of rels) if (r.tags && match(r.tags)) { const get = (role) => joinRings(r.members.filter((m) => m.type === 'way' && m.role === role && m.geometry).map((m) => m.geometry.map(px))).map(toI).map(fix); u = u.concat(diff(get('outer'), get('inner'))); }
  return u.length ? union(u) : [];
}
function joinRings(parts) { const k = (p) => p[0].toFixed(2) + ',' + p[1].toFixed(2); parts = parts.map((p) => p.slice()); const o = []; while (parts.length) { const a = parts.pop(); for (let g = true; g && k(a[0]) !== k(a.at(-1));) { g = false; for (let i = 0; i < parts.length; i++) { const b = parts[i]; if (k(b[0]) === k(a.at(-1))) a.push(...b.slice(1)); else if (k(b.at(-1)) === k(a.at(-1))) a.push(...b.slice(0, -1).reverse()); else continue; parts.splice(i, 1); g = true; break; } } if (a.length > 3 && k(a[0]) === k(a.at(-1))) o.push(a.slice(0, -1)); } return o; }
const inland = areaRings((t) => (t.natural === 'water' || t.waterway === 'riverbank' || t.waterway === 'dock') && t.tunnel !== 'yes');
land = diff(land, inland);

// ---------- drivable road network
const CLS = { motorway: [0, 3], trunk: [1, 2], primary: [2, 4], secondary: [3, 4], tertiary: [4, 2], unclassified: [5, 2], residential: [6, 2], living_street: [6, 2], motorway_link: [7, 1], trunk_link: [7, 1], primary_link: [7, 1], secondary_link: [7, 1], tertiary_link: [7, 1], service: [8, 1] };
const DEF_KMH = [89, 72, 64, 56, 48, 48, 40, 56, 16];
const mph = (v) => { const n = num(v); return isNaN(n) ? 0 : /mph/.test(v) ? n * 1.609344 : n; };
const nid = new Map(), nx = [], nz = [], R = [];
const node = (id, p) => { let i = nid.get(id); if (i === undefined) { i = nx.length; nid.set(id, i); const q = px(p); nx.push(q[0]); nz.push(q[1]); } return i; };
for (const w of ways) {
  const t = w.tags || {}, c = CLS[t.highway]; if (!c || t.area === 'yes') continue;
  if (t.tunnel === 'yes' || t.tunnel === 'building_passage' && t.highway === 'service' || t.indoor || t.level || (+t.layer || 0) < 0 || t.covered === 'yes') continue;
  if (t.access === 'no' && t.highway === 'service') continue;
  let ids = [], cur = []; // clip to the box, keep node ids
  const runs = []; w.geometry.forEach((p, i) => { if (inBox(px(p))) cur.push(node(w.nodes[i], p)); else { if (cur.length > 1) runs.push(cur); cur = []; } }); if (cur.length > 1) runs.push(cur);
  const oneway = t.oneway === 'yes' || t.oneway === '1' || t.highway === 'motorway' || t.junction === 'roundabout' ? 1 : t.oneway === '-1' ? -1 : 0;
  const cls = c[0]; let lanes = parseInt(t.lanes) || (oneway && cls >= 2 && cls <= 6 ? Math.max(1, c[1] / 2) : c[1]);
  if (cls === 8) lanes = 1;
  let wd = num(t.width); if (!(wd > 2.5 && wd < 40)) wd = cls === 8 ? (t.service === 'driveway' ? 3.6 : t.service === 'parking_aisle' ? 5.6 : 4.8) : lanes * (cls <= 1 ? 3.6 : 3.3) + (cls === 0 ? 3.6 : cls === 7 ? 2.2 : cls >= 5 ? 2.6 : 1.2);
  for (ids of runs) { if (oneway === -1) ids = ids.slice().reverse(); R.push({ id: w.id, ids, cls, lanes, one: oneway ? 1 : 0, w: r1(wd), name: t.name || t.ref || (cls === 7 ? t['destination:ref'] ? 'Ramp to ' + t['destination:ref'].replace(/;/g, ' / ') : '' : ''), kmh: Math.round(mph(t.maxspeed) || DEF_KMH[cls]), br: t.bridge && t.bridge !== 'no' ? 1 : 0, layer: +t.layer || (t.bridge && t.bridge !== 'no' ? 1 : 0), svc: t.service || '', surf: /gravel|unpaved|dirt|ground/.test(t.surface || '') ? 1 : 0 }); }
}
log('road pieces', R.length, 'nodes', nx.length, 'km', (R.reduce((s, r) => { for (let i = 1; i < r.ids.length; i++) s += Math.hypot(nx[r.ids[i]] - nx[r.ids[i - 1]], nz[r.ids[i]] - nz[r.ids[i - 1]]); return s; }, 0) / 1000).toFixed(1));

// ---------- bridge/viaduct height profile. OSM stores the vertical ORDER (layer), not metres: a layer is taken as 6.2 m
// (US highway clearance ~5 m + deck), ramps descend at a bounded grade, streets under and around stay on the ground.
const LAYER = 6.2, G_RAMP = 0.065, G_BR = 0.075;
const adj = Array.from(nx, () => []), use = Array.from(nx, () => ({ br: 0, gr: 0, ramp: 0, lay: 0 }));
R.forEach((r, ri) => r.ids.forEach((n, i) => { if (i) { const m = r.ids[i - 1], L = Math.hypot(nx[n] - nx[m], nz[n] - nz[m]); adj[n].push([m, L, ri]); adj[m].push([n, L, ri]); } const u = use[n]; if (r.br) { u.br++; u.lay = Math.max(u.lay, r.layer); } else if (r.cls === 0 || r.cls === 7 || r.cls === 1) u.ramp++; else u.gr++; }));
class Heap { a = []; push(v) { const a = this.a; a.push(v); let i = a.length - 1; while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } } pop() { const a = this.a, t = a[0], l = a.pop(); if (a.length) { a[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[i][0] <= a[c][0]) break; [a[i], a[c]] = [a[c], a[i]]; i = c; } } return t; } get length() { return this.a.length; } }
const dj = (seed, step, ok) => { const d = new Float64Array(nx.length).fill(1e9), h = new Heap(); for (const [n, v] of seed) if (v < d[n]) { d[n] = v; h.push([v, n]); } while (h.length) { const [v, n] = h.pop(); if (v > d[n]) continue; for (const [m, L, ri] of adj[n]) { if (!ok(n, m, ri)) continue; const q = v + L * step; if (q < d[m]) { d[m] = q; h.push([q, m]); } } } return d; };
const seeds = []; for (let n = 0; n < nx.length; n++) if (use[n].br && !use[n].gr) seeds.push([n, -use[n].lay * LAYER]);
const up = dj(seeds.map(([n, v]) => [n, v + 40]), G_RAMP, (a, b, ri) => R[ri].br || R[ri].cls === 0 || R[ri].cls === 7 || R[ri].cls === 1);
const pin = dj([...nx.keys()].filter((n) => use[n].gr).map((n) => [n, 0]), G_BR, () => true);
let H = Float64Array.from(nx, (_, n) => Math.max(0, Math.min(40 - up[n], pin[n])));
// long single-segment bridges have no interior node: add points so the deck can arch
for (const r of R) { if (!r.br) continue; const o = [r.ids[0]]; for (let i = 1; i < r.ids.length; i++) { const a = r.ids[i - 1], b = r.ids[i], L = Math.hypot(nx[b] - nx[a], nz[b] - nz[a]), k = Math.ceil(L / 12); for (let j = 1; j < k; j++) { const n = nx.length, f = j / k; nx.push(nx[a] + (nx[b] - nx[a]) * f); nz.push(nz[a] + (nz[b] - nz[a]) * f); const cone = Math.min(H[a] + L * f * G_BR, H[b] + L * (1 - f) * G_BR, r.layer * LAYER); H = Float64Array.from([...H, Math.max(cone, 0)]); o.push(n); use.push({ br: 1, gr: 0, ramp: 0, lay: r.layer }); adj.push([]); } o.push(b); } r.ids = o; }
{ // vertical curves instead of kinks: relax along ways, ground nodes stay put
  const nb = Array.from(nx, () => []); for (const r of R) for (let i = 1; i < r.ids.length; i++) { nb[r.ids[i]].push(r.ids[i - 1]); nb[r.ids[i - 1]].push(r.ids[i]); }
  for (let k = 0; k < 14; k++) { const G = H.slice(); for (let n = 0; n < H.length; n++) if (H[n] > 0.02 && !use[n].gr && nb[n].length > 1) { let s = 0, w = 0; for (const m of nb[n]) { const q = 1 / Math.max(3, Math.hypot(nx[m] - nx[n], nz[m] - nz[n])); s += H[m] * q; w += q; } G[n] = H[n] * 0.5 + 0.5 * s / w; } H = G; }
}
for (let n = 0; n < H.length; n++) H[n] = H[n] < 0.04 ? 0 : r2(H[n]);
log('highest deck', Math.max(...H).toFixed(1), 'm; raised nodes', H.filter((h) => h > 0).length);

// ---------- road surface polygons (at grade)
const ribbon = (pts, w) => offset([toI(pts)], w / 2, C.JoinType.jtRound, C.EndType.etOpenRound);
const P = (n) => [nx[n], nz[n]];
const ground = [], street = [], raisedRuns = [];
for (const r of R) { let run = [r.ids[0]], hi = null; const flush = (h) => { if (run.length < 2) return; if (h) raisedRuns.push({ r, ids: run }); else { const rb = ribbon(run.map(P), r.w); ground.push(...rb); if (r.cls >= 2 && r.cls <= 6) street.push(...rb); } }; for (let i = 1; i < r.ids.length; i++) { const a = r.ids[i - 1], b = r.ids[i], h = H[a] > 0 || H[b] > 0; if (hi !== null && h !== hi) { flush(hi); run = [a]; } hi = h; run.push(b); } flush(hi); }
const fillet = (p, r) => offset(offset(p, r), -r);
const world = [rectI(X0, Z0, X1, Z1)];
let roadsP = inter(fillet(union(ground), 1.7), world);
const walk = diff(offset(union(street), 2.6), roadsP);
log('road polygons', roadsP.length);
const parkP = areaRings((t) => /^(park|garden|pitch|playground|golf_course|dog_park|nature_reserve)$/.test(t.leisure || '') || /^(grass|forest|recreation_ground|cemetery|meadow|village_green)$/.test(t.landuse || '') || /^(wood|scrub|grassland)$/.test(t.natural || ''));
const sandP = areaRings((t) => /^(beach|sand)$/.test(t.natural || '')), lotP = areaRings((t) => t.amenity === 'parking' && !t.building && !/underground|multi-storey|rooftop/.test(t.parking || ''));
const poolP = areaRings((t) => t.leisure === 'swimming_pool');

// ---------- buildings
const B = [], names = [];
function addB(rings, t, id) {
  let outer = rings[0]; if (outer.length < 3) return; if (area(outer) < 0) outer = outer.slice().reverse();
  const cl = C.Clipper.CleanPolygon(toI(outer), 12); if (cl.length < 3) return; outer = fromI(cl); if (area(outer) < 0) outer.reverse();
  const A = Math.abs(area(outer)); if (A < 9) return; const b = bounds(outer), cx = (b[0] + b[2]) / 2, cz = (b[1] + b[3]) / 2; if (!inBox([cx, cz])) return;
  const type = t['building:part'] && t['building:part'] !== 'yes' ? t['building:part'] : t.building || 'yes'; let h = num(t.height), src = 1; const lv = num(t['building:levels']);
  if (!(h > 1.5)) { src = lv > 0 ? 2 : 0; h = lv > 0 ? lv * 3.3 + 1 : /house|detached|garage|shed/.test(type) ? 4.6 : /apart|office|hotel|commercial/.test(type) ? (A > 700 ? 16 : 9) : A > 1500 ? 9 : 5; }
  let mh = num(t.min_height); if (isNaN(mh)) mh = num(t['building:min_level']) * 3.3 || 0; if (type === 'roof') mh = Math.max(mh, h - 0.6); if (mh >= h) mh = 0;
  B.push({ id, outer, holes: rings.slice(1).map((r) => (area(r) > 0 ? r.slice().reverse() : r)).filter((r) => r.length > 2 && Math.abs(area(r)) > 6), A, h, mh, type, src, name: t.name, part: !!t['building:part'], parking: type === 'parking' || type === 'garages' || t.parking === 'multi-storey', use: type + ' ' + (t.amenity || '') + ' ' + (t.tourism || '') + ' ' + (t.office ? 'office' : '') + ' ' + (t.shop ? 'retail' : ''), cx, cz, b, col: t['building:colour'] });
}
for (const w of ways) { const t = w.tags || {}; if (!(t.building || t['building:part']) || t.building === 'no' || t['building:part'] === 'no' || t.building === 'construction' || w.nodes[0] !== w.nodes.at(-1) || t.location === 'underground') continue; addB([w.geometry.slice(0, -1).map(px)], t, w.id); }
for (const r of rels) { const t = r.tags || {}; if (!(t.building || t['building:part']) || t.type !== 'multipolygon') continue; const g = (role) => joinRings(r.members.filter((m) => m.type === 'way' && m.role === role && m.geometry).map((m) => m.geometry.map(px))); const os = g('outer'), is = g('inner'); for (const o of os) addB([o, ...is.filter((i) => inside(i[0][0], i[0][1], o))], t, r.id); }
{ // where detailed parts cover an outline, the parts replace it
  const parts = B.filter((b) => b.part), cover = new Map(); for (const p of parts) for (const b of B) if (!b.part && p.cx > b.b[0] && p.cx < b.b[2] && p.cz > b.b[1] && p.cz < b.b[3] && inside(p.cx, p.cz, b.outer)) cover.set(b, (cover.get(b) || 0) + (p.mh < 4 ? p.A : 0));
  for (const [b, a] of cover) if (a > b.A * 0.55) b.drop = 1; }
let Bs = B.filter((b) => !b.drop);
log('buildings', Bs.length, 'surveyed height', Bs.filter((b) => b.src === 1).length, 'from levels', Bs.filter((b) => b.src === 2).length, 'estimated', Bs.filter((b) => b.src === 0).length);
for (const b of Bs) { const s = hash(b.id), A = b.A, h = b.h; // appearance class: 0 house 1 low commercial 2 mid-rise flats 3 condo tower 4 glass tower 5 concrete office 6 garage 7 canopy
  b.st = b.type === 'roof' ? 7 : b.parking ? 6 : h < 11 && A < 420 && !/retail|commercial|industrial|school|church/.test(b.use) ? 0 : h < 15 ? 1 : h < 38 ? (/office|commercial|hospital|university|school|public/.test(b.use) ? 5 : 2) : /office|bank/.test(b.use) ? (s < 0.6 ? 4 : 5) : /hotel/.test(b.use) ? (s < 0.5 ? 4 : 3) : /apartments|residential/.test(b.use) ? 3 : s < 0.5 ? 3 : s < 0.82 ? 4 : 5;
  if (b.name && (h > 70 || /museum|stadium|cathedral|university|attraction/.test(b.use))) names.push([b.name, r1(b.cx), r1(b.cz), Math.round(h)]); }

// ---------- city blocks (land that is not road), classified for ground cover
const cell = 64, bg = new Map(); for (const b of Bs) { const k = Math.floor(b.cx / cell) + ',' + Math.floor(b.cz / cell); (bg.get(k) || bg.set(k, []).get(k)).push(b); }
const blocks = tree(C.ClipType.ctDifference, land, roadsP); const pavedB = [], grassB = [];
for (const ex of blocks) { const o = fromI(ex.outer), A = Math.abs(area(o)), bb = bounds(o); let sum = 0, tall = 0; for (let i = Math.floor(bb[0] / cell); i <= Math.floor(bb[2] / cell); i++) for (let j = Math.floor(bb[1] / cell); j <= Math.floor(bb[3] / cell); j++) for (const b of bg.get(i + ',' + j) || []) if (inside(b.cx, b.cz, o)) { sum += b.A; if (b.h > 14) tall += b.A; }
  const mid = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2], yard = (cfg.pavedAreas || []).some((q) => { const a = px({ lat: q[2], lon: q[1] }), b = px({ lat: q[0], lon: q[3] }); return mid[0] > a[0] && mid[0] < b[0] && mid[1] > a[1] && mid[1] < b[1]; });
  const paved = yard || A < 60000 && (tall > 0.12 * A || sum > 0.42 * A) || tall > 0.14 * A; (paved ? pavedB : grassB).push(ex.outer, ...ex.holes); }
log('blocks', blocks.length);

// ---------- raised structures: decks, retaining walls, parapets, piers
const segGrid = new Map(), SG = 40; const rs = []; // raised samples for parapet tests
const runsOut = [];
function resample(pts, step) { const o = [pts[0]]; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.round(L / step)); for (let j = 1; j <= k; j++) o.push([0, 1, 2].map((q) => a[q] + (b[q] - a[q]) * j / k)); } return o; }
for (const { r, ids } of raisedRuns) { const pts = resample(ids.map((n) => [nx[n], nz[n], H[n]]), 7); runsOut.push({ pts, w: r.w, br: r.br, rail: 0, r }); }
for (const w of ways) { const t = w.tags || {}; if (!/^(light_rail|subway|monorail|rail|tram)$/.test(t.railway || '') || t.tunnel === 'yes' || t.service === 'yard') continue; const h = t.bridge ? Math.max(1, +t.layer || 1) * 6.6 + 1.2 : 0; if (!h) continue; const g = w.geometry.map(px); let cur = []; const fl = () => { if (cur.length > 1) runsOut.push({ pts: resample(cur.map((p) => [...p, h]), 14), w: t.railway === 'subway' ? 4.2 : 3.1, br: 1, rail: 1 }); cur = []; }; for (const p of g) inBox(p) ? cur.push(p) : fl(); fl(); }
runsOut.forEach((u, i) => u.pts.forEach((p) => { const k = Math.floor(p[0] / SG) + ',' + Math.floor(p[1] / SG); (segGrid.get(k) || segGrid.set(k, []).get(k)).push([p[0], p[1], p[2], u.w / 2, i, u.rail]); }));
const near = (x, z, f) => { const cx = Math.floor(x / SG), cz = Math.floor(z / SG); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const s of segGrid.get((cx + i) + ',' + (cz + j)) || []) if (f(s)) return true; return false; };
const roadBoxes = roadsP.map((r) => { const f = fromI(r); return { f, b: bounds(f) }; }); const onRoad = (x, z) => { let c = false; for (const { f, b } of roadBoxes) if (x > b[0] && x < b[2] && z > b[1] && z < b[3] && inside(x, z, f)) c = !c; return c; };
for (const [i, u] of runsOut.entries()) { const n = u.pts.length; u.par = []; u.pier = []; let acc = 14;
  for (let k = 0; k < n; k++) { const a = u.pts[Math.max(0, k - 1)], b = u.pts[Math.min(n - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nxn = -(b[1] - a[1]) / L, nzn = (b[0] - a[0]) / L, p = u.pts[k]; let m = 0;
    if (!u.rail && p[2] > 0.7) for (const s of [-1, 1]) { const ex = p[0] + nxn * s * (u.w / 2 + 0.25), ez = p[1] + nzn * s * (u.w / 2 + 0.25); if (!near(ex, ez, (q) => q[4] !== i && !q[5] && Math.abs(q[2] - p[2]) < 1.6 && Math.hypot(q[0] - ex, q[1] - ez) < q[3] + 0.35)) m |= s < 0 ? 1 : 2; }
    u.par.push(m); if (k) acc += Math.hypot(p[0] - u.pts[k - 1][0], p[1] - u.pts[k - 1][1]);
    if (u.br && p[2] > 3.2 && acc > (u.rail ? 26 : 30) && !onRoad(p[0], p[1]) && !near(p[0], p[1], (q) => q[4] !== i && !q[5] && q[2] < p[2] - 3 && q[2] > 0.3 && Math.hypot(q[0] - p[0], q[1] - p[1]) < q[3] + 1.5)) { acc = 0; u.pier.push(k); } } }

// ---------- lane markings, crosswalks, signals
const deg = new Map(); for (const r of R) if (r.cls !== 8) r.ids.forEach((n, i) => { const e = deg.get(n) || { n: 0, w: 0, rs: new Set() }; e.n += i && i < r.ids.length - 1 ? 2 : 1; e.w = Math.max(e.w, r.w); e.rs.add(r); deg.set(n, e); });
const isJ = (n) => (deg.get(n)?.n || 0) > 2;
const Ml = []; // [style, pts[x,z,h]] styles: 0 white dashed 1 white solid 2 double yellow 3 yellow solid 4 stop bar
const off = (pts, d) => pts.map((p, k) => { const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [p[0] - (b[1] - a[1]) / L * d, p[1] + (b[0] - a[0]) / L * d, p[2]]; });
function trim(pts, a, b) { const cut = (q, d) => { q = q.slice(); while (q.length > 1) { const L = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]); if (L > d) { const f = d / L; q[0] = q[0].map((v, i) => v + (q[1][i] - v) * f); return q; } d -= L; q.shift(); } return []; }; let q = a > 0 ? cut(pts, a) : pts; if (q.length > 1 && b > 0) q = cut(q.reverse(), b).reverse(); return q; }
for (const r of R) { if (r.cls === 8) continue; let piece = [r.ids[0]]; const done = (p) => { if (p.length < 2) return; const cross = (n) => { let w = 0; for (const o of deg.get(n).rs) if (o !== r && o.name !== r.name && o.cls !== 7) w = Math.max(w, o.w); return w; }; const lim = r.cls <= 1 || r.cls === 7; const ta = isJ(p[0]) && !lim ? Math.max(cross(p[0]) / 2, 2) + 4.5 : 0, tb = isJ(p.at(-1)) && !lim ? Math.max(cross(p.at(-1)) / 2, 2) + 4.5 : 0;
    const pts = trim(p.map((n) => [nx[n], nz[n], H[n]]), ta, tb); if (pts.length < 2) return; const lw = r.cls <= 1 ? 3.6 : 3.3, body = r.lanes * lw;
    if (r.one) { for (let i = 1; i < r.lanes; i++) Ml.push([0, off(pts, -body / 2 + i * lw)]); if (lim) { Ml.push([3, off(pts, -body / 2 - 0.05)]); Ml.push([1, off(pts, body / 2 + 0.05)]); } }
    else if (r.cls <= 5) { const L = Math.max(1, Math.floor(r.lanes / 2)), odd = r.lanes % 2 && r.lanes > 1; if (odd) { Ml.push([3, off(pts, -lw / 2)]); Ml.push([3, off(pts, lw / 2)]); } else Ml.push([2, pts]); for (let i = 1; i < L; i++) for (const s of [-1, 1]) Ml.push([0, off(pts, s * (i * lw + (odd ? lw / 2 : 0)))]); }
  }; for (let i = 1; i < r.ids.length; i++) { piece.push(r.ids[i]); if (isJ(r.ids[i]) || i === r.ids.length - 1) { done(piece); piece = [r.ids[i]]; } } }
const cross = []; for (const w of ways) { const t = w.tags || {}; if (t.footway !== 'crossing' && !(t.highway === 'crossing')) continue; if (t['crossing:markings'] === 'no' || t.crossing === 'unmarked') continue; const g = w.geometry.map(px).filter((p) => inBox(p)); if (g.length > 1) cross.push(g); }

const sigN = new Set(); { const extra = fs.existsSync(`map-source/${city}/signals.json`) ? JSON.parse(fs.readFileSync(`map-source/${city}/signals.json`)).elements : [];
  const jn = [...deg.entries()].filter(([, e]) => e.n > 2 && [...e.rs].some((r) => r.cls >= 2 && r.cls <= 6)).map(([n]) => n); const nearJ = (x, z, m) => { let b = -1, bd = m; for (const n of jn) { const d = Math.hypot(nx[n] - x, nz[n] - z); if (d < bd) { bd = d; b = n; } } return b; };
  for (const s of [...extra, ...nodes.filter((n) => n.tags?.crossing === 'traffic_signals' || n.tags?.highway === 'traffic_signals')]) { const [x, z] = px(s); if (!inBox([x, z])) continue; const b = nearJ(x, z, 32); if (b >= 0 && H[b] < 0.3) sigN.add(b); } }
const jl = [...sigN], par = new Map(jl.map((n) => [n, n])), find = (n) => (par.get(n) === n ? n : find(par.get(n))); for (let i = 0; i < jl.length; i++) for (let j = i + 1; j < jl.length; j++) if (Math.hypot(nx[jl[i]] - nx[jl[j]], nz[jl[i]] - nz[jl[j]]) < 34) par.set(find(jl[i]), find(jl[j]));
const clus = new Map(); for (const n of jl) { const k = find(n); (clus.get(k) || clus.set(k, []).get(k)).push(n); }
const signals = []; for (const ns of clus.values()) { const set = new Set(ns), cx = ns.reduce((s, n) => s + nx[n], 0) / ns.length, cz = ns.reduce((s, n) => s + nz[n], 0) / ns.length, ap = [];
  for (const [ri, r] of R.entries()) { if (r.cls === 8 || r.cls === 0) continue; r.ids.forEach((n, i) => { if (!set.has(n)) return; for (const d of r.one ? [1] : [1, -1]) { const p = r.ids[i - d]; if (p === undefined || set.has(p)) continue; const L = Math.hypot(nx[n] - nx[p], nz[n] - nz[p]); let hx = nx[n] - nx[p], hz = nz[n] - nz[p]; let q = p, k = i - d; let far = L; while (far < 14 && r.ids[k - d] !== undefined) { k -= d; q = r.ids[k]; hx = nx[n] - nx[q]; hz = nz[n] - nz[q]; far = Math.hypot(hx, hz); } if (far < 9) continue; hx /= far; hz /= far; let cw = 6; for (const m of ns) for (const o of deg.get(m)?.rs || []) if (o !== r && o.name !== r.name) cw = Math.max(cw, o.w); ap.push({ ri, n, d, hx, hz, w: r.w, one: r.one, stop: Math.min(far * 0.8, cw / 2 + 4.6) }); } }); }
  if (ap.length < 2) continue; const a0 = ap.reduce((m, a) => (R[a.ri].cls < R[m.ri].cls ? a : m)); for (const a of ap) a.g = Math.abs(a.hx * a0.hx + a.hz * a0.hz) > 0.7 ? 0 : 1; if (!ap.some((a) => a.g)) continue;
  for (const a of ap) { const lat = a.one ? 0 : a.w / 4, x = nx[a.n] - a.hx * a.stop, z = nz[a.n] - a.hz * a.stop, hw = a.one ? a.w / 2 - 0.4 : a.w / 4 - 0.3; const c = [x - a.hz * lat, z + a.hx * lat]; Ml.push([4, [[c[0] - a.hz * hw, c[1] + a.hx * hw, 0], [c[0] + a.hz * hw, c[1] - a.hx * hw, 0]]]); }
  signals.push({ x: r1(cx), z: r1(cz), ap: ap.map((a) => [a.ri, a.n, a.d, r2(a.hx), r2(a.hz), a.w, r1(a.stop), a.g, a.one]) }); }
log('signal junctions', signals.length);

// ---------- props
const props = []; // [kind,x,z,rot/scale...] 0 palm 1 broadleaf 2 lamp 3 royal palm
const free = (x, z) => { for (const b of near2(x, z)) if (x > b.b[0] - 1.5 && x < b.b[2] + 1.5 && z > b.b[1] - 1.5 && z < b.b[3] + 1.5 && (inside(x, z, b.outer))) return false; return !onRoad(x, z) && !near(x, z, (q) => Math.hypot(q[0] - x, q[1] - z) < q[3] + 1.5); };
const near2 = (x, z) => { const o = [], a = Math.floor(x / cell), b = Math.floor(z / cell); for (let i = -2; i < 3; i++) for (let j = -2; j < 3; j++) o.push(...(bg.get((a + i) + ',' + (b + j)) || [])); return o; };
const landB = land.map((r) => { const f = fromI(r); return { f, b: bounds(f) }; }), onLand = (x, z) => { let c = false; for (const { f, b } of landB) if (x > b[0] && x < b[2] && z > b[1] && z < b[3] && inside(x, z, f)) c = !c; return c; };
let real = 0; for (const n of nodes) if (n.tags?.natural === 'tree') { const p = px(n); if (!inBox(p) || !free(...p)) continue; const t = n.tags, k = t.leaf_type === 'palm' || /Cocos|Phoenix|Adonidia|palm/i.test((t.species || '') + (t['species:en'] || '')) ? 0 : /Royston/.test(t.species || '') ? 3 : t.leaf_type || t.species ? 1 : hash(n.id) < 0.55 ? 0 : 1; props.push([k, r2(p[0]), r2(p[1]), r2(0.75 + hash(n.id + 7) * 0.5)]); real++; }
let lamps = 0; for (const n of nodes) if (n.tags?.highway === 'street_lamp') { const p = px(n); if (inBox(p)) { let best = [1, 0], bd = 25; for (const [m] of [...deg]) { } props.push([2, r2(p[0]), r2(p[1]), 0]); lamps++; } }
const lampG = new Set(props.filter((p) => p[0] === 2).map((p) => Math.round(p[1] / 24) + ',' + Math.round(p[2] / 24)));
let sd = 1; for (const r of R) { if (r.cls === 8 || r.cls === 0 || r.cls === 7) continue; const pts = r.ids.map((n) => [nx[n], nz[n], H[n]]); let d = 12 + hash(r.id) * 10, dt = 5 + hash(r.id + 1) * 8, side = 1, st = 0; const every = r.cls <= 4 ? 34 : 48, tr = r.cls <= 4 ? 13 : 19; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) continue; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L; if (a[2] > 0 || b[2] > 0) { continue; }
    for (; d < L; d += every) { side = -side; const o = r.w / 2 + 0.75, x = a[0] + ux * d - uz * o * side, z = a[1] + uz * d + ux * o * side, k = Math.round(x / 24) + ',' + Math.round(z / 24); if (lampG.has(k) || onRoad(x, z) || !onLand(x, z)) continue; lampG.add(k); props.push([2, r2(x), r2(z), r2(Math.atan2(uz * side, ux * side))]); } d -= L;
    for (; dt < L; dt += tr * (0.8 + hash(sd++) * 0.5)) { const s = hash(sd++) < 0.5 ? -1 : 1, o = r.w / 2 + 1.7, x = a[0] + ux * dt - uz * o * s, z = a[1] + uz * dt + ux * o * s; if (hash(sd++) < 0.62 && onLand(x, z) && free(x, z)) props.push([r.cls <= 4 ? (hash(r.id + 5) < 0.3 ? 3 : 0) : hash(sd) < 0.4 ? 0 : 1, r2(x), r2(z), r2(0.7 + hash(sd++) * 0.5)]); } dt -= L; } }
const parkI = parkP.map((r) => fromI(r)).filter((r) => area(r) > 60), grassR = blocks.map((e) => e.outer).filter((o) => grassB.includes(o)).map(fromI);
const scatter = (rings, per, pr) => { for (const f of rings) { const A = Math.abs(area(f)), b = bounds(f); let n = Math.min(900, Math.floor(A / per)); for (let i = 0; i < n * 1.6; i++) { const x = b[0] + hash(sd++) * (b[2] - b[0]), z = b[1] + hash(sd++) * (b[3] - b[1]); if (inside(x, z, f) && onLand(x, z) && free(x, z)) props.push([hash(sd++) < pr ? 0 : 1, r2(x), r2(z), r2(0.6 + hash(sd++) * 0.7)]); } } };
scatter(parkI, 260, 0.55); scatter(grassR, 330, 0.35);
log('props', props.length, 'mapped trees', real, 'mapped lamps', lamps);

// ---------- write chunks
fs.mkdirSync(out + '/chunks', { recursive: true });
const chunks = new Map(), key = (x, z) => Math.floor((x - X0) / CH) + '_' + Math.floor((z - Z0) / CH), get = (k) => chunks.get(k) || chunks.set(k, { b: [], p: [], m: [], u: [], x: [] }).get(k);
const flat = (ring) => { const o = []; let lx = 0, lz = 0; for (const p of ring) { const x = p.X, z = p.Y; o.push(x - lx, z - lz); lx = x; lz = z; } return o; }; // cm, delta coded
const flatF = (ring) => flat(toI(ring));
for (const b of Bs) get(key(b.cx, b.cz)).b.push([b.st, r1(b.h), r1(b.mh), Math.floor(hash(b.id) * 1000), [flatF(b.outer), ...b.holes.map(flatF)]]);
for (const p of props) get(key(p[1], p[2])).p.push(p);
for (const [s, pts] of Ml) { let i = 0; while (i < pts.length - 1) { const k = key((pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2); let j = i + 1; while (j < pts.length - 1 && key((pts[j][0] + pts[j + 1][0]) / 2, (pts[j][1] + pts[j + 1][1]) / 2) === k) j++; get(k).m.push([s, pts.slice(i, j + 1).flatMap((p) => [r2(p[0]), r2(p[1]), r2(p[2])])]); i = j; } }
for (const g of cross) { const m = g[Math.floor(g.length / 2)]; get(key(m[0], m[1])).x.push(g.flatMap((p) => [r2(p[0]), r2(p[1])])); }
for (const u of runsOut) { const n = u.pts.length; let i = 0; while (i < n - 1) { const mid = (q) => key((u.pts[q][0] + u.pts[q + 1][0]) / 2, (u.pts[q][1] + u.pts[q + 1][1]) / 2), k = mid(i); let j = i + 1; while (j < n - 1 && mid(j) === k) j++; const nr = (q) => { const a = u.pts[Math.max(0, q - 1)], b = u.pts[Math.min(n - 1, q + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [r2(-(b[1] - a[1]) / L), r2((b[0] - a[0]) / L)]; }; const seg = []; for (let q = i; q <= j; q++) seg.push(r2(u.pts[q][0]), r2(u.pts[q][1]), r2(u.pts[q][2]), ...nr(q), u.par[q]); get(k).u.push([u.rail, u.br, u.w, seg, u.pier.filter((q) => q >= i && q < j).map((q) => q - i)]); i = j; } }
const NXc = Math.ceil((X1 - X0) / CH), NZc = Math.ceil((Z1 - Z0) / CH); let bytes = 0, count = 0; const list = [];
const clipBox = (paths, r) => { const o = []; const [x0, z0, x1, z1] = r; for (const p of paths) { let a = 1e12, b = 1e12, c = -1e12, d = -1e12; for (const q of p) { if (q.X < a) a = q.X; if (q.X > c) c = q.X; if (q.Y < b) b = q.Y; if (q.Y > d) d = q.Y; } if (c >= x0 * SC && a <= x1 * SC && d >= z0 * SC && b <= z1 * SC) o.push(p); } return o; };
const exOut = (s, c, type = C.ClipType.ctDifference) => tree(type, s, c).map((e) => [e.outer, ...e.holes]).filter((e) => e[0].length > 2 && Math.abs(area(fromI(e[0]))) > 0.05).map((e) => e.map((r) => C.Clipper.CleanPolygon(r, 2)).filter((r) => r.length > 2).map(flat));
for (let i = 0; i < NXc; i++) for (let j = 0; j < NZc; j++) { const k = i + '_' + j, x0 = X0 + i * CH, z0 = Z0 + j * CH, box = [x0, z0, x0 + CH, z0 + CH], rc = [rectI(...box)], L = inter(clipBox(land, box), rc), c = chunks.get(k); if (!L.length && !c) continue;
  const cb = (p) => inter(clipBox(p, box), rc); const road = cb(roadsP), base = diff(L, road), wk = inter(cb(walk), base); let rest = diff(base, wk); const pool = inter(cb(poolP), rest); rest = diff(rest, pool); const lot = inter(cb(lotP), rest); rest = diff(rest, lot); const sand = inter(cb(sandP), rest); rest = diff(rest, sand); const park = inter(cb(parkP), rest); rest = diff(rest, park); const pav = inter(cb(pavedB), rest); const gr = union([...diff(rest, pav), ...park]);
  const g = [exOut(road, []), exOut(wk, []), exOut(pav, []), exOut(lot, []), exOut(gr, []), exOut(sand, []), exOut(pool, [])];
  const edge = (p) => p[0].X, shore = L.map(flat);
  const o = { x: r2(x0), z: r2(z0), g, shore, b: c?.b || [], p: c?.p || [], m: c?.m || [], u: c?.u || [], c: c?.x || [] }; const s = JSON.stringify(o); bytes += s.length; count++; list.push(k); fs.writeFileSync(`${out}/chunks/${k}.json`, s); }
log('chunks', count, (bytes / 1e6).toFixed(1), 'MB');

// skyline: tall footprints for the far view, plus coarse land
const sky = Bs.filter((b) => b.h > 24).map((b) => [key(b.cx, b.cz), b.st, r1(b.h), r1(b.mh), Math.floor(hash(b.id) * 1000), flatF(fromI(C.Clipper.CleanPolygon(toI(b.outer), 60)).length > 2 ? fromI(C.Clipper.CleanPolygon(toI(b.outer), 60)) : b.outer)]);
const coarse = tree(C.ClipType.ctUnion, C.Clipper.CleanPolygons(land, 80), []).map((e) => [e.outer, ...e.holes].map((r) => flat(C.Clipper.CleanPolygon(r, 60))));
const parksMap = parkP.filter((r) => Math.abs(area(fromI(r))) > 1500).map((r) => flat(C.Clipper.CleanPolygon(r, 200))).filter((r) => r.length > 5);
fs.writeFileSync(out + '/skyline.json', JSON.stringify({ sky, land: coarse, parks: parksMap }));
const nm = [''], ni = new Map([['', 0]]), nameI = (s) => { if (!ni.has(s)) { ni.set(s, nm.length); nm.push(s); } return ni.get(s); };
fs.writeFileSync(out + '/map.json', JSON.stringify({ city, title: cfg.title, date: raw._fetched?.date || raw.osm3s?.timestamp_osm_base || '', bbox: cfg.bbox, origin: cfg.origin, ch: CH, x0: r2(X0), z0: r2(Z0), x1: r2(X1), z1: r2(Z1), chunks: list, spawn: cfg.spawn, places: cfg.places, names: nm, nodes: nx.flatMap((x, i) => [r2(x), r2(nz[i]), H[i]]), roads: R.map((r) => [nameI(r.name), r.cls, r.lanes, r.one, r.kmh, r.w, r.br, r.ids]), names2: 0, signals, labels: names }).replace('"names":[""]', '"names":' + JSON.stringify(nm)));
log('map.json', (fs.statSync(out + '/map.json').size / 1e6).toFixed(2), 'skyline', (fs.statSync(out + '/skyline.json').size / 1e6).toFixed(2));
