export interface MeshData { pos: Float32Array; nor: Float32Array; a: Float32Array; b: Float32Array; idx: Uint32Array }
export interface ChunkData {
  key: string; lod: number; x: number; z: number; ground: MeshData | null; marks: MeshData | null; build: MeshData | null; shadow: MeshData | null;
  /** 500×500 half-metre surface codes */ surf: Uint8Array | null;
  /** [x0,z0,x1,z1,yBottom,yTop]* solid edges */ walls: Float32Array;
  /** [ax,az,ah,bx,bz,bh,halfWidth]* raised road pieces */ decks: Float32Array;
  /** [kind,x,z,p]* : 0 palm 1 broadleaf 2 lamp 3 royal palm */ props: Float32Array;
}
export interface RoadRec { name: number; cls: number; lanes: number; one: number; kmh: number; w: number; br: number; ids: number[] }
export interface MapFile { city: string; title: string; date: string; bbox: number[]; origin: [number, number]; ch: number; x0: number; z0: number; x1: number; z1: number; chunks: string[]; names: string[]; nodes: number[]; roads: [number, number, number, number, number, number, number, number[]][]; signals: { x: number; z: number; ap: [number, number, number, number, number, number, number, number, number][] }[]; labels: [string, number, number, number][]; spawn: { street: string; lat: number; lon: number }; places: { name: string; lat: number; lon: number }[] }
