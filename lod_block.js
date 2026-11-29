/* ===================== LOD + CULLING =====================
   1) LOD do TERRENO: chunk perto = 16x16 quads; longe = 8x8 / 4x4 / 2x2 (passo 2/4/8). Cada malha tem "saia" nas 4 bordas, que tapa as frestas
      entre chunks de níveis diferentes. A troca de nível refaz SÓ a malha do chão (terrSwap), sem remontar props/árvores. Histerese de 0,5 chunk.
      Opção "LOD do terreno": Desligado · Equilibrado · Agressivo. Com "Resolução dinâmica" ligada, as distâncias encurtam sozinhas se o FPS cai (lodAdapt).
   2) LOD de PROPS: longe, pedras/toras/arbustos pequenos não entram na malha (a colisão continua registrada). Troca remonta o chunk (mesmo laço do tier de árvores).
   3) CULLING de HORIZONTE: chunks atrás de morros (testado contra o relevo, conservador: margem de 3 m, 5 pontos do topo) escondem terreno/água;
      props/árvores só somem além do alcance da sombra do sol (senão perderiam a sombra). Só reavalia quando a câmera anda >1 m (depende da posição, não da rotação).
   4) CULLING de INIMIGOS/peixes/tanques: esconde o que está fora do frustum (só além de 62 m, para não perder sombras) e, sem fog:false, além da névoa.
      Esconde só ANTES do render e devolve logo depois: a lógica do jogo nunca vê o flag alterado.
   5) LOBBY e CAMERA BASE: culling por tamanho aparente (peça pequena e distante some) — antes só havia o frustum por peça. */
if(S.lod==null||isNaN(S.lod))S.lod=1;
if(S.cull==null||isNaN(S.cull))S.cull=1;
if(DEF){if(DEF.lod==null)DEF.lod=1;if(DEF.cull==null)DEF.cull=1}
let lodAdapt=1,lodCX=0,lodCZ=0;   // lodAdapt: .6–1.2 (auto-ajuste) · lodCX/CZ: chunk de referência (o do jogador; no menu, o de stream())
function lodScale(){const m=S.lod|0;if(m<=0)return 0;return(m>=2?.72:1)*(HQ()?1.3:1)*(OWM.touch?.85:1)*lodAdapt}
const TL_MAXLV=3;
function terrLOD(cx,cz,prev){
 const k=lodScale();if(!k)return 0;
 const D=Math.max(4,S.dist),d=Math.hypot(cx-lodCX,cz-lodCZ),
  a=Math.max(2.6,Math.min(4.5*k,D*.45)),b=Math.max(a+1.8,Math.min(8.5*k,D*.72)),c=Math.max(b+2.5,Math.min(15*k,D*.93));
 prev|=0;let lv=0;
 if(d>(prev>=1?a-.5:a))lv=1;if(d>(prev>=2?b-.5:b))lv=2;if(d>(prev>=3?c-.5:c))lv=3;
 return lv}
function propFar(cx,cz,prev){
 if(!(S.lod>0))return 0;
 const d=Math.hypot(cx-lodCX,cz-lodCZ),f=Math.max(4.5,Math.min(S.dist*.5,10))*(S.lod>=2?.8:1)*(HQ()?1.2:1)*lodAdapt;
 return prev?(d>f-.5?1:0):(d>f?1:0)}
/* Malha suave do terreno: 1 quad = 2 triângulos (diagonal igual à da colisão), normais por vértice (sempre calculadas com a vizinhança de 1 m, então
   o sombreamento é idêntico entre níveis). lv 0..3 = passo 1/2/4/8 m. Saias: faixa que desce das 4 bordas. */
