// Vehicle dynamics: a 6-DOF rigid body on four independent suspension corners with combined-slip tyres,
// a torque-curve engine, slipping clutch, gearbox, limited-slip differentials and ABS / TC / ESC.
// Fixed step (FIXED_DT). Axes: x = left/right of the model, y up, +z forward. SI units throughout.
import { Controls, Ground, GroundHit, Surface, Upgrades, VehicleSpec, NO_UPGRADES } from './types';

export const FIXED_DT = 1 / 300;
const G = 9.81, RHO = 1.2;
type V3 = [number, number, number];
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const SURF: Record<number, { mu: number; roll: number; wet: number }> = {
  [Surface.None]: { mu: 1, roll: 0.012, wet: 0.74 }, [Surface.Road]: { mu: 1, roll: 0.012, wet: 0.74 }, [Surface.Deck]: { mu: 0.98, roll: 0.012, wet: 0.72 },
  [Surface.Walk]: { mu: 0.94, roll: 0.014, wet: 0.7 }, [Surface.Lot]: { mu: 0.97, roll: 0.013, wet: 0.72 },
  [Surface.Grass]: { mu: 0.52, roll: 0.075, wet: 0.66 }, [Surface.Sand]: { mu: 0.48, roll: 0.16, wet: 0.95 }, [Surface.Water]: { mu: 0.3, roll: 0.4, wet: 1 },
};
// Magic-Formula shape for normalised slip, peak value 1 at rho = 1, ~0.8 fully sliding.
const MF_C = 1.42, MF_E = -0.35;
const MF_B = (() => { let lo = 0.5, hi = 4; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; const x = m - MF_E * (m - Math.atan(m)); if (x < Math.tan(Math.PI / (2 * MF_C))) lo = m; else hi = m; } return lo; })();
const MU_X = 1.1; // tyres grip a little harder along than across
const mf = (r: number) => { const b = MF_B * r; return Math.sin(MF_C * Math.atan(b - MF_E * (b - Math.atan(b)))); };

export interface Wheel {
  x: number; z: number; r: number; front: boolean; left: boolean; steer: number; omega: number; spin: number;
  comp: number; lastComp: number; load: number; kappa: number; tanA: number; slip: number; fx: number; fy: number; surf: Surface; contact: boolean; gy: number; temp: number; abs: number; grip: number; kd: number; cx: number; cz: number;
}

export class Vehicle {
  pos: V3 = [0, 1, 0]; q: [number, number, number, number] = [0, 0, 0, 1]; vel: V3 = [0, 0, 0]; w: V3 = [0, 0, 0];
  wheels: Wheel[] = []; mass: number; inertia: V3; radius: number;
  rpm = 0; gear = 1; shiftT = 0; clutch = 0; boost = 0; throttleOut = 0; brakeOut = 0; engineOn = true; auto = true;
  steerAngle = 0; fuel: number; damage = 0; // 0..1
  absActive = false; tcActive = false; escActive = false; wet = 0; aids = { abs: true, tc: true, esc: true };
  accLong = 0; accLat = 0; speed = 0; vLong = 0; vLat = 0; cvtRatio: number; impact = 0; airborne = false; distance = 0; limiter = false; frozen = false;
  /** body half extents, metres */ half: V3 = [0.9, 0.65, 2.25];
  private hit: GroundHit = { h: 0, nx: 0, ny: 1, nz: 0, type: Surface.Road };
  private k: number[] = []; private cB: number[] = []; private cR: number[] = []; private arb: number[]; private rest: number[] = [];
  private maxBrake: number; private engineI: number; private power: number; private muBase: number; private stiff: number; private tcCut = 1; private kpHold = 0; private lastV: V3 = [0, 0, 0];
  readonly tqPeakRpm: number; private bias: number; private cgH: number; private revHold = 0; private locked = false;

