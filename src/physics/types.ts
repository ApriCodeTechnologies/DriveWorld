export interface VehicleSpec {
  id: string; make: string; model: string; year: number; cat: string; cls: string; price: number;
  engine: string; cyl: number; hp: number; nm: number; kg: number;
  /** static front weight fraction */ fd: number; wb: number; tf: number; tr: number; cg: number;
  drive: 'FWD' | 'RWD' | 'AWD'; /** rear torque share for AWD */ split?: number;
  trans: string; kind: 'gear' | 'cvt' | 'ev'; ratios: number[]; final: number;
  tq?: [number, number][]; kw?: number; idle: number; red: number;
  tyre: [number, number]; mu: number; stiff: number; cda: number; cl: [number, number]; brake: number;
  fuel: number; unit: string; cons: number; spring: [number, number]; lock: number; shift: number;
  abs: number; tc: number; esc: number; lsd?: number; turbo?: number; vmax?: number;
  ref: [number, number, number | null]; chk: number; sound: string; cockpit?: number;
}
export interface Upgrades { engine: number; brakes: number; tyres: number; suspension: number; transmission: number }
export const NO_UPGRADES: Upgrades = { engine: 0, brakes: 0, tyres: 0, suspension: 0, transmission: 0 };
export enum Surface { None = 0, Road = 1, Walk = 2, Grass = 3, Sand = 4, Lot = 5, Deck = 6, Water = 7 }
export interface GroundHit { h: number; nx: number; ny: number; nz: number; type: Surface }
export interface Ground {
  /** Highest surface at (x,z) that is not above y + a small step. */
  sample(x: number, z: number, y: number, out: GroundHit): void;
}
export interface Controls { throttle: number; brake: number; steer: number; handbrake: number; clutchKick?: number }
