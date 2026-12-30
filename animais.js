/* Animais pacíficos da floresta: vaca, ovelha e porco. Carregar antes de game.js. */
(()=>{
const O=window.OWM=window.OWM||{};
/* ── Design low/medium poly: malhas facetadas, cor por face; frente = +z ── */
const W='#f4efe6',K='#2e2928',PK='#f2a3ab',PK2='#d97483',SK='#4d423f',HO='#e8d3a0';
const sub=(a,b)=>a.map((v,i)=>v-b[i]),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],unit=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
const hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
function modelo(){
 const G={};
 /* casca ao longo de pontos [x,y,z,largura,altura]; cor pode ser função do centro da face */
 function loft(grupo,pts,cor,n=10,ruido=0){
  const M=G[grupo]||(G[grupo]={pos:[],col:[]});
  const rings=pts.map((p,j)=>{const a=pts[Math.max(0,j-1)],b=pts[Math.min(pts.length-1,j+1)],d=unit(sub(b.slice(0,3),a.slice(0,3)));
   const u=unit(cross(Math.abs(d[1])>.8?[0,0,1]:[0,1,0],d)),v=cross(d,u);
   return Array.from({length:n},(_,k)=>{const t=(k+.5)/n*Math.PI*2,q=1+ruido*Math.sin(k*7.3+j*4.1),c=Math.cos(t)*p[3]*q,s=Math.sin(t)*p[4]*q;return[0,1,2].map(e=>p[e]+u[e]*c+v[e]*s)})});
  const tri=(A,B,C,dentro)=>{const m=[0,1,2].map(e=>(A[e]+B[e]+C[e])/3);if(dot(cross(sub(B,A),sub(C,A)),sub(m,dentro))<0)[B,C]=[C,B];
   const rgb=hex(typeof cor==='function'?cor(m):cor);for(const v of[A,B,C]){M.pos.push(...v);M.col.push(...rgb)}};
  for(let j=0;j<pts.length-1;j++){const c=[0,1,2].map(e=>(pts[j][e]+pts[j+1][e])/2);
   for(let k=0;k<n;k++){const l=(k+1)%n;tri(rings[j][k],rings[j][l],rings[j+1][k],c);tri(rings[j][l],rings[j+1][l],rings[j+1][k],c)}}
  for(const[j,i]of[[0,1],[pts.length-1,pts.length-2]])for(let k=0;k<n;k++)tri(rings[j][k],rings[j][(k+1)%n],pts[j].slice(0,3),pts[i].slice(0,3))
 }
 const gema=(g,x,y,z,r,cor)=>loft(g,[[x,y-r,z,r*.35,r*.35],[x,y-r*.4,z,r,r],[x,y+r*.4,z,r,r],[x,y+r,z,r*.35,r*.35]],cor,7);
 const olhos=(x,y,z)=>{for(const s of[-1,1]){gema('h',s*x,y,z,.07,W);gema('h',s*(x+.025),y,z+.05,.04,K);gema('h',s*(x+.02),y+.025,z+.09,.013,W)}};
 const pernas=(x,z,h,r,cor,casco)=>[[1,1],[-1,1],[1,-1],[-1,-1]].forEach(([a,b],i)=>{const X=a*x,Z=b*z,y=h*.45;
  loft('p'+i,[[X,h,Z,r*1.5,r*1.6],[X,h*.66,Z,r*1.1,r*1.15],[X,y-.04,Z-b*.02,r*.72,r*.78]],cor,8);
  loft('j'+i,[[X,y+.04,Z-b*.02,r*.76,r*.82],[X,.14,Z,r*.78,r*.83]],cor,8);
  loft('j'+i,[[X,.16,Z+.01,r*.85,r*.9],[X,0,Z+.035,r*1.15,r*1.25]],casco,8);
  G['p'+i].piv=[X,h*.9,Z];G['j'+i].piv=[X,y,Z-b*.02]});
 return{G,loft,gema,olhos,pernas}
}
function vaca(){const m=modelo(),{loft,olhos,pernas}=m;
 const manchas=[[.5,1.3,-.2,.38],[-.5,1,.3,.36],[.15,1.6,.3,.3],[-.3,1.45,-.6,.34],[.3,.85,.6,.22]];
 const pelo=p=>manchas.some(([x,y,z,r])=>Math.hypot(p[0]-x,p[1]-y,p[2]-z)<r)?K:W;
 loft('',[[0,1.14,-.86,.22,.24],[0,1.12,-.7,.43,.42],[0,1.05,-.3,.5,.48],[0,1.04,.15,.49,.47],[0,1.13,.52,.46,.48],[0,1.2,.74,.3,.36]],pelo,14);
 loft('',[[0,1.15,.55,.3,.34],[0,1.42,.86,.2,.22]],pelo,10);
 loft('',[[0,.72,-.45,.1,.07],[0,.56,-.3,.23,.15],[0,.68,-.08,.14,.1]],PK,10);
 loft('h',[[0,1.47,.74,.2,.21],[0,1.52,.92,.3,.28],[0,1.49,1.14,.25,.25],[0,1.38,1.28,.2,.18]],p=>p[0]>.08&&p[1]>1.46?K:W,12);
 loft('h',[[0,1.34,1.22,.22,.16],[0,1.31,1.37,.25,.17],[0,1.31,1.46,.19,.12]],PK,12);
 for(const s of[-1,1]){m.gema('h',s*.09,1.33,1.47,.035,PK2);
  loft('h',[[s*.24,1.63,.95,.07,.05],[s*.42,1.66,.93,.12,.045],[s*.58,1.6,.92,.015,.015]],s>0?K:W,8);
  loft('h',[[s*.16,1.74,.96,.065,.065],[s*.25,1.89,.95,.045,.045],[s*.22,2.01,.98,.008,.008]],HO,7)}
 olhos(.215,1.56,1.17);
 loft('t',[[0,1.34,-.84,.05,.05],[0,1.05,-.98,.035,.035],[0,.7,-.97,.03,.03]],W,6);
 loft('t',[[0,.74,-.97,.03,.03],[0,.6,-.97,.09,.09],[0,.42,-.95,.01,.01]],K,7);
 m.G.t.piv=[0,1.34,-.84];pernas(.29,.5,.95,.11,pelo,K);return m.G}
function ovelha(){const m=modelo(),{loft,olhos,pernas}=m;
 const la=p=>Math.sin(p[0]*23+p[1]*31+p[2]*17)>.4?'#e4dccd':W;
 loft('',[[0,.9,-.68,.18,.18],[0,.92,-.54,.42,.38],[0,.88,-.32,.45,.42],[0,.94,-.1,.51,.46],[0,.89,.12,.46,.43],[0,.95,.34,.48,.44],[0,.97,.53,.34,.34],[0,.99,.64,.14,.16]],la,14,.09);
 loft('h',[[0,1.14,.56,.14,.15],[0,1.16,.74,.21,.22],[0,1.07,.9,.17,.18],[0,.98,1.02,.1,.09]],SK,10);
 loft('h',[[0,1.3,.56,.1,.07],[0,1.39,.7,.22,.13],[0,1.34,.86,.11,.06]],la,10,.14);
 m.gema('h',0,1,1.05,.038,PK2);
 for(const s of[-1,1])loft('h',[[s*.17,1.19,.7,.05,.04],[s*.32,1.14,.69,.095,.035],[s*.45,1.07,.68,.012,.012]],SK,8);
 olhos(.15,1.16,.87);
 loft('t',[[0,.98,-.64,.09,.09],[0,.92,-.78,.13,.13],[0,.82,-.82,.03,.03]],W,8,.1);
 m.G.t.piv=[0,.98,-.64];pernas(.23,.33,.66,.075,SK,K);return m.G}
function porco(){const m=modelo(),{loft,olhos,pernas}=m;
 const pele=p=>p[1]<.46?'#f7bcc0':PK;
 loft('',[[0,.72,-.68,.17,.18],[0,.72,-.54,.4,.38],[0,.68,-.2,.48,.44],[0,.68,.2,.46,.43],[0,.73,.48,.36,.35],[0,.76,.62,.2,.22]],pele,14);
 loft('h',[[0,.8,.5,.26,.26],[0,.83,.7,.34,.31],[0,.77,.9,.25,.23],[0,.71,1,.14,.12]],PK,12);
 loft('h',[[0,.7,.95,.14,.11],[0,.7,1.1,.18,.14],[0,.7,1.13,.14,.11]],PK2,10);
 for(const s of[-1,1]){m.gema('h',s*.065,.7,1.13,.032,K);
  loft('h',[[s*.2,1.04,.68,.11,.06],[s*.3,1.2,.71,.075,.035],[s*.34,1.25,.84,.008,.008]],PK2,8)}
 olhos(.19,.91,.91);
 loft('t',Array.from({length:12},(_,i)=>{const a=i*.8,r=.09-i*.004;return[Math.sin(a)*r,.82+Math.cos(a)*r-.08,-.68-i*.022,.028-i*.0017,.028-i*.0017]}),PK2,6);
 m.G.t.piv=[0,.76,-.68];pernas(.27,.36,.5,.095,PK,'#8d4a54');return m.G}
const TIPOS={vaca:{parts:vaca(),hp:60,neck:[0,1.4,.75],drops:[['carne_vaca',5,10]]},
 ovelha:{parts:ovelha(),hp:40,neck:[0,1.1,.55],drops:[['carne_ovelha',5,10],['la',1,3]]},
 porco:{parts:porco(),hp:45,neck:[0,.8,.5],drops:[['carne_porco',5,10]]}};
const ITENS={carne_vaca:['Carne de vaca','#c0392f',30],carne_ovelha:['Carne de ovelha','#a8413a',30],carne_porco:['Carne de porco','#e8808a',30],la:['Lã','#f4efe6',0]};

let api,geo,pele,mats={},bichos=[],drops=[],spawnT=1,golpeT=0,pedido=false,icones=false;
const mat=c=>mats[c]||(mats[c]=new THREE.MeshLambertMaterial({color:c}));
const ball=(c,x,y,z,sx,sy,sz)=>{const m=new THREE.Mesh(geo,mat(c));m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.castShadow=true;return m};
const rnd=(a,b)=>a+Math.random()*(b-a),int=(a,b)=>Math.floor(rnd(a,b+1));
const ok=(x,z)=>api.forest(x,z)>.7&&!api.agua(x,z);

function cria(nome,x,z){
 const T=TIPOS[nome],g=new THREE.Group(),corpo=new THREE.Group(),n={};g.add(corpo);
 if(!pele)pele=new THREE.MeshLambertMaterial({vertexColors:true});
 for(const k of Object.keys(T.parts).sort((a,b)=>(a[0]==='j')-(b[0]==='j'))){ /* canelas por último: a coxa já existe */
  const P=T.parts[k],piv=k==='h'?T.neck:P.piv||[0,0,0];
  if(!P.geom){const q=P.geom=new THREE.BufferGeometry();q.setAttribute('position',new THREE.Float32BufferAttribute(P.pos.map((v,i)=>v-piv[i%3]),3));
   q.setAttribute('color',new THREE.Float32BufferAttribute(P.col,3));q.computeVertexNormals()}
  const q=n[k]=new THREE.Mesh(P.geom,pele),pai=k[0]==='j'?T.parts['p'+k[1]].piv:null;q.castShadow=true;
  q.position.set(...(pai?piv.map((v,i)=>v-pai[i]):piv));(pai?n['p'+k[1]]:k[0]==='p'?g:corpo).add(q)}
 g.position.set(x,api.H(x,z),z);api.scene.add(g);
 bichos.push({T,g,corpo,h:n.h,rabo:n.t,coxas:[0,1,2,3].map(i=>n['p'+i]),canelas:[0,1,2,3].map(i=>n['j'+i]),quadril:T.parts.p0.piv[1],and:0,cor:0,rel:rnd(0,9),hp:T.hp,a:rnd(0,6.3),t:rnd(1,4),walk:false,medo:0,morto:0,dor:0,fase:0})
}
function solta(item,n,x,z){
 const g=new THREE.Group(),c=ITENS[item][1];
 if(item==='la')for(let i=0;i<6;i++)g.add(ball(c,rnd(-.14,.14),rnd(0,.14),rnd(-.14,.14),.13,.13,.13));
 else g.add(ball(c,0,0,0,.24,.11,.18),ball('#f3b6b0',-.04,.06,0,.13,.07,.09),ball(W,.27,0,0,.14,.035,.035),ball(W,.4,0,0,.06,.06,.06));
 g.position.set(x,api.H(x,z)+.8,z);api.scene.add(g);drops.push({g,item,n,vy:4,t:0,aviso:0})
}
function acerta(dmg){
 const P=api.P.p,f=new THREE.Vector3();api.cam.getWorldDirection(f);const fl=Math.hypot(f.x,f.z)||1;
 let alvo=null,best=3.2;
 for(const b of bichos){if(b.morto)continue;const dx=b.g.position.x-P.x,dz=b.g.position.z-P.z,d=Math.hypot(dx,dz);
  if(d<best&&(dx*f.x+dz*f.z)/(d*fl||1)>.6&&Math.abs(b.g.position.y-P.y)<2.5){best=d;alvo=b}}
 if(!alvo)return false;
 golpeT=.45;alvo.hp-=dmg;alvo.dor=.25;alvo.medo=7;
 if(alvo.hp<=0)alvo.morto=.001;return true
}
/* ── Animação: andar (4 tempos) e correr (galope), com transição suave ── */
const ANDAR=[.25,.75,0,.5],CORRER=[.55,.67,0,.12];   // defasagem de cada pata: diant., diant., tras., tras.
function locomocao(b,dt,vel){
 const k=Math.min(1,dt*6),corre=b.medo>0;
 b.and+=((vel&&!corre?1:0)-b.and)*k;b.cor+=((corre?1:0)-b.cor)*k;
 const passada=b.quadril*(1.5+b.cor*1.6);   // comprimento do passo acompanha o tamanho: patas não patinam
 b.fase=(b.fase+vel*dt/passada)%1;b.rel+=dt;
 const a=b.and,c=b.cor,t=b.fase*Math.PI*2,parado=1-Math.max(a,c);
 const salto=c*Math.max(0,Math.sin(t+.6))*b.quadril*.22;
 b.coxas.forEach((coxa,i)=>{const frente=i<2,f=b.fase+(c>.5?CORRER:ANDAR)[i],w=f*Math.PI*2,levanta=Math.max(0,-Math.cos(w));
  coxa.rotation.x=Math.sin(w)*(.42*a+.85*c);
  b.canelas[i].rotation.x=levanta*(.8*a+1.35*c)*(frente?1:-.7);
  coxa.position.y=b.quadril+salto+levanta*(.03*a+.05*c)});
 b.corpo.position.y=salto+a*Math.abs(Math.sin(t*2))*.035+parado*Math.sin(b.rel*2)*.008;
 b.corpo.rotation.x=c*Math.sin(t)*.11;b.corpo.rotation.z=a*Math.sin(t)*.035;
 const pasta=parado>.9&&b.t>2?.7:0;
 b.h.rotation.x+=(pasta+a*Math.sin(t*2)*.09+c*(.18-Math.sin(t)*.14)-b.h.rotation.x)*Math.min(1,dt*5);
 b.rabo.rotation.z=Math.sin(b.rel*(2+c*9))*(.18+.2*c);b.rabo.rotation.x=c*.6
}
function anima(b,dt){
 const g=b.g,p=g.position,P=api.P.p;
 if(b.morto){b.morto+=dt;g.rotation.z=Math.min(1.55,b.morto*4);
  if(b.morto>.9){for(const[it,a,z]of b.T.drops)solta(it,int(a,z),p.x+rnd(-.5,.5),p.z+rnd(-.5,.5));api.scene.remove(g);return false}
  return true}
 b.dor=Math.max(0,b.dor-dt);g.scale.set(1+b.dor,1-b.dor,1+b.dor);
 let vel=0;
 if(b.medo>0){b.medo-=dt;vel=4.6;b.t-=dt;if(b.t<=0){b.t=.6;b.a=Math.atan2(p.x-P.x,p.z-P.z)+rnd(-.5,.5)}}
 else{b.t-=dt;if(b.t<=0){b.walk=Math.random()<.45;b.t=rnd(2,6);if(b.walk)b.a=rnd(0,6.3)}if(b.walk)vel=.9}
 if(vel){const x=p.x+Math.sin(b.a)*vel*dt,z=p.z+Math.cos(b.a)*vel*dt,y=api.H(x,z);
  if(ok(x,z)&&Math.abs(y-p.y)<1.1){p.x=x;p.z=z}else{b.a+=2.2;b.t=Math.max(b.t,.6)}}
 p.y+=(api.H(p.x,p.z)-p.y)*Math.min(1,dt*10);
 let d=b.a-g.rotation.y;d=Math.atan2(Math.sin(d),Math.cos(d));g.rotation.y+=d*Math.min(1,dt*7);
 locomocao(b,dt,vel);
 return true
}
O.animais={TIPOS,
 registrar(ITEMS,FOOD){for(const k in ITENS){const[n,,food]=ITENS[k];ITEMS[k]={n,stack:64,d:food?`Comer recupera ${food} pontos de fome.`:'Lã macia de ovelha.'};if(food)FOOD[k]=food}},
 golpe(){pedido=true},
 update(dt,a){
  api=a;if(!geo)geo=new THREE.SphereGeometry(1,7,5);
  if(!icones){icones=true;for(const k in ITENS){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),o=(cor,X,Y,rx,ry)=>{x.fillStyle=cor;x.beginPath();x.ellipse(X,Y,rx,ry,-.5,0,7);x.fill()};
   if(k==='la')for(const[X,Y]of[[22,36],[34,24],[44,36],[32,42],[30,32]])o(W,X,Y,13,13);else{o('#f3b6b0',30,34,26,20);o(ITENS[k][1],30,34,21,15);o(W,38,27,7,6)}
   a.ICON[k]=c.toDataURL()}}
  golpeT-=dt;if((a.batendo||pedido)&&golpeT<=0)acerta(a.dano);pedido=false;
  const P=a.P.p;
  spawnT-=dt;if(spawnT<=0){spawnT=3;if(bichos.length<9){const ang=rnd(0,6.3),r=rnd(18,40),x=P.x+Math.cos(ang)*r,z=P.z+Math.sin(ang)*r,nome=['vaca','ovelha','porco'][int(0,2)];
    for(let i=int(2,3);i>0;i--){const X=x+rnd(-3,3),Z=z+rnd(-3,3);if(ok(X,Z))cria(nome,X,Z)}}}
  bichos=bichos.filter(b=>{if(Math.hypot(b.g.position.x-P.x,b.g.position.z-P.z)>75){a.scene.remove(b.g);return false}return anima(b,dt)});
  drops=drops.filter(d=>{const p=d.g.position,chao=a.H(p.x,p.z)+.14;d.t+=dt;d.aviso-=dt;d.vy-=14*dt;p.y+=d.vy*dt;
   if(p.y<chao){p.y=chao;d.vy=0}d.g.rotation.y+=dt*1.6;
   if(d.t>.6&&Math.hypot(p.x-P.x,p.z-P.z)<1.6){while(d.n>0&&a.invAdd(d.item,1))d.n--;
    if(!d.n){a.toast('Coletado: '+ITENS[d.item][0]);a.scene.remove(d.g);return false}
    if(d.aviso<=0){d.aviso=3;a.toast('Inventário cheio')}}
   if(d.t>300){a.scene.remove(d.g);return false}return true})
 }};
})();
