// World materials: Babylon PBR with two shader plugins (ground and building facades). WebGL 2 / GLSL.
import { MaterialPluginBase, PBRMaterial, Scene, Texture, Color3, type UniformBuffer, type AbstractMesh, type MaterialDefines, type BaseTexture } from '@babylonjs/core';
import { assetUrl, frame } from './shared';

const COMMON = /* glsl */ `
vec3 dwAlb; float dwR; float dwM; vec3 dwE; vec3 dwN; float dwAO;
float h11(float p){ p=fract(p*.1031); p*=p+33.33; p*=p+p; return fract(p); }
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
`;
class WorldPlugin extends MaterialPluginBase {
  tex: Record<string, BaseTexture> = {};
  constructor(mat: PBRMaterial, name: string, private frag: string, private samplers: string[]) { super(mat, name, 200, { ['DW_' + name.toUpperCase()]: false }, false); (this as unknown as { _pluginManager: { _addPlugin(p: unknown): void } })._pluginManager._addPlugin(this); this._enable(true); }
  getClassName() { return 'WorldPlugin' + this.name; }
  isCompatible(lang: number) { return lang === 0; }
  prepareDefines(d: MaterialDefines) { (d as unknown as Record<string, boolean>)['DW_' + this.name.toUpperCase()] = true; }
  getAttributes(a: string[], _s: Scene, _m: AbstractMesh) { a.push('dwA', 'dwB'); }
  getSamplers(s: string[]) { s.push(...this.samplers); }
  getUniforms() { return { ubo: [{ name: 'dwF', size: 4, type: 'vec4' }], fragment: '#ifdef DW_' + this.name.toUpperCase() + '\nuniform vec4 dwF;\n#endif' }; }
  bindForSubMesh(u: UniformBuffer) { u.updateFloat4('dwF', frame.time, frame.wet, frame.night, frame.rain); for (const s of this.samplers) if (this.tex[s]) u.setTexture(s, this.tex[s]); }
  hasRenderTargetTextures() { return false; }
  isReadyForSubMesh() { return Object.values(this.tex).every((t) => t.isReady()); }
  getCustomCode(type: string): Record<string, string> | null {
    if (type === 'vertex') return { CUSTOM_VERTEX_DEFINITIONS: 'attribute vec4 dwA; attribute vec2 dwB; varying vec4 vDa; varying vec2 vDb;', CUSTOM_VERTEX_MAIN_END: 'vDa=dwA; vDb=dwB;' };
    if (type !== 'fragment') return null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: 'varying vec4 vDa; varying vec2 vDb;\n' + this.samplers.map((s) => `uniform sampler2D ${s};`).join('\n') + COMMON + this.frag,
      CUSTOM_FRAGMENT_MAIN_BEGIN: 'dwAO=1.; dwE=vec3(0.); dwM=0.; dwR=.9; dwN=normalize(vNormalW); if(!gl_FrontFacing) dwN=dwN; dwMain(vPositionW, vEyePosition.xyz);',
      CUSTOM_FRAGMENT_UPDATE_ALBEDO: 'surfaceAlbedo=dwAlb;', CUSTOM_FRAGMENT_UPDATE_METALLICROUGHNESS: 'metallicRoughness=vec2(dwM,dwR);',
      CUSTOM_FRAGMENT_BEFORE_LIGHTS: 'normalW=dwN;', CUSTOM_FRAGMENT_BEFORE_FINALCOLORCOMPOSITION: 'finalEmissive+=dwE; finalAmbient*=dwAO;',
    };
  }
}

