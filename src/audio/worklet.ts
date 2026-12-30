// Runs inside the AudioWorklet: a physically flavoured engine. Each cylinder fires a pressure pulse at the right crank
// angle; the pulses ring through an exhaust pipe (a damped delay line) with intake and mechanical noise on top.
export const WORKLET = /* js */ `
class Eng extends AudioWorkletProcessor {
  constructor(o){ super(); const c=o.processorOptions; this.c=c; this.ph=0; this.rpm=c.idle||800; this.thr=0; this.on=1; this.tr=c.idle||800; this.tt=0; this.n=new Float32Array(4096); this.m=new Float32Array(4096); this.i=0; this.lp=0; this.lp2=0; this.hp=0; this.hx=0; this.nz=0; this.pop=0; this.w=0; this.w2=0; this.seed=1; this.turbo=0; this.tp=0; this.dc=0; this.boost=0;
    this.port.onmessage=e=>{ const d=e.data; if(d.rpm!==undefined){ this.tr=d.rpm; this.tt=d.thr; this.on=d.on; this.boost=d.boost||0; } if(d.pop) this.pop=1; }; }
  r(){ this.seed=(this.seed*16807)%2147483647; return this.seed/1073741823.5-1; }
  process(_,out){ const o=out[0][0], c=this.c, sr=sampleRate, N=c.cyl; if(!o) return true;
    if(N===0){ // electric drive: motor orders plus inverter whine
      for(let k=0;k<o.length;k++){ this.rpm+=(this.tr-this.rpm)*.0006; this.thr+=(this.tt-this.thr)*.0006; const f=this.rpm/60; this.ph+=f/sr; this.w+=(f*8.2)/sr; this.w2+=(900+f*22)/sr; const l=Math.min(1,this.rpm/2500); o[k]=(Math.sin(6.2832*this.w)*.05+Math.sin(6.2832*this.w*2.02)*.022+Math.sin(6.2832*this.w2)*.010*this.thr)*l*(.25+.75*Math.abs(this.thr))*this.on; } return true; }
    const off=c.off, bank=c.bank, D1=Math.floor(sr*c.pipe), D2=Math.floor(sr*c.pipe*1.37);
    for(let k=0;k<o.length;k++){ this.rpm+=(this.tr-this.rpm)*.0022; this.thr+=(this.tt-this.thr)*.0016; const cyc=this.rpm/120/sr; this.ph+=cyc; if(this.ph>=1) this.ph-=1; let a=0,b=0; const width=.055+.03*this.rpm/c.red; const amp=(.16+.84*this.thr);
      for(let j=0;j<N;j++){ let d=this.ph-off[j]; if(d<0) d+=1; if(d<width*3){ const x=d/width; const v=(x<.18?x/.18:Math.exp(-(x-.18)*2.4))*(1-.55*x*.33)*c.lv[j]; if(bank[j]) b+=v; else a+=v; } }
      const n=this.r(); this.nz+=(n-this.nz)*(.10+.35*this.rpm/c.red); if(this.pop>0){ this.pop*=.9992; if(this.pop<.002) this.pop=0; }
      const grit=1+this.nz*(.35+.5*this.thr); let xa=a*amp*grit+this.pop*n*.7*(a>.3?1:.2), xb=b*amp*grit; const i=this.i; const ra=this.n[(i-D1+4096)&4095], rb=this.m[(i-D2+4096)&4095]; this.lp+=(ra-this.lp)*c.damp; this.lp2+=(rb-this.lp2)*c.damp; this.n[i]=xa-this.lp*c.fb; this.m[i]=xb-this.lp2*c.fb; this.i=(i+1)&4095; let y=(this.n[i]+this.m[i])*.5; this.dc+=(y-this.dc)*.003; y-=this.dc; this.hx+=(y-this.hx)*(.06+.30*this.thr+.35*this.rpm/c.red)*c.bright; y=this.hx; const mech=n*.010*(this.rpm/c.red); const intake=this.nz*.09*this.thr*(this.rpm/c.red);
      if(c.turbo){ this.turbo+=((this.boost*this.thr)-this.turbo)*.00006; this.tp+=(2600+7200*this.turbo)/sr; y+=Math.sin(6.2832*this.tp)*.012*this.turbo+n*.02*this.turbo; }
      y=Math.tanh(y*2.1)*.55+mech+intake; o[k]=y*this.on; }
    return true; } }
registerProcessor('dw-engine',Eng);`;
type P = { cyl: number; off: number[]; bank: number[]; lv: number[]; pipe: number; fb: number; damp: number; bright: number; turbo: boolean };
const even = (n: number) => Array.from({ length: n }, (_, i) => i / n); const lv = (n: number, s: number) => Array.from({ length: n }, (_, i) => 1 - s * (Math.abs(Math.sin(i * 12.9 + 1)) % 1));
export const VOICE: Record<string, P> = {
  i4: { cyl: 4, off: even(4), bank: [0, 0, 0, 0], lv: lv(4, 0.22), pipe: 0.0061, fb: 0.55, damp: 0.42, bright: 0.9, turbo: false }, i4h: { cyl: 4, off: even(4), bank: [0, 0, 0, 0], lv: lv(4, 0.12), pipe: 0.0074, fb: 0.4, damp: 0.25, bright: 0.45, turbo: false },
  v6: { cyl: 6, off: even(6), bank: [0, 1, 0, 1, 0, 1], lv: lv(6, 0.15), pipe: 0.0052, fb: 0.6, damp: 0.5, bright: 1.0, turbo: false }, v6t: { cyl: 6, off: even(6), bank: [0, 1, 0, 1, 0, 1], lv: lv(6, 0.18), pipe: 0.0078, fb: 0.55, damp: 0.3, bright: 0.6, turbo: true }, f6: { cyl: 6, off: even(6), bank: [0, 1, 0, 1, 0, 1], lv: lv(6, 0.3), pipe: 0.0058, fb: 0.62, damp: 0.42, bright: 0.85, turbo: true }, i6t: { cyl: 6, off: even(6), bank: [0, 0, 0, 0, 0, 0], lv: lv(6, 0.14), pipe: 0.0066, fb: 0.66, damp: 0.5, bright: 0.95, turbo: true },
  v8: { cyl: 8, off: even(8), bank: [0, 1, 1, 0, 1, 0, 0, 1], lv: lv(8, 0.34), pipe: 0.0089, fb: 0.62, damp: 0.34, bright: 0.72, turbo: false }, v8f: { cyl: 8, off: even(8), bank: [0, 1, 0, 1, 0, 1, 0, 1], lv: lv(8, 0.12), pipe: 0.0036, fb: 0.68, damp: 0.62, bright: 1.25, turbo: false }, ev: { cyl: 0, off: [], bank: [], lv: [], pipe: 0.005, fb: 0, damp: 0, bright: 1, turbo: false } };