function buildTerrain(ch,lv){
 if(PLATE)return null;   // Test plate: o chão visível é o plano único de plateGround() (vai até onde a câmera enxerga); os chunks só guardam colisão
 lv=lv|0;if(lv<0)lv=0;if(lv>TL_MAXLV)lv=TL_MAXLV;
 const st=1<<lv,N=CS/st,V=N+1,nv=V*V,tot=nv+4*V,hv=ch.hv,ox=ch.cx*CS,oz=ch.cz*CS,
  pos=new Float32Array(tot*3),nor=new Float32Array(tot*3),col=new Float32Array(tot*3),uvs=new Float32Array(tot*2),idx=new Uint16Array(N*N*6+4*N*6),sk=.9+st*.55;
 let mn=1e9,mx=-1e9;
 for(let zi=0;zi<V;zi++)for(let xi=0;xi<V;xi++){
  const x=xi*st,z=zi*st,i=zi*V+xi,k=(z+1)*HP+x+1,h=hv[k],gx=(hv[k-1]-hv[k+1])/2,gz=(hv[k-HP]-hv[k+HP])/2,l=Math.hypot(gx,1,gz);
  pos[i*3]=x;pos[i*3+1]=h;pos[i*3+2]=z;nor[i*3]=gx/l;nor[i*3+1]=1/l;nor[i*3+2]=gz/l;
  terrColor(ox+x,oz+z,h,1/l,col,i*3);uvs[i*2]=(ox+x)/GRASS_TILE;uvs[i*2+1]=(oz+z)/GRASS_TILE;
  if(h<mn)mn=h;if(h>mx)mx=h}
 let n=0;for(let z=0;z<N;z++)for(let x=0;x<N;x++){const a=z*V+x,b=a+1,c=a+V,d=c+1;idx[n++]=a;idx[n++]=c;idx[n++]=b;idx[n++]=b;idx[n++]=c;idx[n++]=d}
 // saias: aresta e = 0 norte(z=0) · 1 sul(z=CS) · 2 oeste(x=0) · 3 leste(x=CS)
 for(let e=0;e<4;e++)for(let j=0;j<V;j++){
  const ti=e===0?j:e===1?N*V+j:e===2?j*V:j*V+N,si=nv+e*V+j;
  pos[si*3]=pos[ti*3];pos[si*3+1]=pos[ti*3+1]-sk;pos[si*3+2]=pos[ti*3+2];
  nor[si*3]=nor[ti*3];nor[si*3+1]=nor[ti*3+1];nor[si*3+2]=nor[ti*3+2];
  col[si*3]=col[ti*3];col[si*3+1]=col[ti*3+1];col[si*3+2]=col[ti*3+2];uvs[si*2]=uvs[ti*2];uvs[si*2+1]=uvs[ti*2+1]}
 for(let e=0;e<4;e++)for(let j=0;j<N;j++){
  const T=e===0?j:e===1?N*V+j:e===2?j*V:j*V+N,s=e<2?1:V,T0=T,T1=T+s,B0=nv+e*V+j,B1=B0+1;
  if(e===0||e===3){idx[n++]=T0;idx[n++]=T1;idx[n++]=B0;idx[n++]=T1;idx[n++]=B1;idx[n++]=B0}
  else{idx[n++]=T1;idx[n++]=T0;idx[n++]=B0;idx[n++]=T1;idx[n++]=B0;idx[n++]=B1}}
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('normal',new THREE.BufferAttribute(nor,3));g.setAttribute('uv',new THREE.BufferAttribute(uvs,2));g.setAttribute('color',new THREE.BufferAttribute(col,3));g.setIndex(new THREE.BufferAttribute(idx,1));
 const lo=mn-sk;
 g.boundingBox=new THREE.Box3(new THREE.Vector3(0,lo,0),new THREE.Vector3(CS,mx,CS));g.boundingSphere=new THREE.Sphere(new THREE.Vector3(CS/2,(lo+mx)/2,CS/2),Math.hypot(CS/2,CS/2,(mx-lo)/2)+1);
 const m=new THREE.Mesh(g,terrMat);m.position.set(ox,0,oz);m.castShadow=false;m.receiveShadow=true;m.matrixAutoUpdate=false;m.updateMatrix();scene.add(m);return m;   // o chão só recebe sombra (não projeta em si mesmo → sem faixas de "shadow acne")
}
/* troca só a malha do chão de um chunk já montado (aproximou/afastou) */
const LQ={key:'',q:[],i:0};
function lodReset(){LQ.key='';LQ.q.length=0;LQ.i=0}
function terrSwap(v,lv){const ch=world.chunks.get(ck(v.cx,v.cz));if(!ch||!ch.hv)return false;const nt=buildTerrain(ch,lv);if(v.tm){scene.remove(v.tm);v.tm.geometry.dispose()}if(nt&&v.oc>=1)nt.visible=false;v.tm=nt;v.tl=lv;return true}
function lodTerrainPass(pcx,pcz){
 const key=pcx+','+pcz+','+(S.lod|0)+','+(HQ()?1:0)+','+S.dist+','+lodAdapt.toFixed(1);
 if(key!==LQ.key){LQ.key=key;LQ.q.length=0;LQ.i=0;
  for(const v of world.meshes.values())if((v.tl|0)!==terrLOD(v.cx,v.cz,v.tl))LQ.q.push(v);
  LQ.q.sort((a,b)=>((a.cx-pcx)**2+(a.cz-pcz)**2)-((b.cx-pcx)**2+(b.cz-pcz)**2))}
 const t0=performance.now(),bud=OWM.touch?.8:1.3;
 while(LQ.i<LQ.q.length){const v=LQ.q[LQ.i++];if(world.meshes.get(ck(v.cx,v.cz))!==v)continue;const lv=terrLOD(v.cx,v.cz,v.tl);if(lv!==(v.tl|0))terrSwap(v,lv);if(performance.now()-t0>bud)break}
}
/* ---- dados por chunk para o culling de horizonte: mínimos do relevo em 4x4 blocos de 4 m + altura máxima do que existe no chunk ---- */
function chInfo(ch){
 if(ch.hm)return ch;
 const hv=ch.hv,hm=new Float32Array(16);let mx=-1e9;
 for(let bz=0;bz<4;bz++)for(let bx=0;bx<4;bx++){let m=1e9;
  for(let z=bz*4;z<=bz*4+4;z++)for(let x=bx*4;x<=bx*4+4;x++){const h=hv[(z+1)*HP+x+1];if(h<m)m=h;if(h>mx)mx=h}
  hm[bz*4+bx]=m}
 let top=mx;
 for(const p of ch.props){const pr=p.pr||{},hh=(pr.h||(pr.tree&&pr.tree.h)||0)*(p.s||1)*1.25*Math.max(1,p.ay||1)+3,t=p.y+hh;if(t>top)top=t}
 if(ch.d)top=H+4;   // blocos colocados pelo jogador: sem chute
 ch.hm=hm;ch.top=top;return ch}