const GROUND = /* glsl */ `
vec3 perturb(vec2 n, float k){ return normalize(vec3(n.x*k, 1., n.y*k)); }
void dwMain(vec3 P, vec3 Eye){
  float kind=floor(vDa.x+.5); vec2 q=P.xz; float wet=dwF.y; float dist=distance(P,Eye);
  vec4 n1=texture2D(tNoise,q/71.), n2=texture2D(tNoise,q/13.7), n3=texture2D(tNoise,q*.31); vec3 N=normalize(vNormalW); float up=step(.6,N.y);
  float soak=wet; vec2 bump=vec2(0.);
  if(kind<.5 || kind==3. ){
    vec2 r=mat2(.809,-.588,.588,.809)*q; vec3 a=texture2D(tAsphalt,q/2.1).rgb, b=texture2D(tAsphalt,r/4.7).rgb; vec3 nr=texture2D(tAsphaltNR,q/2.1).rgb;
    float w=smoothstep(.35,.65,n2.r); vec3 c=mix(a,b,w*.6+.2); c*=c; float macro=mix(.78,1.16,n1.r)*mix(.9,1.08,n2.g);
    float crack=texture2D(tCracks,r/12.).r*smoothstep(.52,.72,n1.g); float patchM=smoothstep(.64,.66,texture2D(tNoise,q/39.).r)*.16;
    dwAlb=c*macro*(kind==3.?1.28:1.0)*(1.-patchM); dwAlb*=1.-.55*crack; dwAlb=mix(dwAlb,dwAlb*vec3(1.03,1.,.95),n1.g);
    dwR=clamp(.72+.22*nr.b+.06*(n2.g-.5),0.,1.); bump=(nr.xy*2.-1.)*.8*exp(-dist*.03);
  } else if(kind==1. || kind==2. || kind==7. || kind==8.){
    float s=kind==2.?2.4:1.52; vec2 g=q/s; vec2 f=abs(fract(g)-.5); vec2 fw=fwidth(g)+.004; float joint=max(smoothstep(.5-fw.x*1.1-.002,.5-fw.x*.3,f.x),smoothstep(.5-fw.y*1.1-.002,.5-fw.y*.3,f.y))*clamp(.10/max(fw.x,fw.y),0.,1.);
    float cell=h21(floor(g)); vec3 base=kind==2.?vec3(.40,.385,.36):kind==7.?vec3(.44,.43,.41):kind==8.?vec3(.47,.46,.44):vec3(.43,.42,.395);
    dwAlb=base*mix(.78,1.12,n2.g)*mix(.84,1.1,n1.r)*(1.+(cell-.5)*.10*step(kind,6.)); if(up>.5&&kind<6.5) dwAlb*=1.-.30*joint;
    if(kind==7. && up<.5){ vec3 st=texture2D(tNoise,vec2((q.x+q.y)*.11,P.y*.012)).rgb; dwAlb*=mix(.68,1.05,st.b); }
    dwAlb*=1.-.22*smoothstep(.55,.8,n2.r)*n3.g; dwR=.86; bump=(n3.rg-.5)*.10*exp(-dist*.04);
  } else if(kind==4.){
    vec3 a=texture2D(tGrass,q/3.1).rgb, b=texture2D(tGrass,(mat2(.6,-.8,.8,.6)*q)/9.7).rgb; vec3 c=mix(a,b,.45); c*=c; float dry=smoothstep(.45,.8,n1.r)*.55+smoothstep(.6,.9,n2.r)*.2; dwAlb=mix(vec3(dot(c,vec3(.33))),c,.72)*mix(.75,1.25,n2.g)*1.35; dwAlb=mix(dwAlb,vec3(dot(dwAlb,vec3(.4)))*vec3(1.35,1.18,.62),dry*.6); dwR=.95; bump=(a.rg-.35)*.5*exp(-dist*.03); soak*=.45;
  } else if(kind==5.){ vec3 a=texture2D(tSand,q/2.3).rgb; a*=a; dwAlb=a*mix(.85,1.1,n1.r)*1.15; dwR=.95; bump=(n3.rg-.5)*.4*exp(-dist*.03);
  } else if(kind==6.){ dwAlb=vec3(.03,.26,.34)*mix(.9,1.1,n2.r); dwR=.05; vec2 w1=texture2D(tNoise,q*.18+dwF.x*.02).rg-.5; bump=w1*.16; soak=0.;
  } else { // markings: thermoplastic paint, worn by traffic
    float wear=texture2D(tNoise,q*.23).g*.6+texture2D(tNoise,q*1.7).g*.5; if(wear>.70+.12*smoothstep(20.,90.,dist)) discard; dwAlb=(kind<9.5?vec3(.62,.62,.60):vec3(.60,.40,.055))*mix(.72,1.04,n2.g); dwR=.58; bump=(n3.rg-.5)*.05; }
  // water film, then standing puddles in the low spots of the noise field
  if(up>.5 && kind!=6.){ float low=smoothstep(.46,.62,n2.r*.72+n1.g*.34)*(kind<.5||kind==3.?1.:.35); float pud=low*smoothstep(.25,.85,wet)*(kind==4.||kind==5.?0.:1.);
    dwAlb*=mix(1.,.52,soak*(1.-.3*pud)); dwR=mix(dwR,kind==4.||kind==5.?.6:.20,soak); bump*=1.-.55*soak; dwR=mix(dwR,.035,pud); bump*=1.-pud;
    if(dwF.w>.02 && dist<45.){ vec2 rg=q*2.6; vec2 id=floor(rg); float hh=h21(id); float tt=fract(dwF.x*1.3+hh); vec2 c=fract(rg)-vec2(.3+.4*hh,.3+.4*fract(hh*7.)); float rr=length(c); float ring=sin((rr-tt*.45)*50.)*smoothstep(.05,.0,abs(rr-tt*.45))*(1.-tt); bump+=normalize(c+1e-4)*ring*.35*dwF.w*(.3+pud)*(1.-dist/45.); } }
  if(up>.5) dwN=normalize(N+vec3(bump.x,0.,bump.y)); 
}`;