  constructor(public spec: VehicleSpec, public up: Upgrades = NO_UPGRADES) {
    const s = spec; this.mass = s.kg + 80; // driver
    const m = this.mass, L = s.wb, W = (s.tf + s.tr) / 2; this.radius = s.tyre[1];
    this.cgH = s.cg - 0.015 * up.suspension;
    this.inertia = [m * (0.19 * L * L + 0.12), m * (0.19 * L * L + 0.13 * W * W), m * (0.2 * W * W + 0.05)];
    if (s.fd < 0.45) this.inertia[1] *= 0.92;
    const zf = L * (1 - s.fd), zr = -L * s.fd;
    for (const [front, left] of [[true, true], [true, false], [false, true], [false, false]] as [boolean, boolean][]) {
      this.wheels.push({ x: (left ? 1 : -1) * (front ? s.tf : s.tr) / 2, z: front ? zf : zr, r: this.radius, front, left, steer: 0, omega: 0, spin: 0, comp: 0, lastComp: 0, load: 0, kappa: 0, tanA: 0, slip: 0, fx: 0, fy: 0, surf: Surface.Road, contact: false, gy: 0, temp: 0, abs: 1, grip: 0, kd: 0, cx: 0, cz: 0 });
    }
    const mf_ = m * s.fd / 2, mr_ = m * (1 - s.fd) / 2, sf = 1 + 0.16 * up.suspension;
    [mf_, mf_, mr_, mr_].forEach((mc, i) => { const f = s.spring[i < 2 ? 0 : 1] * Math.sqrt(sf), k = mc * (2 * Math.PI * f) ** 2, c = 2 * Math.sqrt(k * mc); this.k.push(k); this.cB.push(c * 0.28); this.cR.push(c * (0.52 + 0.06 * up.suspension)); this.rest.push(mc * G / k); });
    // roll bars: front-biased for stability, less so on front-drive and rear-engined cars
    const roll = (this.k[0] + this.k[2]) * 0.55 * (1 + 0.2 * up.suspension); this.arb = s.drive === 'FWD' ? [roll * 0.85, roll * 1.15] : s.fd < 0.45 ? [roll * 1.35, roll * 0.65] : [roll * 1.15, roll * 0.85];
    this.muBase = s.mu * (1 + 0.045 * up.tyres); this.stiff = s.stiff * (1 + 0.06 * up.tyres);
    this.maxBrake = m * G * (1.42 + 0.12 * up.brakes) * this.radius * s.brake; this.bias = clamp(s.fd + 0.62 * this.cgH / L, 0.5, 0.8);
    this.engineI = s.kind === 'ev' ? 0.05 : s.cyl >= 8 ? 0.14 : s.cyl >= 6 ? 0.085 : 0.06; this.power = 1 + 0.07 * up.engine;
    this.fuel = s.fuel; this.cvtRatio = s.ratios[0]; this.rpm = s.idle; this.gear = 1;
    this.tqPeakRpm = s.tq ? s.tq.reduce((a, b) => (b[0] * b[1] > a[0] * a[1] ? b : a))[0] : 8000;
  }

  get totalRatio(): number { const s = this.spec; if (this.gear === 0) return 0; if (s.kind === 'cvt') return this.gear < 0 ? -s.ratios[0] * 0.8 : this.cvtRatio; const r = this.gear < 0 ? -Math.max(s.ratios[0] * 0.95, 0.1) : s.ratios[this.gear - 1]; return r * s.final; }
  get kmh(): number { return Math.abs(this.vLong) * 3.6; }

  torque(rpm: number): number {
    const s = this.spec, dmg = 1 - 0.35 * this.damage;
    if (s.kind === 'ev') { const w = Math.max(rpm * Math.PI / 30, 1), wheelT = s.nm; const p = s.kw! * 1000 * this.power * clamp(1.12 - rpm / (s.red * 2.1), 0.6, 1); return Math.min(wheelT * this.power, p / w) * dmg; }
    const t = s.tq!; if (rpm <= t[0][0]) return t[0][1] * clamp(rpm / t[0][0], 0.35, 1) * this.power * dmg;
    for (let i = 1; i < t.length; i++) if (rpm <= t[i][0]) { const f = (rpm - t[i - 1][0]) / (t[i][0] - t[i - 1][0]); return (t[i - 1][1] + f * (t[i][1] - t[i - 1][1])) * this.power * dmg; }
    return Math.max(0, t[t.length - 1][1] * (1 - (rpm - t[t.length - 1][0]) / 300)) * dmg;
  }

