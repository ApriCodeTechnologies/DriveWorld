// Sky dome, sun, clouds, image-based light and fog, all driven by one clock and one weather state.
import { Scene, MeshBuilder, ShaderMaterial, Effect, Vector3, Vector4, Color3, DirectionalLight, ReflectionProbe, Mesh, Constants, Texture, CubeTexture, SphericalPolynomial, type BaseTexture } from '@babylonjs/core';
import { CubeMapToSphericalPolynomialTools } from '@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial.js';
import { frame } from './shared';

export type WeatherId = 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog';
export interface WeatherState { cover: number; dark: number; fog: number; rain: number; wet: number; wind: number }
export const WEATHER: Record<WeatherId, WeatherState & { label: string }> = {
  clear: { label: 'Clear', cover: 0.30, dark: 0, fog: 0.00011, rain: 0, wet: 0, wind: 0.3 },
  cloudy: { label: 'Cloudy', cover: 0.66, dark: 0.32, fog: 0.00022, rain: 0, wet: 0, wind: 0.5 },
  rain: { label: 'Rain', cover: 0.86, dark: 0.55, fog: 0.0009, rain: 0.45, wet: 0.8, wind: 0.6 },
  storm: { label: 'Heavy rain', cover: 1.0, dark: 0.74, fog: 0.0024, rain: 1, wet: 1, wind: 1 },
  fog: { label: 'Fog', cover: 0.75, dark: 0.30, fog: 0.0115, rain: 0, wet: 0.25, wind: 0.1 },
};
const FRAG = /* glsl */ `precision highp float; varying vec3 vD; uniform vec3 uSun,uZen,uHor,uGlow,uSunC,uGround; uniform vec4 uP; uniform vec4 uQ; uniform sampler2D tN;
// uP: time, cover, dark, night   uQ: probe flag, sun disc strength, fog blend, wind
float h31(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); }
float cl(vec2 p){ float a=texture2D(tN,p).r*.55+texture2D(tN,p*2.7+.31).r*.26+texture2D(tN,p*6.1+.7).g*.13+texture2D(tN,p*15.3+.2).g*.06; return a; }
void main(){ vec3 d=normalize(vD); if(uQ.x>.5) d.y=-d.y; float y=d.y; float up=max(y,0.); float mu=dot(d,uSun);
 vec3 c=mix(uHor,uZen,pow(clamp(up,0.,1.),.42)); float hz=exp(-up*7.); c=mix(c,uHor*1.05,hz*.6); c+=uGlow*(pow(max(mu,0.),6.)*.20*(.3+hz)+pow(max(mu,0.),48.)*.35+pow(max(mu,0.),420.)*.9);
 if(uP.w>.01){ vec3 q=floor(d*210.); float s=h31(q); float st=step(.9972,s)*smoothstep(.02,.25,up); vec3 f=fract(d*210.)-.5; c+=vec3(.75,.82,1.)*st*exp(-dot(f,f)*22.)*uP.w*.55*(1.-uP.y*.8); vec3 M=normalize(vec3(-uSun.x,abs(uSun.y)*.8+.35,-uSun.z)); float m=dot(d,M); c+=uP.w*(vec3(.9,.92,.85)*smoothstep(.99990,.99994,m)*1.6+vec3(.05,.06,.09)*pow(max(m,0.),220.)); }
 float disc=smoothstep(.99988,.99996,mu); 
 if(y>.004){ vec2 p=d.xz/(y+.10)*.075+vec2(uP.x*.00055,uP.x*.0002)*(.5+uQ.w); float n=cl(p); float th=mix(.70,.30,uP.y); float a=smoothstep(th,th+.20,n); float den=smoothstep(th,th+.42,n); float n2=cl(p+uSun.xz*.012+.001); float lit=clamp(.62+(n-n2)*4.2,0.,1.15);
  vec3 bright=uSunC*.30+uHor*.62+uZen*.25, shade=uZen*.42+uHor*.40; vec3 cc=mix(shade,bright,lit)*(1.-den*.36*(1.+uP.z))*(1.-uP.z*.55); cc+=uGlow*pow(max(mu,0.),10.)*(1.-den)*.35; float fade=smoothstep(.004,.15,y); a*=fade*mix(.92,1.,uP.y); c=mix(c,cc,a); disc*=1.-a; }
 c+=uSunC*disc*uQ.y*28.; c=mix(c,uHor*(1.-uP.z*.35),uQ.z*exp(-up*3.2)); if(y<0.) c=mix(uHor*.8,uGround,smoothstep(0.,-.16,y)); gl_FragColor=vec4(max(c,0.),1.); }`;
