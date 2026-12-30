// Drives every car on a flat, dry test strip and compares it with published figures.  npm run validate
import fs from 'node:fs';
import { Vehicle, FIXED_DT } from '../src/physics/vehicle.ts';
import { Surface, type VehicleSpec, type Ground } from '../src/physics/types.ts';
const flat: Ground = { sample: (_x, _z, _y, o) => { o.h = 0; o.nx = 0; o.ny = 1; o.nz = 0; o.type = Surface.Road; } };
const V: VehicleSpec[] = JSON.parse(fs.readFileSync('public/data/vehicles.json', 'utf8'));
const run = (v: Vehicle, t: number, f: (time: number) => { throttle?: number; brake?: number; steer?: number; handbrake?: number } | null) => { for (let k = 0; k * FIXED_DT < t; k++) { const c = f(k * FIXED_DT); if (!c) return k * FIXED_DT; v.step(FIXED_DT, { throttle: 0, brake: 0, steer: 0, handbrake: 0, ...c }, flat); } return t; };
let bad = 0; const rows: string[] = [];
for (const s of V) {
  s.tc = s.abs = 1; /* the reference tests were driven by professionals: slip is held at the optimum */ const only = process.argv[2]; if (only && only !== s.id) continue;
  const v = new Vehicle(s); v.place(0, 0, 0, 0); run(v, 1, () => ({ brake: 1 }));
  if (s.kind === 'gear') run(v, 0.8, () => ({ brake: 0.4, throttle: v.rpm < Math.min(v.tqPeakRpm * 0.6, 4200) ? 0.7 : 0 })); let t100 = 0, t200 = 0, foot = 1; const kp = 0.085 / s.stiff + 0.03; const launch = () => { if (s.tc) return 1; let k = 0; for (const h of v.wheels) k = Math.max(k, h.kappa); foot = Math.min(1, Math.max(0.15, foot + FIXED_DT * 6 * Math.max(-2, Math.min(1, (kp * 1.2 - k) / kp)))); return foot; }; const x0 = v.pos[0]; run(v, 90, (t) => { if (!t100 && v.kmh >= 100) t100 = t; if (!t200 && v.kmh >= 200) t200 = t; return { throttle: launch() }; }); const vmax = v.kmh, drift = Math.abs(v.pos[0] - x0);
  const brake = (wet: number) => { const b = new Vehicle(s); b.wet = wet; let pedal = 0.4; const kp = 0.085 / s.stiff + 0.03; const press = () => { if (s.abs) return 1; let k = 0; for (const h of b.wheels) k = Math.max(k, -h.kappa); pedal = Math.min(1, Math.max(0.1, pedal + FIXED_DT * 8 * Math.max(-2, Math.min(1, (kp * 0.95 - k) / kp)))); return pedal; }; b.place(0, 0, 0, 0); run(b, 60, () => (b.kmh < 102 ? { throttle: 1 } : null)); run(b, 5, () => (b.kmh > 100 ? {} : null)); const z = b.pos[2]; const t = run(b, 20, () => (b.kmh > 0.5 ? { brake: press() } : null)); return [b.pos[2] - z, t]; };
  const [bd] = brake(0), [bw] = brake(1);
  // steady-state cornering: hold ~60 km/h and wind the lock on slowly, record peak lateral g
  const c = new Vehicle(s); c.aids.esc = false; c.place(0, 0, 0, 0); run(c, 30, () => (c.kmh < 60 ? { throttle: 0.6 } : null)); let g = 0, yaw = 0; run(c, 14, (t) => { const lat = Math.abs(c.accLat); if (t > 2) { g = Math.max(g, Math.min(lat / 9.81, 2)); } yaw = c.w[1]; return { steer: Math.min(0.75, t * 0.045), throttle: Math.max(0, Math.min(1, (60 - c.speed * 3.6) * 0.12)) }; });
  const [r0, rv, rb] = s.ref; const e0 = (t100 - r0) / r0, ev = (vmax - rv) / rv; const ok = Math.abs(e0) < 0.12 && Math.abs(ev) < 0.06 && (!rb || Math.abs(bd - rb) / rb < 0.1) && !isNaN(g); if (!ok) bad++;
  rows.push(`${ok ? 'ok ' : 'OFF'} ${s.id.padEnd(11)} 0-100 ${t100.toFixed(1)}s (ref ${r0})  vmax ${vmax.toFixed(0)} (ref ${rv})  100-0 ${bd.toFixed(1)}m${rb ? ` (ref ${rb.toFixed(1)})` : ''}  wet ${bw.toFixed(1)}m  lateral ${g.toFixed(2)}g  straight-line drift ${drift.toFixed(2)}m`);
}
console.log(rows.join('\n')); console.log(bad ? `${bad} outside tolerance` : 'all within tolerance (0-100 ±12%, vmax ±6%, braking ±10%)'); 
