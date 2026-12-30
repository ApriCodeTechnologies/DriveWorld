// Stop, reverse, drive off again, in every car; no state may ever become non-finite.
import fs from 'node:fs'; import { Vehicle, FIXED_DT } from '../src/physics/vehicle.ts';
const flat={sample:(_x:any,_z:any,_y:any,o:any)=>{o.h=0;o.nx=0;o.ny=1;o.nz=0;o.type=1;}}; let bad=0;
for(const s of JSON.parse(fs.readFileSync('public/data/vehicles.json','utf8'))){const v=new Vehicle(s); v.place(0,0,0,0); const go=(t:number,c:any)=>{for(let i=0;i<t*300;i++){v.step(FIXED_DT,{throttle:0,brake:0,steer:0,handbrake:0,...c},flat); if(!v.pos.every(isFinite)){console.log('NaN',s.id);bad++;return;}}};
 go(4,{throttle:1}); go(6,{brake:1}); const stop=v.vLong; v.setReverse(true); go(4,{throttle:.55}); const rev=v.vLong*3.6; go(4,{brake:1}); v.setReverse(false); go(3,{throttle:1}); const f=v.vLong*3.6; go(3,{throttle:1,steer:1}); go(3,{handbrake:1,steer:-1}); const ok=Math.abs(stop)<.1&&rev<-8&&rev>-75&&f>20; if(!ok)bad++; console.log(ok?'ok ':'BAD',s.id.padEnd(11),'stop',stop.toFixed(2),'reverse',rev.toFixed(1),'forward',f.toFixed(1),'gear',v.gear,'clutch',v.clutch.toFixed(2),'rpm',v.rpm.toFixed(0));}
process.exitCode=bad?1:0;