function partTop(v,ch){
 if(v.wt===undefined){let w=-1e9;if(v.wm)for(const m of v.wm){const g=m.geometry;if(!g.boundingBox)g.computeBoundingBox();if(g.boundingBox.max.y>w)w=g.boundingBox.max.y}v.wt=w+1}
 return v.wt>ch.top?v.wt:ch.top}
function setOcc(v,lv){   // 1 = esconde chão/água · 2 = esconde tudo (só além do alcance da sombra)
 if((v.oc|0)===lv)return;v.oc=lv;
 const a=o=>{if(o)o.visible=lv<1},b=o=>{if(o)o.visible=lv<2};
 a(v.tm);if(v.wm)for(const w of v.wm)a(w);
 b(v.m);b(v.pm);b(v.bm);b(v.lm);if(v.sm)for(const o of v.sm)b(o)}
const LODC=(()=>{
 const fr=new THREE.Frustum(),pm=new THREE.Matrix4(),sp=new THREE.Sphere(),fw=new THREE.Vector3(),hid=[],bs=new THREE.Sphere(),mw=new THREE.Vector3();
 let grid=null,gw=0,gx0=0,gz0=0,lx=1e9,ly=1e9,lz=1e9,lastFr=-99,frame=0,dead=false,applied=false,nOcc1=0,nOcc2=0,nEnt=0,nPcs=0,tAcc=0,tN=0,tLast=0,lowT=0,hiT=0;
 const MARGIN=3,MIN_D=3.5*CS,ROOTS=new Map();
 function shadowReach(){const sc=post.sunLight&&post.sunLight.shadow&&post.sunLight.shadow.camera;if(!sc)return 110;return Math.max(96,Math.max(Math.abs(sc.left),Math.abs(sc.right),Math.abs(sc.top),Math.abs(sc.bottom))*1.6+34)}
 // o raio câmera→ponto passa abaixo do relevo (menos a margem) em algum ponto do caminho?
 function blocked(ex,ey,ez,px,py,pz){
  const dx=px-ex,dz=pz-ez,L=Math.hypot(dx,dz);if(L<30)return false;
  const n=Math.ceil(L/10),inv=1/n;
  for(let i=1;i<n;i++){const t=i*inv;if(L*t<20)continue;
   const x=ex+dx*t,z=ez+dz*t,gi=Math.floor(x/CS)-gx0,gj=Math.floor(z/CS)-gz0;
   if(gi<0||gj<0||gi>=gw||gj>=gw)continue;const m=grid[gi*gw+gj];if(!m)continue;
   if(ey+(py-ey)*t<m[(((Math.floor(z))&15)>>2)*4+(((Math.floor(x))&15)>>2)]-MARGIN)return true}
  return false}
 function clearOcc(){for(const v of world.meshes.values())setOcc(v,0);nOcc1=nOcc2=0}
 function occEval(){
  const E=cam.position,ex=E.x,ey=E.y,ez=E.z,R=Math.ceil(S.dist)+3,pcx=Math.floor(ex/CS),pcz=Math.floor(ez/CS);
  gw=2*R+1;gx0=pcx-R;gz0=pcz-R;const n=gw*gw;if(!grid||grid.length!==n)grid=new Array(n);grid.fill(null);
  for(const v of world.meshes.values()){const i=v.cx-gx0,j=v.cz-gz0;if(i<0||j<0||i>=gw||j>=gw)continue;const ch=world.chunks.get(ck(v.cx,v.cz));if(ch&&ch.hv)grid[i*gw+j]=chInfo(ch).hm}
  cam.getWorldDirection(fw);
  if(Math.abs(fw.y)>.88){clearOcc();return}   // olhando quase reto pra cima/baixo: não corta nada
  const fh=Math.hypot(fw.x,fw.z),fx=fw.x/fh,fz=fw.z/fh,hf=Math.atan(Math.tan(cam.fov*Math.PI/360)*(cam.aspect||1.6)),cone=Math.cos(Math.min(2.5,hf+.6)),sh=shadowReach();
  let c1=0,c2=0;
  for(const v of world.meshes.values()){
   const wx=v.cx*CS+8,wz=v.cz*CS+8,dx=wx-ex,dz=wz-ez,D=Math.hypot(dx,dz);let want=0;
   if(D>MIN_D&&(dx*fx+dz*fz)/D>cone){const ch=world.chunks.get(ck(v.cx,v.cz));
    if(ch&&ch.hv){chInfo(ch);const T=partTop(v,ch);
     if(blocked(ex,ey,ez,wx,T,wz)&&blocked(ex,ey,ez,wx-7,T,wz-7)&&blocked(ex,ey,ez,wx+7,T,wz-7)&&blocked(ex,ey,ez,wx-7,T,wz+7)&&blocked(ex,ey,ez,wx+7,T,wz+7))want=D>sh?2:1}}
   setOcc(v,want);if(want===1)c1++;else if(want===2)c2++}
  nOcc1=c1;nOcc2=c2}
 // ---- entidades ----
 function updFrustum(){cam.updateMatrixWorld();cam.matrixWorldInverse.copy(cam.matrixWorld).invert();pm.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);fr.setFromProjectionMatrix(pm)}
 function entVis(x,y,z,r,fog){
  const dx=x-cam.position.x,dz=z-cam.position.z,d2=dx*dx+dz*dz,near=62+r;if(d2<near*near)return true;   // perto: mantém (a sombra do sol alcança até ~60 m)
  if(fog){const far=((scene.fog&&scene.fog.far)||S.dist*CS)+20+r;if(d2>far*far)return false}
  sp.center.set(x,y,z);sp.radius=r;return fr.intersectsSphere(sp)}
 function hideIf(g,x,y,z,r,fog){if(g&&g.visible&&!entVis(x,y,z,r,fog)){g.visible=false;hid.push(g);nEnt++}}
 function entPass(){
  nEnt=0;updFrustum();
  for(const f of fishActors.values()){const g=f.group;if(g)hideIf(g,g.position.x,g.position.y,g.position.z,3.5,true)}
  for(const s of scs){const g=s.inst&&s.inst.group;if(g)hideIf(g,g.position.x,g.position.y+1,g.position.z,Math.max(3.5,((s.k&&s.k.BODY_R)||1)*3.2+g.scale.x*1.5),true)}
  for(const t of STR.list){const g=t.g;if(g)hideIf(g,g.position.x,g.position.y+6,g.position.z,20,false)}   // gigantes: só frustum (podem aparecer de longe na névoa)
  for(const t of ATNK.list){const g=t.g;if(g)hideIf(g,g.position.x,g.position.y+2,g.position.z,9,false)}
 }
 // ---- lobby / camera base: peças pequenas e distantes somem (tamanho aparente < ~1,2% da tela) ----
 function rootPass(root){
  if(!root||!root.visible)return;
  let L=ROOTS.get(root);
  if(!L){L=[];root.updateMatrixWorld(true);root.traverse(o=>{if(!o.isMesh||!o.geometry)return;const g=o.geometry;if(!g.boundingSphere)g.computeBoundingSphere();if(!g.boundingSphere)return;
    const r=g.boundingSphere.radius*Math.max(o.matrixWorld.getMaxScaleOnAxis(),1e-6);mw.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld);L.push({o,x:mw.x,y:mw.y,z:mw.z,r})});ROOTS.set(root,L)}
  const k=Math.tan(cam.fov*Math.PI/360),ex=cam.position.x,ey=cam.position.y,ez=cam.position.z;
  for(const e of L){const o=e.o;if(!o.visible)continue;const dx=e.x-ex,dy=e.y-ey,dz=e.z-ez,d=Math.sqrt(dx*dx+dy*dy+dz*dz);
   if(d>40&&e.r/(d*k)<.012){o.visible=false;hid.push(o);nPcs++}}}
 function adapt(now){
  if(!(S.lod>0)||!S.dyn){lowT=hiT=0;lodAdapt=1;tLast=now;return}
  const dt=tLast?now-tLast:16;tLast=now;if(dt>250)return;   // ignora engasgos (aba em segundo plano, carregamento)
  tAcc+=dt;tN++;
  if(tAcc>=1000){const fps=tN*1000/tAcc;tAcc=0;tN=0;const tgt=Math.min((post.targetFps&&post.targetFps())||60,60);
   if(fps<tgt*.82){lowT++;hiT=0;if(lowT>=3&&lodAdapt>.61){lodAdapt=Math.max(.6,Math.round((lodAdapt-.1)*10)/10);lowT=0}}
   else if(fps>tgt*.97){hiT++;lowT=0;if(hiT>=10&&lodAdapt<1.19){lodAdapt=Math.min(1.2,Math.round((lodAdapt+.1)*10)/10);hiT=0}}
   else{lowT=hiT=0}}}
 function beforeRender(){
  if(dead)return;
  try{
   frame++;adapt(performance.now());nPcs=0;
   const play=state==='play'&&!PLATE&&!CIN.active&&!DSC.active,on=S.cull>0&&play&&!LOBBY&&!CAMB;
   if(on){const c=cam.position,dx=c.x-lx,dy=c.y-ly,dz=c.z-lz,mv=dx*dx+dy*dy+dz*dz>1;
    if((mv&&frame-lastFr>=2)||frame-lastFr>=24){lastFr=frame;lx=c.x;ly=c.y;lz=c.z;occEval();applied=true}}
   else if(applied){applied=false;lastFr=-99;lx=ly=lz=1e9;clearOcc()}
   if(S.cull>0&&state==='play'&&!CIN.active&&!DSC.active){if(!(LOBBY||CAMB))entPass();else updFrustum();
    if(LOBBY&&LB.group)rootPass(LB.group);if(CAMB&&CB.group)rootPass(CB.group)}
  }catch(e){dead=true;console.error('[OWM] culling desativado por erro:',e);try{clearOcc()}catch(_){}afterRender()}}
 function afterRender(){for(let i=0;i<hid.length;i++)hid[i].visible=true;hid.length=0}
 function info(){if(!S.fps)return'';let a=0,b=0,c=0,d=0;for(const v of world.meshes.values()){const l=v.tl|0;if(l===0)a++;else if(l===1)b++;else if(l===2)c++;else d++}
  return' · terreno '+a+'/'+b+'/'+c+'/'+d+(lodAdapt!==1?' ×'+lodAdapt.toFixed(1):'')+(S.cull>0&&!dead?' · ocultos '+(nOcc1+nOcc2)+' · ents '+nEnt+' · peças '+nPcs:'')}
 function stats(){return{lodAdapt,occHide:nOcc1,occHideAll:nOcc2,entHidden:nEnt,pieceHidden:nPcs,dead}}
 return{pre:beforeRender,post:afterRender,info,stats,reset(){clearOcc();ROOTS.clear()}}
})();
OWM.lod=LODC;
