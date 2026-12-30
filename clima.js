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
/* chuva: gotas com textura, respingos no chão e raios */
const canvas=(w,h,fn)=>{const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'));return new THREE.CanvasTexture(c)};
const dropTex=canvas(16,128,g=>{const l=g.createLinearGradient(0,0,0,128);l.addColorStop(0,'rgba(170,205,255,0)');l.addColorStop(.85,'rgba(205,230,255,.9)');l.addColorStop(1,'rgba(255,255,255,1)');
 g.fillStyle=l;g.beginPath();g.moveTo(8,0);g.lineTo(12,118);g.arc(8,118,4,0,Math.PI);g.fill()});
const ringTex=canvas(64,64,g=>{g.strokeStyle='#dceeff';g.lineWidth=4;g.beginPath();g.arc(32,32,26,0,7);g.stroke()});
const mat=(map,o)=>new THREE.MeshBasicMaterial(Object.assign({map,transparent:true,depthWrite:false,side:THREE.DoubleSide},o));
const N=900,drops=Array.from({length:N},()=>[rnd(-18,18),rnd(-8,14),rnd(-18,18),rnd(.6,1.3)]);
const rg=geo(N*4),uv=new Float32Array(N*8),ix=[];
for(let i=0;i<N;i++){uv.set([0,0,1,0,1,1,0,1],i*8);const q=i*4;ix.push(q,q+1,q+2,q,q+2,q+3)}
rg.setAttribute('uv',new THREE.BufferAttribute(uv,2));rg.setIndex(ix);
const rain=add(new THREE.Mesh(rg,mat(dropTex,{fog:false})));
const plane=new THREE.PlaneGeometry(1,1);
const splash=Array.from({length:50},()=>{const m=add(new THREE.Mesh(plane,mat(ringTex)));m.rotation.x=-Math.PI/2;return{m,a:rnd(0,1)}});
let ground=0;const setG=P.setGround;P.setGround=y=>{ground=y;setG(y)};
/* raio no estilo do minigame: núcleo + halo, tremeluz, anel no chão, luz e trovão atrasado */
const glow=(c,o)=>new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:o,blending:THREE.AdditiveBlending,depthWrite:false,fog:false});
const cyl=new THREE.CylinderGeometry(1,1,1,5,1,true),core=glow(0xeaf4ff,1),halo=glow(0x6fb6ff,.22);
const segs=Array.from({length:28},(_,i)=>add(new THREE.Mesh(cyl,i%2?halo:core)));
const ring=add(new THREE.Mesh(new THREE.RingGeometry(.85,1,40),glow(0xbfe6ff,0)));ring.rotation.x=-Math.PI/2;
const light=new THREE.PointLight(0xb4d4ff,0,70,1.2);O.scene.add(light);
const V=new THREE.Vector3(),Y=new THREE.Vector3(0,1,0);let bolt=null,ac=null;
const audio=()=>{if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(C)ac=new C()}if(ac&&ac.state==='suspended')ac.resume()};
addEventListener('pointerdown',audio);addEventListener('keydown',audio);
function trovao(d){
 const vol=(O.S&&O.S.vol!==undefined?Math.min(1,O.S.vol/100):.7)*(1-.6*d/70);if(!ac||ac.state!=='running'||vol<=0)return;
 const dur=1.2+d*.035,n=ac.createBuffer(1,ac.sampleRate*dur|0,ac.sampleRate),a=n.getChannelData(0);for(let i=0;i<a.length;i++)a[i]=Math.random()*2-1;
 const s=ac.createBufferSource(),f=ac.createBiquadFilter(),g=ac.createGain(),now=ac.currentTime;s.buffer=n;f.type='lowpass';
 f.frequency.setValueAtTime(d<20?2500:400,now);f.frequency.exponentialRampToValueAtTime(70,now+dur);
 g.gain.setValueAtTime(vol,now);g.gain.exponentialRampToValueAtTime(.001,now+dur);s.connect(f);f.connect(g);g.connect(ac.destination);s.start()}
function cai(cam,at){
 const r=Math.random(),d=at?at.d:r<.14?rnd(8,14):r<.5?rnd(15,32):rnd(38,70),a=rnd(0,6.3);
 bolt={t:0,d,x:at?at.x:cam.x+Math.cos(a)*d,y:at?at.y:ground,z:at?at.z:cam.z+Math.sin(a)*d,dbl:!at&&Math.random()<.3,pt:0};
 setTimeout(()=>trovao(d),Math.min(1400,60+d*14))}
