import type { Sky } from './sky';
import { Engine, Scene, DefaultRenderingPipeline, SSAO2RenderingPipeline, CascadedShadowGenerator, ShadowGenerator, ImageProcessingConfiguration, FreeCamera, Vector3, type Mesh, type AbstractMesh, type DirectionalLight } from '@babylonjs/core';
export type Quality = 'low' | 'medium' | 'high' | 'ultra';
export interface QualityCfg { scale: number; shadow: number; shadowDist: number; ssao: boolean; msaa: number; hiR: number; loR: number; propNear: number; propFar: number; aniso: number; traffic: number; bloom: boolean; cascades: number }
export const QUALITY: Record<Quality, QualityCfg> = {
  low: { scale: 0.7, shadow: 1024, shadowDist: 70, ssao: false, msaa: 1, hiR: 230, loR: 750, propNear: 45, propFar: 230, aniso: 2, traffic: 0.4, bloom: false, cascades: 2 },
  medium: { scale: 0.9, shadow: 1024, shadowDist: 110, ssao: false, msaa: 1, hiR: 300, loR: 1100, propNear: 65, propFar: 320, aniso: 4, traffic: 0.7, bloom: true, cascades: 3 },
  high: { scale: 1, shadow: 2048, shadowDist: 170, ssao: true, msaa: 4, hiR: 420, loR: 1600, propNear: 95, propFar: 430, aniso: 8, traffic: 1, bloom: true, cascades: 4 },
  ultra: { scale: 1.25, shadow: 2048, shadowDist: 260, ssao: true, msaa: 4, hiR: 560, loR: 2200, propNear: 130, propFar: 560, aniso: 16, traffic: 1.2, bloom: true, cascades: 4 },
};
export function detectQuality(): Quality { const m = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && Math.min(screen.width, screen.height) < 900); const c = document.createElement('canvas').getContext('webgl2'); const ext = c?.getExtension('WEBGL_debug_renderer_info'); const gpu = ext && c ? String(c.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : ''; c?.getExtension('WEBGL_lose_context')?.loseContext(); if (/SwiftShader|llvmpipe|Basic Render/i.test(gpu)) return 'low'; if (m) return /Apple GPU|Adreno \(TM\) [78]|Mali-G7[1-9]|Xclipse/.test(gpu) ? 'medium' : 'low'; if (/RTX|RX [67]\d{3}|Apple M[1-9]|Arc/i.test(gpu)) return 'high'; if (/Intel/i.test(gpu)) return 'medium'; return 'high'; }
export class Renderer {
  engine: Engine; scene: Scene; pipe!: DefaultRenderingPipeline; ssao: SSAO2RenderingPipeline | null = null; csm: CascadedShadowGenerator | null = null; cfg: QualityCfg = QUALITY.high; q: Quality = 'high'; dyn = 1; auto = false; private acc = 0; private n = 0; fps = 60; camera: FreeCamera;
  constructor(canvas: HTMLCanvasElement) {
    this.engine = new Engine(canvas, false, { preserveDrawingBuffer: false, stencil: false, powerPreference: 'high-performance', audioEngine: false, adaptToDeviceRatio: false, useHighPrecisionMatrix: true }, false); this.engine.useReverseDepthBuffer = true; this.scene = new Scene(this.engine); this.scene.useRightHandedSystem = true; this.scene.skipPointerMovePicking = true; this.scene.autoClear = true; this.scene.clearColor.set(0, 0, 0, 1);
    this.camera = new FreeCamera('cam', new Vector3(0, 5, 0), this.scene); this.camera.inputs.clear(); this.camera.minZ = 0.25; this.camera.maxZ = 9000; this.camera.fov = 0.95; this.camera.rotationQuaternion = null as never;
  }
  setup(sun: DirectionalLight) {
    const p = this.pipe = new DefaultRenderingPipeline('hdr', true, this.scene, [this.camera]); p.imageProcessingEnabled = true; p.imageProcessing.toneMappingEnabled = true; p.imageProcessing.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES; p.imageProcessing.exposure = 1.5; p.imageProcessing.contrast = 1.08; p.imageProcessing.vignetteEnabled = true; p.imageProcessing.vignetteWeight = 1.1; p.imageProcessing.vignetteColor.set(0, 0, 0, 0); p.bloomThreshold = 1.1; p.bloomWeight = 0.28; p.bloomKernel = 72; p.bloomScale = 0.5; p.fxaaEnabled = true; p.sharpenEnabled = true; p.sharpen.edgeAmount = 0.16; p.sharpen.colorAmount = 1; void sun;
  }
  private casters = new Set<Mesh | AbstractMesh>();
  shadow(m: Mesh | AbstractMesh, add: boolean) { if (add) { this.casters.add(m); this.csm?.addShadowCaster(m, false); } else { this.casters.delete(m); this.csm?.removeShadowCaster(m, false); } }
  apply(q: Quality, sun: DirectionalLight) {
    this.q = q; const c = this.cfg = QUALITY[q]; this.pipe.samples = c.msaa; this.pipe.fxaaEnabled = c.msaa < 4; this.pipe.bloomEnabled = c.bloom; this.pipe.sharpenEnabled = q !== 'low'; this.csm?.dispose(); const g = this.csm = new CascadedShadowGenerator(c.shadow, sun, true); g.numCascades = c.cascades; g.shadowMaxZ = c.shadowDist; g.lambda = 0.82; g.stabilizeCascades = true; g.cascadeBlendPercentage = 0.08; g.filter = ShadowGenerator.FILTER_PCF; g.filteringQuality = q === 'low' ? ShadowGenerator.QUALITY_LOW : ShadowGenerator.QUALITY_MEDIUM; g.bias = 0.006; g.normalBias = 0.025; g.depthClamp = true; g.autoCalcDepthBounds = false; g.transparencyShadow = false; for (const m of this.casters) g.addShadowCaster(m, false);
    const map = g.getShadowMap()!; map.renderParticles = false; const rl = map.renderList; void rl;
    if (c.ssao && SSAO2RenderingPipeline.IsSupported) { if (!this.ssao) { const s = this.ssao = new SSAO2RenderingPipeline('ssao', this.scene, { ssaoRatio: 0.5, blurRatio: 1 }, [this.camera]); s.radius = 1.6; s.totalStrength = 1.05; s.samples = 12; s.maxZ = 160; s.minZAspect = 0.5; s.expensiveBlur = true; s.base = 0.05; } } else if (this.ssao) { this.ssao.dispose(true); this.ssao = null; }
    this.dyn = 1; this.resize();
  }
  resize() { const dpr = Math.min(devicePixelRatio || 1, 2); this.engine.setHardwareScalingLevel(1 / Math.max(0.35, dpr * this.cfg.scale * this.dyn * (dpr > 1.4 ? 0.75 : 1))); this.engine.resize(); }
  private ev = 1.5;
  /** Eye adaptation: open up at dusk, at night and under heavy cloud. */
  exposure(dt: number, sky: Sky) { const e = sky.elevation, d = sky.weather.dark, cov = sky.weather.cover; const day = 1.45 + d * 1.25 + Math.max(0, cov - 0.4) * 0.5, night = 2.7; const k = Math.min(1, Math.max(0, (e + 5) / 22)); const t = night + (day - night) * k ** 0.6; this.ev += (t - this.ev) * Math.min(1, dt * 1.2); this.pipe.imageProcessing.exposure = this.ev; }
  /** Dynamic resolution: nudge the render scale to hold the frame rate. */
  adapt(dt: number, target: number) { this.acc += dt; this.n++; if (this.acc < 1.5) return; this.fps = this.n / this.acc; this.acc = 0; this.n = 0; if (!this.auto) return; const o = this.dyn; if (this.fps < target * 0.86) this.dyn = Math.max(0.55, this.dyn - 0.09); else if (this.fps > target * 0.985) this.dyn = Math.min(1, this.dyn + 0.04); if (Math.abs(o - this.dyn) > 0.01) this.resize(); }
}
