import type { Save, Owned } from '../storage/db'; import type { VehicleSpec, Upgrades } from '../physics/types';
export const CREDITS_PER_KM = 10;
export interface Ach { id: string; name: string; desc: string; km?: number; cls?: string; owned?: number; places?: number; speed?: number; clean?: number; reward: number }
export const value = (s: VehicleSpec) => Math.max(s.price, 2500);
export const UPG: { id: keyof Upgrades; name: string; desc: string; share: number }[] = [{ id: 'engine', name: 'Engine', desc: '+7% power per stage', share: 0.10 }, { id: 'brakes', name: 'Brakes', desc: 'More braking torque', share: 0.05 }, { id: 'tyres', name: 'Tyres', desc: '+4.5% grip per stage', share: 0.06 }, { id: 'suspension', name: 'Suspension', desc: 'Stiffer, lower, flatter', share: 0.06 }, { id: 'transmission', name: 'Transmission', desc: 'Quicker shifts', share: 0.05 }];
export const upgradePrice = (s: VehicleSpec, id: keyof Upgrades, stage: number) => Math.round(value(s) * UPG.find((u) => u.id === id)!.share * (0.7 + stage * 0.6) / 10) * 10;
export const repairPrice = (s: VehicleSpec, o: Owned) => (o.damage < 0.01 ? 0 : Math.max(5, Math.round(value(s) * 0.06 * o.damage)));
export const fuelPrice = (s: VehicleSpec, o: Owned) => { const m = Math.max(0, s.fuel - o.fuel); return m < s.fuel * 0.01 ? 0 : Math.max(1, Math.round(m * (s.unit === 'kWh' ? 0.12 : 0.35))); };
export const sellPrice = (s: VehicleSpec, o: Owned) => { let v = s.price * 0.6; for (const u of UPG) for (let i = 0; i < o.up[u.id]; i++) v += upgradePrice(s, u.id, i) * 0.4; return Math.round(v * (1 - 0.4 * o.damage)); };
export const PAINT_PRICE = 150, WHEEL_PRICE = 100, TRIM_PRICE = 200;
export const level = (km: number) => Math.floor(Math.sqrt(km / 1.5)) + 1; export const levelKm = (l: number) => (l - 1) ** 2 * 1.5;
/** Pays for distance the car really covered on the ground; nothing else can add to it. */
export class Odometer { private bank = 0; session = 0; clean = 0; private last: [number, number] | null = null; constructor(private save: Save) {}
  /** forget the previous position after any teleport, load or recovery */ cut() { this.last = null; }
  add(x: number, z: number, dt: number, grounded: boolean, moving: boolean, city: string, own: Owned | null): number { const l = this.last; this.last = [x, z]; if (!l || !grounded || !moving || dt <= 0) return 0; const d = Math.hypot(x - l[0], z - l[1]); if (d / dt > 130 || d < 1e-4) return 0; const km = d / 1000; this.session += km; if (!own) return 0; const s = this.save.stats; s.km += km; s.cities[city] = (s.cities[city] || 0) + km; own.km += km; this.clean += km; this.bank += km * CREDITS_PER_KM; const c = Math.floor(this.bank); if (c > 0) { this.bank -= c; this.save.credits += c; s.earned += c; } return c; } }