function forma(b){
 let A=[b.x+rnd(-4,4),b.y+38,b.z+rnd(-4,4)];const top=A;
 for(let i=0;i<14;i++){const u=(i+1)/14,j=Math.sin(Math.PI*u)*2.6,B=[top[0]+(b.x-top[0])*u+rnd(-j,j),top[1]+(b.y-top[1])*u,top[2]+(b.z-top[2])*u+rnd(-j,j)];
  V.set(B[0]-A[0],B[1]-A[1],B[2]-A[2]);const L=V.length()||.001;V.divideScalar(L);
  for(let k=0;k<2;k++){const m=segs[i*2+k],w=.1*(1+b.d/25)*(k?4:1);m.position.set((A[0]+B[0])/2,(A[1]+B[1])/2,(A[2]+B[2])/2);m.scale.set(w,L,w);m.quaternion.setFromUnitVectors(Y,V)}
  A=B}}
function raio(dt,cam,wet){
 next-=dt;if(wet>.4&&next<0&&!bolt){cai(cam);next=rnd(6,16)}
 let on=false;
 if(bolt){const b=bolt;b.t+=dt;const o=b.t<.1?1:Math.max(0,1-(b.t-.1)/.4);on=b.t<.5;
  if(on){b.pt-=dt;if(b.pt<=0){b.pt=.05;forma(b)}}
  core.opacity=o;halo.opacity=.22*o;flash=o*(b.d<15?1:b.d<34?.6:.3)*(Math.random()<.8?1:.45);
  light.position.set(b.x,b.y+4,b.z);light.intensity=flash*(b.d<34?14:6);
  ring.position.set(b.x,b.y+.06,b.z);ring.scale.setScalar(.4+b.t*8);ring.material.opacity=b.d<34?Math.max(0,.9*(1-b.t/.6)):0;ring.visible=b.t<.6;
  if(b.t>=.7){bolt=null;if(b.dbl)cai(cam,b)}}
 else{flash=0;light.intensity=0;ring.visible=false}
 for(const m of segs)m.visible=on}
/* tempestade de areia: nuvens pintadas + arbustos secos rolando, por cima do efeito do jogo */
const puff=canvas(128,128,g=>{for(const[c,s]of[['#b9793f',1],['#dda45c',.75],['#f4cc86',.45]])for(let i=0;i<9;i++){g.fillStyle=c;g.beginPath();g.arc(64+rnd(-30,30)*s-(1-s)*14,64+rnd(-16,16)*s-(1-s)*14,rnd(10,24)*s,0,7);g.fill()}});
const dust=Array.from({length:36},()=>{const m=add(new THREE.Sprite(new THREE.SpriteMaterial({map:puff,transparent:true,depthWrite:false})));const s=rnd(3,8);m.scale.set(s*1.6,s,1);return{m,p:[rnd(-30,30),rnd(0,5),rnd(-30,30)],v:rnd(8,15)}});
const twig=new THREE.MeshBasicMaterial({color:0x8a5a2c,wireframe:true});
const weeds=Array.from({length:7},()=>{const m=add(new THREE.Mesh(new THREE.IcosahedronGeometry(rnd(.3,.6),1),twig));return{m,x:rnd(-25,25),z:rnd(-25,25),v:rnd(5,9)}});
function areia(dt,cam){
 const k=O.sand?O.sand.k:0,wrap=v=>(((v+30)%60)+60)%60-30;
 for(const d of dust){d.m.visible=k>.05;if(!d.m.visible)continue;d.p[0]=wrap(d.p[0]+d.v*dt);d.m.position.set(cam.x+d.p[0],ground+d.p[1],cam.z+d.p[2]);
  d.m.material.opacity=.4*k*Math.min(1,Math.hypot(d.p[0],d.p[2])/10)}
 for(const w of weeds){w.m.visible=k>.2;w.x=wrap(w.x+w.v*dt);w.m.position.set(cam.x+w.x,ground+.45+Math.abs(Math.sin(t*3+w.z))*.5,cam.z+w.z);w.m.rotation.z-=dt*w.v*2}}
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
 raio(dt,cam,wet);areia(dt,cam);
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
 const e=O.cam.matrixWorld.elements,rx=e[0]*.035,rz=e[2]*.035;
 if(rain.visible){rain.material.opacity=.8*wet;const a=rg.attributes.position.array,w=storm*.25;
  drops.forEach((d,i)=>{d[1]-=dt*22*d[3];if(d[1]<-8)d[1]+=22;const x=cam.x+d[0],y=cam.y+d[1],z=cam.z+d[2],h=d[3]*.9;
   a.set([x-rx,y,z-rz,x+rx,y,z+rz,x+rx+w,y+h,z+rz,x-rx+w,y+h,z-rz],i*12)});
  rg.attributes.position.needsUpdate=true}
 for(const q of splash){q.m.visible=rain.visible;q.a+=dt*2.5;if(q.a>=1){q.a=0;q.m.position.set(cam.x+rnd(-9,9),ground+.04,cam.z+rnd(-9,9))}
  q.m.scale.set(.08+q.a*.4,.08+q.a*.4,1);q.m.material.opacity=(1-q.a)*wet}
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
