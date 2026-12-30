/* Eventos climáticos sobre o ciclo de dia e noite do jogo. Carregar depois de postprocess.js.
   O evento vem do relógio, então jogadores com o relógio certo veem o mesmo clima.
   Teste no console: OWM.clima.forcar('tempestade')  |  OWM.clima.forcar(null) volta ao automático. */
(()=>{
const O=window.OWM,P=O&&O.post;if(!P||!window.THREE)return;
const DUR=150,FADE=15;   // segundos por evento e de transição
const EV={limpo:['Tempo limpo'],chuva:['Começou a chover'],tempestade:['Tempestade chegando'],neblina:['Neblina densa'],
 sangue:['Lua de sangue'],estrelas:['Chuva de estrelas']};
let forced=null,cur='limpo',k=0,flash=0,next=4,t=0;
function sorteio(slot){let h=Math.imul(slot^0x5bd1e995,2654435761)>>>0;h^=h>>>15;return(h%100)}
function auto(){
 const r=sorteio(Math.floor(Date.now()/1000/DUR)),noite=P.getNightFactor()>.6;
 if(noite&&r<12)return'sangue';if(noite&&r<28)return'estrelas';
 return r<50?'limpo':r<70?'chuva':r<80?'tempestade':r<92?'neblina':'limpo'}

const add=o=>{o.frustumCulled=false;o.visible=false;O.scene.add(o);return o};
function geo(n){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));return g}
const rnd=(a,b)=>a+Math.random()*(b-a);
/* chuva: riscos ao redor da câmera */
const N=900,drops=Array.from({length:N},()=>[rnd(-18,18),rnd(-8,14),rnd(-18,18)]);
const rain=add(new THREE.LineSegments(geo(N*2),new THREE.LineBasicMaterial({color:0xaecbe8,transparent:true,opacity:0,depthWrite:false,fog:false})));
/* vaga-lumes nas noites calmas */
const F=60,flies=Array.from({length:F},()=>[rnd(-14,14),rnd(-1.2,1.2),rnd(-14,14),rnd(0,6.3)]);
const fire=add(new THREE.Points(geo(F),new THREE.PointsMaterial({color:0xd8ff7a,size:.09,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending})));
/* estrelas cadentes */
const S=14,stars=Array.from({length:S},()=>({life:rnd(0,2)}));
const shoot=add(new THREE.LineSegments(geo(S*2),new THREE.LineBasicMaterial({color:0xfff3c4,transparent:true,depthWrite:false,fog:false,blending:THREE.AdditiveBlending})));
let moon0=null;const red=new THREE.Color(3,.25,.18),grey=new THREE.Color(.22,.25,.3);

function tick(dt){
 t+=dt;const want=forced||auto(),left=DUR-(Date.now()/1000)%DUR;
 /* troca só depois que o evento atual sumiu */
 const out=want!==cur||(!forced&&left<FADE);
 k=Math.max(0,Math.min(1,k+(out?-1:1)*dt/FADE));
 if(want!==cur&&k===0){cur=want;if(cur!=='limpo'&&O.toast)O.toast(EV[cur][0])}
 const is=n=>cur===n?k:0,storm=is('tempestade'),wet=Math.max(is('chuva')*.7,storm),fog=is('neblina'),blood=is('sangue'),night=P.getNightFactor();
 const cam=O.cam.position,sky=P.skyDome.material.uniforms,dim=1-.45*wet-.2*fog;
 /* raio */
 next-=dt;if(storm>.5&&next<0){flash=1;next=rnd(5,14)}flash=Math.max(0,flash-dt*4);
 P.sunLight.intensity*=dim*(1-.5*storm);P.hemi.intensity=P.hemi.intensity*(1-.2*wet)+flash*1.6;
 for(const c of[sky.topColor.value,sky.bottomColor.value]){
  if(wet||fog)c.lerp(grey,Math.max(wet*.65,fog*.5)*(1-night*.8));
  if(blood)c.lerp(red,blood*.05);
  c.multiplyScalar(1+flash*1.5)}
 const f=O.scene.fog;
 if(f){f.color.lerp(grey,Math.max(wet,fog)*.4*(1-night*.8));
  if(!P.hasVolFog()){if(f.userData0===undefined)f.userData0=[f.near,f.far];
   const q=1-Math.max(fog*.7,wet*.35);f.near=f.userData0[0]*q;f.far=f.userData0[1]*q}}
 const m=P.moonMesh.material;if(m.color){if(!moon0)moon0=m.color.clone();m.color.copy(moon0).lerp(red,blood)}
 if(blood)P.hemi.color.lerp(red,blood*.12);else P.hemi.color.setHex(0xdcecff);

 rain.visible=wet>.01;
 if(rain.visible){rain.material.opacity=.5*wet;const a=rain.geometry.attributes.position.array;
  drops.forEach((d,i)=>{d[1]-=dt*24;if(d[1]<-8)d[1]+=22;const x=cam.x+d[0],y=cam.y+d[1],z=cam.z+d[2];a.set([x,y,z,x+storm*.18,y+.7,z],i*6)});
  rain.geometry.attributes.position.needsUpdate=true}
 const calm=night*(1-wet);fire.visible=calm>.3;
 if(fire.visible){fire.material.opacity=calm*(.6+.4*Math.sin(t*3));const a=fire.geometry.attributes.position.array;
  flies.forEach((d,i)=>{ /* presos ao mundo, reaparecem perto */
   const wrap=(v,c)=>c+((((v-c+14)%28)+28)%28)-14;
   a.set([wrap(d[0]+Math.sin(t*.5+d[3]),cam.x),cam.y-.4+d[1]+Math.sin(t+d[3])*.3,wrap(d[2]+Math.cos(t*.4+d[3]),cam.z)],i*3)});
  fire.geometry.attributes.position.needsUpdate=true}
 const sh=is('estrelas')*night;shoot.visible=sh>.05;
 if(shoot.visible){shoot.material.opacity=sh;const a=shoot.geometry.attributes.position.array;
  stars.forEach((s,i)=>{s.life-=dt;if(s.life<0){s.life=rnd(.6,2);const g=rnd(0,6.3);s.p=[Math.cos(g)*90,rnd(35,80),Math.sin(g)*90]}
   if(!s.p)return;s.p[0]+=dt*35;s.p[1]-=dt*22;const x=cam.x+s.p[0],y=cam.y+s.p[1],z=cam.z+s.p[2];a.set([x,y,z,x-5,y+3.2,z],i*6)});
  shoot.geometry.attributes.position.needsUpdate=true}
}
const update=P.update;P.update=dt=>{update(dt);tick(dt||.016)};
O.clima={forcar:n=>{forced=n&&EV[n]?n:null},get atual(){return cur}};
})();