  place(x: number, y: number, z: number, heading: number): void {
    this.pos = [x, y + this.cgH, z]; this.q = [0, Math.sin(heading / 2), 0, Math.cos(heading / 2)]; this.vel = [0, 0, 0]; this.w = [0, 0, 0]; this.lastV = [0, 0, 0];
    this.wheels.forEach((h, i) => { h.omega = 0; h.kappa = 0; h.tanA = 0; h.comp = h.lastComp = this.rest[i]; h.steer = 0; }); this.gear = 1; this.steerAngle = 0; this.rpm = this.spec.idle; this.shiftT = 0; this.impact = 0; this.cvtRatio = this.spec.ratios[0];
  }
  /** world direction of a body vector */
  dir(x: number, y: number, z: number): V3 { const [a, b, c, d] = this.q; const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); return [x + d * tx + b * tz - c * ty, y + d * ty + c * tx - a * tz, z + d * tz + a * ty - b * tx]; }
  toBody(v: V3): V3 { const [a, b, c, d] = [-this.q[0], -this.q[1], -this.q[2], this.q[3]]; const [x, y, z] = v; const tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); return [x + d * tx + b * tz - c * ty, y + d * ty + c * tx - a * tz, z + d * tz + a * ty - b * tx]; }
  restComp(i: number): number { return this.rest[i]; }
  get heading(): number { const f = this.dir(0, 0, 1); return Math.atan2(f[0], f[2]); }
  get rideOffset(): number { return this.cgH; }

  /** apply an impulse (N·s) at a world point */
  impulse(p: V3, px: number, py: number, pz: number): void {
    const im = 1 / this.mass; this.vel[0] += px * im; this.vel[1] += py * im; this.vel[2] += pz * im;
    const r: V3 = [p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]]; const t = this.toBody([r[1] * pz - r[2] * py, r[2] * px - r[0] * pz, r[0] * py - r[1] * px]);
    const d = this.dir(t[0] / this.inertia[0], t[1] / this.inertia[1], t[2] / this.inertia[2]); this.w[0] += d[0]; this.w[1] += d[1]; this.w[2] += d[2];
  }
  pointVel(p: V3): V3 { const r = [p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]]; const w = this.w; return [this.vel[0] + w[1] * r[2] - w[2] * r[1], this.vel[1] + w[2] * r[0] - w[0] * r[2], this.vel[2] + w[0] * r[1] - w[1] * r[0]]; }
  /** effective inverse mass at point p along direction n */
  invMassAt(p: V3, n: V3): number { const r = [p[0] - this.pos[0], p[1] - this.pos[1], p[2] - this.pos[2]]; const c = this.toBody([r[1] * n[2] - r[2] * n[1], r[2] * n[0] - r[0] * n[2], r[0] * n[1] - r[1] * n[0]]); return 1 / this.mass + c[0] * c[0] / this.inertia[0] + c[1] * c[1] / this.inertia[1] + c[2] * c[2] / this.inertia[2]; }

  step(dt: number, c: Controls, ground: Ground): void {
    this.peak *= 1 - dt * 1.2; const s = this.spec, up = this.dir(0, 1, 0), fwd = this.dir(0, 0, 1), side = this.dir(1, 0, 0);
    const vb = this.toBody(this.vel), wb = this.toBody(this.w); this.vLong = vb[2]; this.vLat = vb[0]; this.speed = Math.hypot(this.vel[0], this.vel[1], this.vel[2]);
    const F: V3 = [0, -this.mass * G, 0], T: V3 = [0, 0, 0]; // T in world
    // ---- steering (Ackermann). Positive steer = left = +x
    const damageSteer = this.damage > 0.45 ? (this.damage - 0.45) * 0.05 : 0;
    this.steerAngle = c.steer * s.lock * Math.PI / 180 + damageSteer; const ta = Math.tan(this.steerAngle);
    // ---- suspension + contact
    let contacts = 0;
    for (let i = 0; i < 4; i++) {
      const h = this.wheels[i]; h.steer = h.front ? Math.atan(s.wb * ta / (s.wb - ta * h.x)) : 0;
      const top = this.rest[i] + 0.0; // body point whose height above ground is (cgH) at rest
      const a = this.dir(h.x, -this.cgH, h.z); const px = this.pos[0] + a[0], py = this.pos[1] + a[1], pz = this.pos[2] + a[2];
      ground.sample(px, pz, py + 0.45, this.hit); const g = this.hit; h.gy = g.h; h.surf = g.type; h.cx = px; h.cz = pz;
      const comp = clamp(top + (g.h - py) / Math.max(up[1], 0.35), -0.12, 0.42); let v = (comp - h.lastComp) / dt; v = clamp(v, -4, 4); h.lastComp = comp; h.comp = comp; h.contact = comp > 0 && up[1] > 0.2;
      if (!h.contact) { h.load = 0; h.fx = h.fy = 0; continue; }
      let f = this.k[i] * comp + v * (v > 0 ? this.cB[i] : this.cR[i]); const bump = this.rest[i] + 0.085; if (comp > bump) f += (comp - bump) * this.k[i] * 7 + Math.max(0, v) * this.cB[i] * 1.5; h.load = f; contacts++;
    }
    for (const ax of [0, 2]) { const L = this.wheels[ax], R = this.wheels[ax + 1]; const t = this.arb[ax ? 1 : 0] * (L.comp - R.comp); if (L.contact) L.load += t; if (R.contact) R.load -= t; }
    this.airborne = contacts === 0;
    // ---- driver aids: yaw reference and slip targets
    const v = Math.max(Math.abs(this.vLong), 0.1); let escBrake = [0, 0, 0, 0], escCut = 1; this.escActive = false;
    if (s.esc && this.aids.esc && this.vLong > 8 && contacts > 2) {
      const K = 0.0022, mu = this.muBase * (1 - 0.27 * this.wet); let ref = this.vLong * ta / (s.wb * (1 + K * v * v)); const lim = 0.95 * mu * G / v; ref = clamp(ref, -lim, lim);
      const e = wb[1] - ref, beta = Math.atan2(this.vLat, v), th = 0.09 + 1.2 / v * 0.25; if (Math.abs(e) > th || Math.abs(beta) > 0.13) { this.escActive = true; const m = clamp((Math.abs(e) - th) * 3 + Math.max(0, Math.abs(beta) - 0.13) * 5, 0, 1); const over = Math.abs(wb[1]) > Math.abs(ref) || wb[1] * ref < 0; const s2 = Math.sign(e || beta); // e>0: rotating left too fast → brake the outside (right) front
        if (over) escBrake[s2 > 0 ? 1 : 0] = m * 0.55; else escBrake[s2 > 0 ? 3 : 2] = m * 0.35; escCut = 1 - 0.75 * m; } }
    const kPeak = 0.085 / this.stiff + 0.03; // longitudinal slip at the friction peak
    // ---- powertrain
    const drv = s.drive === 'FWD' ? [0, 1] : s.drive === 'RWD' ? [2, 3] : [0, 1, 2, 3];
    let slipMax = 0; for (const i of drv) slipMax = Math.max(slipMax, (this.wheels[i].kappa + 0.03 * this.wheels[i].kd) * Math.sign(this.totalRatio || 1)); this.tcActive = false; let gripT = 1e9;
    if (s.tc && this.aids.tc && c.throttle > 0.02 && this.gear !== 0) {
      const e = (kPeak - slipMax) / kPeak; let grip = 1e9; const n = drv.length; for (const i of drv) { const share = s.drive === 'AWD' ? (i < 2 ? 1 - (s.split ?? 0.5) : (s.split ?? 0.5)) / 2 : 1 / n; grip = Math.min(grip, this.wheels[i].grip / Math.max(share, 0.05)); }
      gripT = grip * this.radius * clamp(1.03 + 1.5 * e, 0.03, 3); const avail = Math.max(this.torque(this.rpm) * Math.abs(this.totalRatio) * 0.94, 1); const want = this.locked || s.kind === 'ev' ? Math.min(1, gripT / avail / Math.max(c.throttle, 0.05)) : 1; this.tcCut += (want - this.tcCut) * Math.min(1, dt * 40); this.tcActive = (this.tcCut < 0.93 || !this.locked && gripT < avail) && e < 0.35;
    } else this.tcCut = Math.min(1, this.tcCut + dt * 3.2);
    const thrIn = this.fuel > 0 && this.engineOn ? c.throttle * (this.damage > 0.95 ? 0.4 : 1) : 0; /* a wrecked car still limps to safety */ let thr = Math.min(thrIn, escCut) * this.tcCut;
    const wAvg = (() => { if (s.drive === 'AWD') { const sp = s.split ?? 0.5; return (this.wheels[0].omega + this.wheels[1].omega) / 2 * (1 - sp) + (this.wheels[2].omega + this.wheels[3].omega) / 2 * sp; } return (this.wheels[drv[0]].omega + this.wheels[drv[1]].omega) / 2; })();
    this.gearbox(dt, thrIn, c.brake, wAvg); const ratio = this.totalRatio, wIn = wAvg * ratio, we = this.rpm * Math.PI / 30; let axleT = 0, addI = 0;
    if (this.shiftT > 0) thr *= s.shift < 0.12 ? 0.6 : 0.05; this.throttleOut = thr;
    if (s.kind === 'ev') {
      const rpm = Math.abs(wIn) * 30 / Math.PI; this.rpm = rpm; let t = thr * this.torque(rpm) * s.nm ** 0; if (s.vmax && this.kmh > s.vmax) t = 0; axleT = t * ratio * 0.97; if (thrIn < 0.04 && this.kmh > 6) axleT -= Math.sign(wAvg) * this.mass * 1.0 * this.radius; // one-pedal regeneration
    } else {
      this.boost += (thr * clamp((this.rpm - 1800) / 1800, 0, 1) - this.boost) * dt / (s.turbo ?? 0.05); let lag = 1; if (s.turbo) lag = 1 - 0.35 * clamp(thr - this.boost, 0, 1) * clamp((this.rpm - 1500) / 2500, 0, 1);
      const red = s.red; this.limiter = this.rpm > red; const over = this.limiter || (s.vmax && this.kmh > s.vmax && this.gear > 0); let te = over ? 0 : thr ** 0.8 * this.torque(this.rpm) * lag;
      const idle = clamp((s.idle * 1.04 - this.rpm) / 160, 0, 1) * 0.35 * s.nm * 0.5 * (this.engineOn && this.fuel > 0 ? 1 : 0); te += idle; const fr = (0.045 * s.nm + 0.055 * s.nm * (this.rpm / red)) * (1 - 0.75 * thr) + (this.rpm > red + 250 ? 60 : 0);
      const launch = s.kind === 'cvt' ? s.idle * 1.5 : s.idle + (Math.min(this.tqPeakRpm * 0.52, s.kind === 'gear' && s.trans.includes('automatic') ? 2400 : 4600) - s.idle) * clamp(thrIn * 1.15, 0.12, 1);
      const wg = Math.abs(wIn) * 30 / Math.PI; const bite = s.kind === 'cvt' ? s.idle * 0.92 : s.idle * 0.92 + 0.6 * clamp(thrIn * 1.3 - 0.3, 0, 1) * (launch - s.idle); let eng = this.shiftT > 0 || this.gear === 0 ? 0 : wg > s.idle * 1.25 || (this.locked && wg > s.idle * 0.98 && c.brake < 0.05) ? 1 : clamp((this.rpm - bite) / Math.max(launch - bite, 120), 0, 1); if (c.brake > 0.05 && wg < s.idle * 1.15) eng *= 0.12; if (wg < s.idle * 0.7 && thrIn < 0.02) eng = this.gear !== 0 && this.shiftT <= 0 && !s.trans.includes('manual') ? Math.min(eng, 0.1) : 0;
      this.clutch += (eng - this.clutch) * Math.min(1, dt * 22); if (this.shiftT > 0) { this.clutch = 0; this.locked = false; } else if (wg > s.idle * 1.25 && Math.abs(this.rpm - wg) < 250) this.clutch = 1;
      const cap = Math.min(this.clutch * s.nm * this.power * 1.75, gripT / Math.max(Math.abs(ratio), 0.1));
      // The clutch either slips (transmits its capacity) or is locked (engine and wheels turn as one, engine inertia rides on the wheels).
      const net = te - fr, wr = wIn * Math.sign(ratio || 1), dw = we - wr; if (this.locked && (Math.abs(net) > this.clutch * s.nm * this.power * 1.75 * 1.05 || ratio === 0 || cap < 1 || wg < s.idle * 0.94)) this.locked = false;
      if (this.locked) { this.rpm = Math.max(wr, 0) * 30 / Math.PI; axleT = net * ratio * (net > 0 ? 0.95 : 1); addI = this.engineI * ratio * ratio / drv.length; if (Math.abs(dw) > 25 && s.kind === 'gear') this.locked = false; }
      else { const wMin = s.idle * 0.96 * Math.PI / 30, tc = Math.min(cap * clamp(dw / 4, -1, 1), Math.max(0, net + (we - wMin) * this.engineI / 0.04)); // never drags the engine below idle
        let wn = we + (net - tc) / this.engineI * dt; if ((wn - wr) * dw <= 0 && Math.abs(net) < cap && ratio !== 0 && wg > s.idle * 0.96) { this.locked = true; wn = Math.max(wr, 0); } if (this.engineOn && wn < s.idle * 0.5 * Math.PI / 30) wn = s.idle * 0.5 * Math.PI / 30; wn = Math.max(0, wn); if (this.locked === false && Math.abs(dw) < 4 && Math.abs(net) < cap && cap > 5 && wg > s.idle * 0.96) this.locked = true; this.rpm = wn * 30 / Math.PI; axleT = tc * ratio * 0.95; if (this.shiftT > 0 && ratio !== 0 && wg > s.idle) this.rpm += (Math.min(wg, s.red) - this.rpm) * Math.min(1, dt * 4 / Math.max(this.shiftT, dt * 4)); } // rev-matched shifts
    }
    this.burn(dt, thr);
    // split the axle torque; limited-slip differentials resist speed difference
    const dT = [0, 0, 0, 0]; const diff = (a: number, b: number, t: number, lk: number) => { const d = this.wheels[a].omega - this.wheels[b].omega; const l = clamp(d * 90 * lk, -Math.abs(t) * 0.5 * lk - 60 * lk, Math.abs(t) * 0.5 * lk + 60 * lk); dT[a] += t / 2 - l; dT[b] += t / 2 + l; }; const lk = s.lsd ?? 0.06;
    if (s.drive === 'FWD') diff(0, 1, axleT, lk); else if (s.drive === 'RWD') diff(2, 3, axleT, lk); else { const sp = s.split ?? 0.5; const df = (this.wheels[2].omega + this.wheels[3].omega - this.wheels[0].omega - this.wheels[1].omega) / 2; const mv = clamp(df * 120, -Math.abs(axleT) * 0.5, Math.abs(axleT) * 0.5) * (s.kind === 'ev' ? 0.4 : 1); diff(0, 1, axleT * (1 - sp) + mv, lk); diff(2, 3, axleT * sp - mv, lk); }
    // ---- brakes
    const fade = 1 - 0.3 * this.damage; const bt = c.brake * this.maxBrake * fade; this.brakeOut = c.brake; this.absActive = false;
    // ---- tyres and wheels
    let fLong = 0, fLat = 0;
    for (let i = 0; i < 4; i++) {
      const h = this.wheels[i]; let tb = (h.front ? this.bias : 1 - this.bias) * bt / 2 + escBrake[i] * this.maxBrake * 0.4;
      const cs = Math.cos(h.steer), sn = Math.sin(h.steer); const I = 0.9 + (this.radius - 0.28) * 9 + (drv.includes(i) ? addI : 0);
      const f0: V3 = [fwd[0] * cs + side[0] * sn, fwd[1] * cs + side[1] * sn, fwd[2] * cs + side[2] * sn]; // wheel heading
      let Fx = 0, stiffI = 0;
      if (h.contact && h.load > 0) {
        const fh = Math.hypot(f0[0], f0[2]) || 1, fx = f0[0] / fh, fz = f0[2] / fh; const lx = fz, lz = -fx; // left of the wheel on the ground (+x side)
        const cp: V3 = [h.cx, h.gy, h.cz], pv = this.pointVel(cp); const vx = pv[0] * fx + pv[2] * fz, vy = pv[0] * lx + pv[2] * lz, av = Math.abs(vx);
        const sf = SURF[h.surf], water = clamp((this.wet - 0.7) / 0.3, 0, 1) * clamp((av - 22) / 25, 0, 1) * 0.35; // standing water at speed
        const Fz = h.load, Fz0 = this.mass * G / 4, mu = this.muBase * sf.mu * (1 - (1 - sf.wet) * this.wet) * (1 - water) * clamp(1.06 - 0.09 * Fz / Fz0, 0.6, 1.1);
        // slip states with relaxation length: well-behaved down to a standstill
        const sL = 0.32, sLy = 0.45; h.kappa = (h.kappa + dt * (h.omega * this.radius - vx) / sL) / (1 + dt * av / sL); h.tanA = (h.tanA - dt * vy / sLy) / (1 + dt * av / sLy);
        const kp = kPeak, ap = 0.128 / this.stiff * (h.surf === Surface.Grass || h.surf === Surface.Sand ? 1.8 : 1); h.kappa = clamp(h.kappa, -1.2, 3); h.tanA = clamp(h.tanA, -1.2, 1.2); if (av < 3) { const m = 1 - Math.min(1, dt * 14 * (1 - av / 3)); if (Math.abs(h.kappa) > kp * 1.5) h.kappa *= m; if (Math.abs(h.tanA) > ap * 1.5) h.tanA *= m; }
        const kd = (h.omega * this.radius - vx - av * h.kappa) / sL; h.kd += (kd - h.kd) * 0.5; // carcass damping, matters at walking pace
        const a = (h.kappa + clamp(kd * 0.007, -0.06, 0.06)) / kp, b = h.tanA / ap, rho = Math.hypot(a, b); h.slip = rho; h.grip = mu * Fz * MU_X; let Fy = 0; if (rho > 1e-6) { const f = mu * Fz * mf(rho) / rho; Fx = f * a * MU_X; Fy = f * b * 0.98; } stiffI = dt * this.radius ** 2 * h.grip * (rho < 1 ? 1.9 : 0.5) / kp * (dt + 0.007) / sL; // implicit part of the wheel-spin update
        // stiction damping keeps a parked car parked
        if (av < 1.2) { const q = 1 - av / 1.2; Fx += clamp((h.omega * this.radius - vx) * 900, -600, 600) * q; Fy -= clamp(vy * 3200, -mu * Fz * 0.5, mu * Fz * 0.5) * q; }
        const roll = -Math.sign(vx) * Math.min(1, av * 2) * sf.roll * (1 + av * av / 7000) * Fz; const X = Fx + roll;
        // ABS: release pressure while the tyre is past its peak
        if (s.abs && this.aids.abs && c.brake > 0.05 && av > 2.2) { const e = (h.kappa + 0.012 * h.kd + kp) / kp, lim = h.grip * this.radius * clamp(0.93 + 1.5 * e, 0.05, 3), want = Math.min(1, lim / Math.max(tb, 1)); h.abs += (want - h.abs) * Math.min(1, dt * 60); if (h.abs < 0.97) this.absActive = true; } else h.abs = Math.min(1, h.abs + dt * 8);
        tb *= h.abs; h.fx = Fx; h.fy = Fy; const n = [this.hit.nx, 1, 0]; void n;
        const slopeX = -(this.slope(ground, h, 1, 0)), slopeZ = -(this.slope(ground, h, 0, 1)); const nl = Math.hypot(slopeX, 1, slopeZ); const Nx = slopeX / nl, Ny = 1 / nl, Nz = slopeZ / nl; const along = -(fx * Nx + fz * Nz) / Ny;
        const W: V3 = [X * fx + Fy * lx + Fz * Nx, Fz * Ny + X * along, X * fz + Fy * lz + Fz * Nz]; F[0] += W[0]; F[1] += W[1]; F[2] += W[2];
        const r: V3 = [cp[0] - this.pos[0], cp[1] - this.pos[1], cp[2] - this.pos[2]]; T[0] += r[1] * W[2] - r[2] * W[1]; T[1] += r[2] * W[0] - r[0] * W[2]; T[2] += r[0] * W[1] - r[1] * W[0]; fLong += X * cs - Fy * sn; fLat += Fy * cs + X * sn;
      } else { h.kappa *= 0.98; h.tanA *= 0.98; h.slip = 0; }
      if (!h.front && c.handbrake > 0) tb += c.handbrake * this.maxBrake * 0.55;
      // wheel spin: drive and tyre torque, then brake as friction that can stop but never reverse it
      h.omega += (dT[i] - Fx * this.radius) / (I + stiffI) * dt; const bd = tb / (I + stiffI) * dt; h.omega = Math.abs(h.omega) <= bd ? 0 : h.omega - Math.sign(h.omega) * bd; h.omega = clamp(h.omega, -330, 330); h.spin += h.omega * dt;
      const heat = h.contact ? h.slip * Math.abs(h.omega * this.radius) * 0.02 : 0; h.temp += (heat - h.temp * 0.15) * dt;
    }
    // ---- aerodynamics
    const V = this.speed, qd = 0.5 * RHO * V; F[0] -= qd * s.cda * this.vel[0]; F[1] -= qd * s.cda * this.vel[1]; F[2] -= qd * s.cda * this.vel[2];
    const A = 2.0, lf = -0.5 * RHO * this.vLong ** 2 * s.cl[0] * A, lr = -0.5 * RHO * this.vLong ** 2 * s.cl[1] * A; for (const [l, z] of [[lf, this.wheels[0].z], [lr, this.wheels[2].z]]) { F[0] -= up[0] * l; F[1] -= up[1] * l; F[2] -= up[2] * l; const r = this.dir(0, 0, z); T[0] -= r[1] * up[2] * l - r[2] * up[1] * l; T[1] -= r[2] * up[0] * l - r[0] * up[2] * l; T[2] -= r[0] * up[1] * l - r[1] * up[0] * l; }
    if (this.pos[1] < 0 && this.wheels.filter((h) => h.surf === Surface.Water).length > 1) { const k = this.mass * 2.6; for (let i = 0; i < 3; i++) { F[i] -= this.vel[i] * k; T[i] -= this.w[i] * k; } } // in the bay: water stops it quickly
    // ---- bodywork touching the ground (roll-overs, kerbs, falling off things)
    if (up[1] < 0.75 || this.airborne) for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const r = this.dir(sx * this.half[0], sy > 0 ? this.half[1] * 2 - this.cgH : -this.cgH + 0.2, sz * this.half[2]); const p: V3 = [this.pos[0] + r[0], this.pos[1] + r[1], this.pos[2] + r[2]]; ground.sample(p[0], p[2], p[1] + 1, this.hit); const d = this.hit.h - p[1]; if (d > 0) { const pv = this.pointVel(p); const N = Math.max(0, d * this.mass * 260 - pv[1] * this.mass * 5); const fx = -clamp(pv[0] * this.mass * 2, -N * 0.55, N * 0.55), fz = -clamp(pv[2] * this.mass * 2, -N * 0.55, N * 0.55); F[0] += fx; F[1] += N; F[2] += fz; T[0] += r[1] * fz - r[2] * N; T[1] += r[2] * fx - r[0] * fz; T[2] += r[0] * N - r[1] * fx; if (pv[1] < -3) this.crash(-pv[1] * 0.7); } }
    // ---- integrate
    const im = dt / this.mass; this.vel[0] += F[0] * im; this.vel[1] += F[1] * im; this.vel[2] += F[2] * im;
    const tbd = this.toBody(T), I = this.inertia, wx = wb[0], wy = wb[1], wz = wb[2];
    const nb: V3 = [wx + (tbd[0] - (I[2] - I[1]) * wy * wz) / I[0] * dt, wy + (tbd[1] - (I[0] - I[2]) * wz * wx) / I[1] * dt, wz + (tbd[2] - (I[1] - I[0]) * wx * wy) / I[2] * dt]; const wl = Math.hypot(nb[0], nb[1], nb[2]), wk = (wl > 9 ? 9 / wl : 1) * (contacts < 2 ? 1 - dt * 0.8 : 1); const ww = this.dir(nb[0] * wk, nb[1] * wk, nb[2] * wk); this.w = ww; // no car tumbles faster than ~1.5 turns a second
    if (this.speed < 0.12 && c.throttle < 0.02 && contacts === 4) { const d = 1 - dt * 6; this.vel[0] *= d; this.vel[2] *= d; this.w[1] *= d; }
    this.pos[0] += this.vel[0] * dt; this.pos[1] += this.vel[1] * dt; this.pos[2] += this.vel[2] * dt;
    const [a, b, d, e] = this.q, h = dt / 2; const nq: [number, number, number, number] = [a + h * (ww[0] * e + ww[1] * d - ww[2] * b), b + h * (ww[1] * e + ww[2] * a - ww[0] * d), d + h * (ww[2] * e + ww[0] * b - ww[1] * a), e - h * (ww[0] * a + ww[1] * b + ww[2] * d)]; const l = 1 / Math.hypot(...nq); this.q = [nq[0] * l, nq[1] * l, nq[2] * l, nq[3] * l];
    const k = Math.min(1, dt * 8); const al = ((this.vel[0] - this.lastV[0]) * fwd[0] + (this.vel[2] - this.lastV[2]) * fwd[2]) / dt, at = ((this.vel[0] - this.lastV[0]) * side[0] + (this.vel[2] - this.lastV[2]) * side[2]) / dt; this.accLong += (al - this.accLong) * k; this.accLat += (at - this.accLat) * k; this.lastV = [...this.vel];
    void fLong; void fLat;
  }
  private tmp: GroundHit = { h: 0, nx: 0, ny: 1, nz: 0, type: Surface.Road };
  /** local grade seen by a tyre's contact patch, ignoring kerb-sized steps */
  private slope(g: Ground, w: Wheel, dx: number, dz: number): number { if (w.surf !== Surface.Deck) return 0; g.sample(w.cx + dx * 0.8, w.cz + dz * 0.8, w.gy + 0.6, this.tmp); const a = this.tmp.h, ta = this.tmp.type; g.sample(w.cx - dx * 0.8, w.cz - dz * 0.8, w.gy + 0.6, this.tmp); if (ta !== Surface.Deck || this.tmp.type !== Surface.Deck) return 0; const s = (a - this.tmp.h) / 1.6; return Math.abs(s) > 0.3 ? 0 : s; }

  private gearbox(dt: number, thr: number, brake: number, wAvg: number): void {
    const s = this.spec; if (this.shiftT > 0) { this.shiftT -= dt; return; } this.revHold = Math.max(0, this.revHold - dt);
    if (s.kind === 'ev') return;
    if (s.kind === 'cvt') { if (this.gear < 1) return; const w = Math.abs(wAvg) * 30 / Math.PI; const target = s.idle * 1.3 + (this.tqPeakRpm - s.idle * 1.3) * clamp(thr * 1.05, 0, 1) ** 0.8; const want = clamp(target / Math.max(w, 1), s.ratios[1], s.ratios[0]); this.cvtRatio += (want - this.cvtRatio) * Math.min(1, dt * 7); return; }
    if (!this.auto || this.gear < 1) return;
    const n = s.ratios.length, wheelRpm = Math.abs(wAvg) * 30 / Math.PI * s.final, at = (g: number) => wheelRpm * s.ratios[g - 1]; let slip = 0; for (const h of this.wheels) slip = Math.max(slip, Math.abs(h.kappa));
    const up = s.idle + (s.red * 0.985 - s.idle) * (0.3 + 0.7 * clamp(thr * 1.08, 0, 1) ** 1.3) - (brake > 0.1 ? 0 : 0); const down = s.idle * 1.3 + (this.tqPeakRpm * 0.72 - s.idle * 1.3) * clamp(thr, 0, 1) ** 2 + (brake > 0.25 ? s.red * 0.16 : 0);
    if (this.gear < n && at(this.gear) > up && (slip < 0.3 || at(this.gear) > s.red * 0.99) && this.revHold <= 0) this.shift(1);
    else if (this.gear > 1 && at(this.gear) < down && at(this.gear - 1) < (s.red * 0.9) && at(this.gear - 1) < up * 0.86 && this.revHold <= 0) { this.shift(-1); }
  }
  shift(d: number): boolean {
    const s = this.spec; if (s.kind !== 'gear') return false; const g = clamp(this.gear + d, -1, s.ratios.length); if (g === this.gear) return false; if (g === -1 && this.vLong > 1.5) return false; if (g > 0 && this.gear === -1 && this.vLong < -1.5) return false;
    if (d < 0 && g > 0) { const w = Math.abs(this.vLong) / this.radius * 30 / Math.PI * s.final * s.ratios[g - 1]; if (w > s.red * 1.04) return false; }
    this.gear = g; this.shiftT = s.shift * (1 - 0.22 * this.up.transmission); this.revHold = 0.45; return true;
  }
  setReverse(on: boolean): void { if (on && this.gear > 0 && this.vLong < 1) { this.gear = -1; this.shiftT = 0.2; } else if (!on && this.gear < 0 && this.vLong > -1) { this.gear = 1; this.shiftT = 0.2; } }
  private peak = 0;
  /** Crash damage from a velocity change in m/s. One crash is many contact steps: only what exceeds the running peak counts. */
  crash(dv: number): void { if (dv <= this.peak) return; const f = (x: number) => (x > 1.5 ? Math.min(0.55, ((x - 1.5) / 24) ** 1.2) : 0); this.hurt(f(dv) - f(this.peak)); this.peak = dv; }
  hurt(d: number): void { this.damage = clamp(this.damage + d, 0, 1); }
  private burn(dt: number, thr: number): void {
    const s = this.spec, v = Math.abs(this.vLong); if (!this.engineOn) return;
    if (s.unit === 'kWh') { const P = Math.max(0, thr * this.torque(this.rpm) * this.rpm * Math.PI / 30) / 0.9 + 400; const regen = thr < 0.04 && v > 2 ? Math.min(60000, this.mass * 1.0 * v) * 0.6 : 0; this.fuel = clamp(this.fuel - (P - regen) * dt / 3.6e6, 0, s.fuel); }
    else { const P = Math.max(0, thr * this.torque(this.rpm) * this.rpm * Math.PI / 30); this.fuel = clamp(this.fuel - (P * 7.4e-8 / 0.75 * 1.0 + 0.00022 * (s.nm / 300)) * dt, 0, s.fuel); } // ~270 g/kWh plus idling
  }
}