const FACADE = /* glsl */ `
float box(float x,float a,float b,float w){ return smoothstep(a-w,a+w,x)*(1.-smoothstep(b-w,b+w,x)); }
vec3 wallTint(float s,float st){
  if(st<1.5){ float k=floor(s*9.); return k<1.?vec3(.74,.72,.67):k<2.?vec3(.70,.62,.50):k<3.?vec3(.62,.52,.42):k<4.?vec3(.72,.60,.50):k<5.?vec3(.58,.62,.62):k<6.?vec3(.77,.75,.71):k<7.?vec3(.66,.57,.39):k<8.?vec3(.55,.56,.55):vec3(.70,.66,.58); }
  if(st<3.5){ float k=floor(s*6.); return k<1.?vec3(.78,.77,.74):k<2.?vec3(.73,.70,.64):k<3.?vec3(.66,.66,.65):k<4.?vec3(.80,.79,.77):k<5.?vec3(.64,.58,.50):vec3(.72,.73,.74); }
  float k=floor(s*5.); return k<1.?vec3(.52,.51,.49):k<2.?vec3(.62,.58,.52):k<3.?vec3(.44,.44,.45):k<4.?vec3(.68,.67,.65):vec3(.50,.44,.38); }
void dwMain(vec3 P, vec3 Eye){
  float st=floor(vDa.x+.5), sd=vDa.y, H=vDa.z, fl=floor(vDa.w+.5); vec3 N=normalize(vNormalW); vec2 uv=vDb; vec3 V=normalize(P-Eye); float dist=distance(P,Eye); float night=dwF.z, wet=dwF.y;
  vec4 nA=texture2D(tNoise,vec2(uv.x,uv.y)*.043+sd), nB=texture2D(tNoise,vec2(uv.x*.21,uv.y*.017)+sd*3.); vec4 nC=texture2D(tNoise,P.xz*.06+P.y*.05);
  vec3 wall=wallTint(sd,st); wall*=wall*1.12; wall*=mix(.86,1.08,nA.g); 
  if(fl>.5&&fl<1.5){ float t=fract(sd*7.3); dwAlb=(t<.5?vec3(.42,.41,.39):t<.8?vec3(.56,.55,.52):vec3(.25,.25,.25))*mix(.72,1.12,nC.g)*mix(.8,1.05,nC.r); dwR=.9-.45*wet; dwAlb*=1.-.35*wet; return; }
  if(fl>1.5&&fl<2.5){ dwAlb=mix(vec3(.60,.59,.57),wall,.65)*mix(.82,1.05,nC.g); dwR=.82; return; }
  if(fl>2.5&&fl<3.5){ dwAlb=vec3(.10,.14,.15); dwM=.35; dwR=.06; float ed=smoothstep(.93,.97,fract(uv.y)); dwAlb=mix(dwAlb,vec3(.45),ed); dwM=mix(dwM,.9,ed); dwR=mix(dwR,.35,ed); return; }
  if(fl>3.5&&fl<4.5){ float t=fract(sd*5.7); vec2 g=uv/vec2(.30,.36); float fade=exp(-dist*.02); float row=fract(g.y), col=fract(g.x+floor(g.y)*.5); vec3 c=t<.45?vec3(.36,.155,.085):t<.7?vec3(.30,.28,.26):vec3(.42,.36,.30); c*=.8+.4*h21(floor(vec2(g.x+floor(g.y)*.5,g.y))); dwAlb=c*mix(1.,mix(.62,1.1,row)*mix(.8,1.05,sin(col*3.14159)),fade)*mix(.75,1.1,nC.r); dwR=.85-.35*wet; dwAlb*=1.-.3*wet; return; }
  // ---- walls
  vec2 cs=vec2(3.6,3.2); vec4 w=vec4(.25,.75,.30,.78); float glassy=.0, frameW=.05, prob=1., litP=.30; float v0=0.; vec3 tint=vec3(.30,.36,.38); float recess=.4;
  bool shop=st>.5&&st<5.5&&st!=0.&&uv.y<4.2&&h11(sd*91.)>.25;
  if(st<.5){ cs=vec2(3.5,2.9); w=vec4(.28,.72,.34,.80); prob=.66; litP=.34; }
  else if(st<1.5){ cs=vec2(3.4,3.7); w=vec4(.22,.78,.34,.74); prob=.72; litP=.10; }
  else if(st<2.5){ cs=vec2(3.6,3.1); w=sd>.5?vec4(.14,.86,.30,.80):vec4(.26,.74,.28,.80); litP=.36; }
  else if(st<3.5){ cs=vec2(4.4,3.2); w=vec4(.05,.95,.05,.86); litP=.34; tint=vec3(.24,.32,.35); frameW=.035; }
  else if(st<4.5){ float k=fract(sd*9.); cs=vec2(k<.5?1.5:2.4,3.9); w=vec4(.02,.98,.16,.985); litP=.20; glassy=1.; tint=k<.3?vec3(.20,.34,.40):k<.6?vec3(.28,.34,.36):k<.8?vec3(.18,.26,.36):vec3(.34,.35,.33); frameW=.02; }
  else if(st<5.5){ cs=fract(sd*7.)<.5?vec2(3.2,3.7):vec2(1.8,3.7); w=fract(sd*7.)<.5?vec4(.10,.90,.30,.80):vec4(.22,.78,.12,.86); litP=.18; recess=.7; }
  else { cs=vec2(7.5,3.05); w=vec4(.03,.97,.42,.93); litP=0.; }
  if(shop){ cs=vec2(4.2,4.2); w=vec4(.05,.95,.10,.78); prob=.86; litP=.7; glassy=0.; frameW=.03; tint=vec3(.22,.25,.26); }
  vec2 g=vec2(uv.x,uv.y)/cs; vec2 id=floor(g), f=fract(g); vec2 fw=max(fwidth(g),1e-4); float topBand=step(H-.9,uv.y);
  float rnd=h21(id+floor(sd*977.)), rnd2=h21(id*1.7+floor(sd*431.)); float on=step(rnd2,prob)*(1.-topBand);
  float mW=box(f.x,w.x,w.y,fw.x*.7)*box(f.y,w.z,w.w,fw.y*.7)*on; float cov=(w.y-w.x)*(w.w-w.z)*prob; float far=smoothstep(.35,.9,max(fw.x,fw.y)); mW=mix(mW,cov*(1.-topBand),far);
  // frame and mullion
  float fr=mW*(1.-box(f.x,w.x+frameW*.5,w.y-frameW*.5,fw.x*.7)*box(f.y,w.z+frameW*.7,w.w-frameW*.7,fw.y*.7)); float mull=st<4.5&&st>1.5&&!shop?box(f.x,.49,.51,fw.x*.6)*mW:0.; fr=clamp(max(fr,mull),0.,1.)*(1.-far);
  // rain streaks under openings, grime near the pavement
  float streak=mix(.80,1.04,nB.b)*mix(.92,1.02,nA.r); wall*=streak; wall*=mix(.72,1.,smoothstep(0.,1.6,uv.y+nA.g*.6)); if(st>2.5) wall*=1.-.25*box(f.y,.0,.03,fw.y)*(1.-far);
  float sh=box(f.y,w.w-.09,w.w,.02)*mW*recess*(1.-far);
  if(st>5.5&&!shop){ // open parking decks: dark bays with a ceiling light at night
    dwAlb=mix(wall*.9,vec3(.022),mW); dwR=.9; float lampy=smoothstep(.25,.0,abs(f.x-.5))*smoothstep(.55,.9,f.y); dwE=mW*night*vec3(.55,.60,.55)*(.10+.5*lampy)*(1.-far*.6); return; }
  float gl=mW*(1.-fr);
  vec3 dpx=dFdx(P), dpy=dFdy(P); vec3 T=cross(dpy,N)*dFdx(uv.x)+cross(N,dpx)*dFdy(uv.x); T=normalize(T+1e-6);
  // interior mapping: a small room behind every pane
  vec3 rd=vec3(dot(V,T)/cs.x,V.y/cs.y,max(1e-3,-dot(V,N))/4.2); vec3 p0=vec3(f,0.); vec3 t3=(step(vec3(0.),rd)-p0)/(rd+vec3(1e-5)*sign(rd+1e-9)); float tm=min(min(t3.x,t3.y),t3.z); vec3 hp=p0+rd*tm; float roomFade=(1.-far)*exp(-dist*.006);
  vec3 rc=mix(vec3(.50,.47,.42),vec3(.36,.34,.31),h21(id+7.))*(.55+.5*hp.y); if(tm==t3.y) rc=rd.y>0.?vec3(.62):vec3(.20,.15,.11); rc*=mix(1.,.45,clamp(hp.z,0.,1.)); float furn=step(hp.y,.32)*step(.55,h21(id+floor(hp.xz*4.)))*step(.3,hp.z); rc=mix(rc,vec3(.10,.09,.09),furn*.7);
  float blind=step(.45,rnd)*step(1.-fract(rnd*13.)*.85,(f.y-w.z)/(w.w-w.z)); rc=mix(rc,vec3(.55,.53,.49),blind*.8); rc=mix(vec3(.22,.21,.19),rc,roomFade);
  float lit=step(rnd,litP); float hourly=step(fract(rnd*37.),.85); lit*=hourly; vec3 lampC=mix(vec3(1.,.70,.40),vec3(.95,.92,.82),step(.62,fract(rnd*17.))); if(st>3.5) lampC=vec3(.92,.94,.90);
  dwAlb=mix(wall,tint,gl); dwM=mix(0.,mix(.42,.72,glassy),gl); dwR=mix(.88-.2*wet,mix(.055,.035,glassy),gl);
  dwAlb=mix(dwAlb,st>3.5?vec3(.20,.20,.21):vec3(.42,.42,.41),fr); dwM=mix(dwM,.55,fr*step(1.5,st)); dwR=mix(dwR,.42,fr);
  if(glassy>.5){ float sp=(1.-smoothstep(w.z-fw.y,w.z+fw.y,f.y))*(1.-far)*(1.-topBand); dwAlb=mix(dwAlb,tint*.75,sp); dwM=mix(dwM,.6,sp); dwR=mix(dwR,.12,sp); }
  dwAlb*=1.-.75*sh; dwAO=1.-.6*sh;
  float day=1.-night; dwE=gl*rc*(day*.10*(1.-glassy*.6)+night*(lit*lampC*mix(1.15,.8,glassy)+.004)); if(shop) dwE*=1.35;
  // every pane sits a hair off plane: that is what breaks up real reflections
  float amp=gl*(1.-far*.7); vec3 tl=(h21(id+3.)-.5)*T+(h21(id+5.)-.5)*vec3(0.,1.,0.); vec3 wob=(texture2D(tNoise,uv*.09+sd).r-.5)*T+(texture2D(tNoise,uv*.09+sd+.37).r-.5)*vec3(0.,1.,0.); dwN=normalize(N+amp*(tl*.022+wob*.030)); 
}`;