Effect.ShadersStore.dwSkyVertexShader = 'precision highp float; attribute vec3 position; uniform mat4 viewProjection; uniform mat4 world; varying vec3 vD; void main(){ vD=position; gl_Position=viewProjection*world*vec4(position,1.); }';
Effect.ShadersStore.dwSkyFragmentShader = FRAG;

// sun elevation (degrees) → zenith, horizon, glow, sunlight colour (linear), sun intensity
const K: [number, number[], number[], number[], number[], number][] = [
  [-90, [.0095, .0125, .0230], [.052, .046, .050], [0, 0, 0], [.42, .52, .80], .16], [-12, [.0105, .0140, .0280], [.058, .050, .056], [.004, .002, .002], [.42, .52, .80], .16], [-6, [.014, .024, .060], [.105, .070, .070], [.10, .030, .012], [.9, .4, .2], .03],
  [-1, [.030, .062, .16], [.42, .23, .14], [.95, .30, .07], [1, .36, .12], .15], [3, [.055, .115, .27], [.62, .41, .26], [1.25, .52, .16], [1, .47, .19], 1.15], [9, [.090, .180, .37], [.60, .55, .50], [1.0, .62, .30], [1, .68, .42], 2.2], [20, [.105, .210, .42], [.50, .60, .72], [.75, .62, .45], [1, .85, .67], 3.0], [45, [.095, .200, .425], [.42, .57, .76], [.62, .58, .50], [1, .94, .84], 3.45], [90, [.085, .185, .41], [.38, .55, .78], [.55, .54, .50], [1, .97, .91], 3.6]];