export interface WorldMaterials { ground: PBRMaterial; marks: PBRMaterial; facade: PBRMaterial; textures: Record<string, Texture> }
export function createWorldMaterials(scene: Scene, aniso: number): WorldMaterials {
  const load = (f: string, linear = false) => { const t = new Texture(assetUrl('assets/textures/' + f), scene, { invertY: false, gammaSpace: !linear }); t.anisotropicFilteringLevel = aniso; return t; };
  const textures = { asphalt: load('asphalt.jpg', true), nr: load('asphalt_nr.webp', true), cracks: load('cracks.webp', true), grass: load('grass.jpg', true), sand: load('sand.jpg', true), noise: load('noise.png', true) };
  const base = (n: string) => { const m = new PBRMaterial(n, scene); m.metallic = 0; m.roughness = 0.9; m.albedoColor = Color3.White(); m.maxSimultaneousLights = 4; m.useHorizonOcclusion = false; m.enableSpecularAntiAliasing = true; m.sideOrientation = 1 - (m.sideOrientation as number); return m; };
  const gs = ['tAsphalt', 'tAsphaltNR', 'tCracks', 'tGrass', 'tSand', 'tNoise']; const bindG = (p: WorldPlugin) => { p.tex = { tAsphalt: textures.asphalt, tAsphaltNR: textures.nr, tCracks: textures.cracks, tGrass: textures.grass, tSand: textures.sand, tNoise: textures.noise }; };
  const ground = base('ground'); bindG(new WorldPlugin(ground, 'ground', GROUND, gs));
  const marks = base('marks'); bindG(new WorldPlugin(marks, 'ground', GROUND, gs)); marks.zOffset = -1.5; marks.zOffsetUnits = -2;
  const facade = base('facade'); facade.backFaceCulling = false; const fp = new WorldPlugin(facade, 'facade', FACADE, ['tNoise']); fp.tex = { tNoise: textures.noise };
  return { ground, marks, facade, textures };
}