export class Sky {
  sun: DirectionalLight; dome: Mesh; mat: ShaderMaterial; probe: ReflectionProbe; hour = 10; weather: WeatherState = { ...WEATHER.clear }; target: WeatherId = 'clear'; sunDir = new Vector3(0, 1, 0); horizon = new Color3(); private q = new Vector4(); private last = { t: -1e9, h: -99, c: -1, d: -1 }; elevation = 45; lat = 25.77; day = 80;
  private cz = [0, 0, 0]; private ch = [0, 0, 0]; private cg = [0, 0, 0]; private cs = [1, 1, 1];
  constructor(private scene: Scene, noise: Texture, probeSize: number) {
    this.mat = new ShaderMaterial('sky', scene, { vertex: 'dwSky', fragment: 'dwSky' }, { attributes: ['position'], uniforms: ['world', 'viewProjection', 'uSun', 'uZen', 'uHor', 'uGlow', 'uSunC', 'uGround', 'uP', 'uQ'], samplers: ['tN'] });
    this.mat.setTexture('tN', noise); this.mat.backFaceCulling = false; this.mat.disableDepthWrite = true;
    this.dome = MeshBuilder.CreateBox('sky', { size: 2 }, scene); this.dome.material = this.mat; this.dome.scaling.setAll(4600); this.dome.isPickable = false; this.dome.applyFog = false; this.dome.alwaysSelectAsActiveMesh = true; this.dome.renderingGroupId = 0;
    this.sun = new DirectionalLight('sun', new Vector3(0, -1, 0), scene); this.sun.shadowMinZ = -600; this.sun.shadowMaxZ = 1200;
    this.probe = new ReflectionProbe('env', probeSize, scene, true, true); this.probe.renderList!.push(this.dome); this.probe.refreshRate = 0; const ct = this.probe.cubeTexture; ct.onBeforeRenderObservable.add(() => { this.q.x = 1; this.mat.setVector4('uQ', this.q); }); ct.onAfterRenderObservable.add(() => { this.q.x = 0; this.mat.setVector4('uQ', this.q); }); // cube faces are stored upside down in right-handed scenes
    this.probe.cubeTexture.coordinatesMode = Texture.CUBIC_MODE; scene.environmentTexture = this.probe.cubeTexture as unknown as CubeTexture; scene.fogMode = Scene.FOGMODE_EXP2; scene.fogEnabled = true;
    this.set(0, true);
  }
  /** Solar position from latitude, day of year and local solar time. */
  private solar() { const dec = -23.44 * Math.cos(2 * Math.PI * (this.day + 10) / 365) * Math.PI / 180, la = this.lat * Math.PI / 180, H = (this.hour - 12) * Math.PI / 12; const s = Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(H); const e = Math.asin(s); const x = -Math.cos(dec) * Math.sin(H), n = Math.sin(dec) * Math.cos(la) - Math.cos(dec) * Math.cos(H) * Math.sin(la); this.sunDir.set(x, s, -n).normalize(); this.elevation = e * 180 / Math.PI; }
  set(dt: number, instant = false) {
    const w = WEATHER[this.target], k = instant ? 1 : 1 - Math.exp(-dt * 0.12); for (const q of ['cover', 'dark', 'fog', 'rain', 'wind'] as const) this.weather[q] += (w[q] - this.weather[q]) * k; const kw = instant ? 1 : 1 - Math.exp(-dt * (w.wet > this.weather.wet ? 0.10 : 0.018)); this.weather.wet += (w.wet - this.weather.wet) * kw;
    const ac = this.scene.activeCamera; if (ac) { this.dome.position.copyFrom(ac.position); this.probe.position.copyFrom(ac.position); }
    this.solar(); const e = this.elevation; let i = 1; while (i < K.length - 1 && K[i][0] < e) i++; const a = K[i - 1], b = K[i], f = Math.min(1, Math.max(0, (e - a[0]) / (b[0] - a[0]))), mix = (n: 1 | 2 | 3 | 4) => a[n].map((v, j) => v + (b[n][j] - v) * f); const W = this.weather, dk = W.dark, cov = W.cover;
    const zen = mix(1), hor = mix(2), glow = mix(3), sc = mix(4), grey = (c: number[], m: number, g: number) => { const l = c[0] * 0.3 + c[1] * 0.5 + c[2] * 0.2; return c.map((v) => (v + (l - v) * m) * g); };
    const hz = Math.max(0, (cov - 0.5) * 1.5); this.cz = grey(zen.map((v, j) => v + (hor[j] * 0.62 - v) * hz * 0.75), hz * 0.85, 1 - dk * 0.38); this.ch = grey(hor, hz * 0.9, 1 - dk * 0.40); this.cg = glow.map((v) => v * Math.max(0, 1 - cov * 1.05) ** 1.2); this.cs = sc;
    const night = Math.min(1, Math.max(0, (2 - e) / 9)); const block = Math.max(0.0, 1 - Math.max(0, cov - 0.35) * 1.55); const I = (a[5] + (b[5] - a[5]) * f) * (e > -4 ? block : 1 - dk);
    const L = e > -4 ? this.sunDir : new Vector3(-this.sunDir.x, Math.abs(this.sunDir.y) * 0.8 + 0.35, -this.sunDir.z).normalize(); this.sun.direction.copyFrom(L).scaleInPlace(-1); if (this.sun.direction.y > -0.035) { this.sun.direction.y = -0.035; this.sun.direction.normalize(); } this.sun.diffuse.set(sc[0], sc[1], sc[2]); this.sun.specular.copyFrom(this.sun.diffuse); this.sun.intensity = I;
    this.horizon.set(this.ch[0], this.ch[1], this.ch[2]); this.scene.fogColor.copyFrom(this.horizon); this.scene.fogDensity = W.fog * (1 + 0.5 * night); frame.wet = W.wet; frame.rain = W.rain; frame.night = night; frame.sunY = L.y; frame.lampOn = e < 4 || dk > 0.68 ? 1 : 0; frame.cloud = cov;
    this.mat.setVector3('uSun', this.sunDir); const v = (n: string, c: number[]) => this.mat.setColor3(n, new Color3(c[0], c[1], c[2])); v('uZen', this.cz); v('uHor', this.ch); v('uGlow', this.cg); v('uSunC', sc.map((q) => q * Math.min(1, I / 2.6))); const gl = 0.16 + 0.10 * Math.max(0, L.y) * block; v('uGround', this.ch.map((q, j) => (q * 0.55 + this.cz[j] * 0.3) * gl * 2.1 + sc[j] * I * Math.max(0, L.y) * 0.05)); this.mat.setVector4('uP', { x: frame.time, y: cov, z: dk, w: night } as never); this.q.set(0, block * (e > -2 ? 1 : 0), Math.min(1, W.fog * 110), W.wind); this.mat.setVector4('uQ', this.q);
    const L0 = this.last; if (instant || Math.abs(this.hour - L0.h) > (Math.abs(e) < 12 ? 0.045 : 0.15) || Math.abs(cov - L0.c) > 0.03 || Math.abs(dk - L0.d) > 0.03) if (instant || frame.time - L0.t > 1.2) { this.last = { t: frame.time, h: this.hour, c: cov, d: dk }; this.refresh(); }
  }
  /** Re-render the light probe and recompute the diffuse harmonics on the CPU from the same sky model. */
  refresh() {
    this.probe.refreshRate = 0; (this.probe.cubeTexture as unknown as { resetRefreshCounter(): void }).resetRefreshCounter(); const N = 12, faces: Float32Array[] = []; const g = this.weather.dark, cov = this.weather.cover; const s = this.sunDir;
    const col = (x: number, y: number, z: number) => { const l = Math.hypot(x, y, z); x /= l; y /= l; z /= l; const up = Math.max(y, 0); const t = up ** 0.42, h = Math.exp(-up * 7) * 0.6, mu = Math.max(0, x * s.x + y * s.y + z * s.z); return [0, 1, 2].map((j) => { let c = this.cz[j] * t + this.ch[j] * (1 - t); c += (this.ch[j] * 1.05 - c) * h; c += this.cg[j] * (mu ** 6 * 0.2 * (0.3 + h) + mu ** 48 * 0.35); const cl = (this.cz[j] * 0.35 + this.ch[j] * 0.6) * (1 - g * 0.45); c += (cl - c) * Math.min(0.9, cov * 0.8) * Math.min(1, up * 6); if (y < 0) c = this.ch[j] * 0.30 * (1 - g * 0.3) + this.cs[j] * Math.max(0, s.y) * 0.16 * (1 - g); return c; }).map((c, _j, a) => { const l = (a[0] + a[1] + a[2]) / 3; return c + (l - c) * 0.38; }); };
    const D: ((u: number, v: number) => [number, number, number])[] = [(u, v) => [1, -v, -u], (u, v) => [-1, -v, u], (u, v) => [u, 1, v], (u, v) => [u, -1, -v], (u, v) => [u, -v, 1], (u, v) => [-u, -v, -1]];
    for (const d of D) { const f = new Float32Array(N * N * 3); let k = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const c = col(...d((i + 0.5) / N * 2 - 1, (j + 0.5) / N * 2 - 1)); f[k++] = c[0]; f[k++] = c[1]; f[k++] = c[2]; } faces.push(f); }
    const sp = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({ size: N, right: faces[0], left: faces[1], up: faces[2], down: faces[3], front: faces[4], back: faces[5], format: Constants.TEXTUREFORMAT_RGB, type: Constants.TEXTURETYPE_FLOAT, gammaSpace: false } as never) as SphericalPolynomial; (this.probe.cubeTexture as BaseTexture).sphericalPolynomial = sp;
  }
  get label() { const h = ((this.hour % 24) + 24) % 24; return `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor(h % 1 * 60)).padStart(2, '0')}`; }
}
