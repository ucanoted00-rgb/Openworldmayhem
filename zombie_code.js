
OWM.Zombie=(function(THREE){
 const PK=OWM.zombiePack,M=PK.mesh,SK=PK.skel,NB=SK.par.length,TJ=PK.tj,NT=TJ.length,FPS=PK.fps,PL=NB*4+NT*3;
 const u8=(s,T)=>{const b=atob(s),u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return new T(u.buffer)};
 const f32=s=>u8(s,Float32Array);
 /* geometria compartilhada entre todos os zumbis */
 const geo=(()=>{const g=new THREE.BufferGeometry(),p=u8(M.pos,Int16Array),n=u8(M.nor,Int8Array),uv=u8(M.uv,Uint16Array),j=u8(M.jnt,Uint8Array),w=u8(M.wgt,Uint8Array),
   P=new Float32Array(p.length),Nn=new Float32Array(n.length),UV=new Float32Array(uv.length),J=new Uint16Array(j.length),W=new Float32Array(w.length);
  for(let i=0;i<p.length;i++){P[i]=p[i]/M.sc;Nn[i]=n[i]/127}for(let i=0;i<uv.length;i++)UV[i]=uv[i]/65535;for(let i=0;i<j.length;i++){J[i]=j[i];W[i]=w[i]/255}
  g.setAttribute('position',new THREE.BufferAttribute(P,3));g.setAttribute('normal',new THREE.BufferAttribute(Nn,3));g.setAttribute('uv',new THREE.BufferAttribute(UV,2));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(J,4));g.setAttribute('skinWeight',new THREE.BufferAttribute(W,4));
  g.setIndex(new THREE.BufferAttribute(u8(M.idx,Uint16Array),1));g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,12,3),60);return g})();
 const T=f32(SK.t),Q=f32(SK.q),S=f32(SK.s),IBM=f32(SK.ibm),inv=[];
 for(let k=0;k<NB;k++)inv.push(new THREE.Matrix4().fromArray(IBM,k*16));
 /* clipes: q int16/32767 [n][NB][4], t int16/1000 [n][NT][3]. Idle/Walk em loop; Attack/Death tocam uma vez (Death fica no último quadro). "run" = Walk. */
 const CL={};
 for(const n in PK.clips){const c=PK.clips[n],a=u8(c.q,Int16Array),q=new Float32Array(a.length),b=u8(c.t,Int16Array),t=new Float32Array(b.length);
  for(let i=0;i<a.length;i++)q[i]=a[i]/32767;for(let i=0;i<b.length;i++)t[i]=b[i]/1000;
  const loop=!!c.loop;CL[n]={n:c.n,loop,q,t,len:loop?c.n/FPS:(c.n-1)/FPS,hit:n==='attack'?PK.hit:null};CL[n].dur=CL[n].len}
 CL.run=CL.walk;
 const tex=new THREE.TextureLoader().load(PK.tex);tex.flipY=false;tex.encoding=THREE.sRGBEncoding;
 try{tex.anisotropy=Math.min(4,OWM.R.capabilities.getMaxAnisotropy())}catch(e){}
 const mat=new THREE.MeshStandardMaterial({map:tex,roughness:.88,metalness:0,side:THREE.DoubleSide,skinning:true});
 const qa=new THREE.Quaternion(),qb=new THREE.Quaternion();
 function sample(c,ts,out){   // pose do clipe no instante ts (s)
  let f=ts*FPS,i0=Math.floor(f),a=f-i0,i1=i0+1;
  if(c.loop){i0=((i0%c.n)+c.n)%c.n;i1=(i0+1)%c.n}else if(i0>=c.n-1){i0=i1=c.n-1;a=0}else if(i0<0){i0=i1=0;a=0}
  const cq=c.q,ct=c.t;
  for(let b=0;b<NB;b++){const o0=(i0*NB+b)*4,o1=(i1*NB+b)*4;let x=cq[o0],y=cq[o0+1],z=cq[o0+2],w=cq[o0+3],X=cq[o1],Y=cq[o1+1],Z=cq[o1+2],W=cq[o1+3];
   if(x*X+y*Y+z*Z+w*W<0){X=-X;Y=-Y;Z=-Z;W=-W}
   x+=(X-x)*a;y+=(Y-y)*a;z+=(Z-z)*a;w+=(W-w)*a;const l=1/Math.hypot(x,y,z,w);out[b*4]=x*l;out[b*4+1]=y*l;out[b*4+2]=z*l;out[b*4+3]=w*l}
  for(let k=0;k<NT*3;k++){const o0=i0*NT*3+k,o1=i1*NT*3+k;out[NB*4+k]=ct[o0]+(ct[o1]-ct[o0])*a}
 }

 /* ═══════════ ZUMBI DE 4 BRAÇOS ═══════════
    Mesmo modelo/esqueleto/clipes do zumbi comum + 2 braços extras nas COSTAS.
    Os braços extras são cópias da malha dos braços (ossos 19–27 = esquerdo, 28–36 = direito) presas a ossos novos filhos do peito (osso 15):
    cada braço novo tem um osso "mount" (ponto de fixação nas costas) e uma cadeia de 9 ossos que replica a do braço original.
    A pose vem do mesmo clipe, em outro instante (defasagem), então os 4 braços golpeiam quase juntos mas sem ficarem em sincronia.
    Parâmetros do inst: ag = crescimento (0 some … 1 inteiro), au = abertura (0 dobrados nas costas … 1 abertos), ar = alcance (0 … 1 braços caem em direção ao chão),
    sc = grito (0 … 1: cabeça pra trás). Constantes A4 (coords do osso do peito): c = pivô (ombro), aO/aF = ponto de fixação aberto/dobrado, qO/qF/qR = rotação aberta/dobrada/alcance. */
 const SRC=[[19,27],[28,36]],NX=10;   // NX = ossos novos por braço (1 mount + 9 da cadeia)
 const A4=[{c:[-3.82,2.3175,0.6754],aO:[-3.7221,2.1001,0.2649],aF:[-3.2626,0.8853,0.3201],qO:[0.40982,0.00609,0.21618,0.88616],qF:[0.86326,0.10264,0.48646,0.08716],qR:[0.05125,0.39934,0.59948,0.69176]},
           {c:[-3.8287,-2.5305,0.1911],aO:[-3.7224,-1.8135,1.0909],aF:[-3.2627,-0.6801,0.6505],qO:[-0.40983,-0.08181,-0.2002,0.88615],qF:[0.86326,0.10264,0.48646,-0.08716],qR:[-0.05121,0.12295,-0.70971,0.69179]}];
 const A4V=A4.map(d=>({c:new THREE.Vector3(...d.c),aO:new THREE.Vector3(...d.aO),aF:new THREE.Vector3(...d.aF),qO:new THREE.Quaternion(...d.qO),qF:new THREE.Quaternion(...d.qF),qR:new THREE.Quaternion(...d.qR)}));
 const NB4=NB+NX*2;
 let G4=null,INV4=null,PTS=null;
 function buildG4(){   // geometria = malha original + cópias dos dois braços (vértices dominados pelos ossos do braço), juntas remapeadas para os ossos novos
  const P0=geo.attributes.position.array,N=geo.attributes.normal.array,U=geo.attributes.uv.array,J=geo.attributes.skinIndex.array,W=geo.attributes.skinWeight.array,I=geo.index.array,nv=P0.length/3;
  /* MUSCULOSO: infla a malha ao longo das normais conforme o osso (tronco, braços e coxas mais grossos), alarga ombros/peito, afasta os braços do tronco e encolhe um pouco a cabeça.
     Feito ANTES de copiar os braços, então os 2 braços extras também ficam grossos. Valores em unidades da malha (o corpo todo tem ~56). */
  const AMT={2:.8,13:1.2,14:1.3,15:1.5,16:1.0,3:1.3,8:1.3,4:1.0,9:1.0,6:.4,7:.4,11:.4,12:.4};for(let b=19;b<=27;b++){AMT[b]=b===19?1.5:b===20?1.3:b===22?.6:.5;AMT[b+9]=AMT[b]}
  const P=new Float32Array(P0);
  for(let v=0;v<nv;v++){let am=0,ch=0,ar=0,hd=0;
   for(let k=0;k<4;k++){const j=J[v*4+k],w=W[v*4+k];if(!w)continue;am+=w*(AMT[j]||0);if(j>=13&&j<=16)ch+=w;if(j>=19&&j<=36&&j!==21&&j!==30)ar+=w;if(j===17||j===18)hd+=w}
   let x=P0[v*3]+N[v*3]*am,y=P0[v*3+1]+N[v*3+1]*am,z=P0[v*3+2]+N[v*3+2]*am;
   x*=1+.14*ch;x+=(x<0?-1:1)*1.1*ar;
   x+=(0-x)*.08*hd;y+=(51-y)*.08*hd;z+=(3-z)*.08*hd;
   P[v*3]=x;P[v*3+1]=y;P[v*3+2]=z}
  const pos=Array.from(P),nor=Array.from(N),uv=Array.from(U),jn=Array.from(J),wg=Array.from(W),idx=Array.from(I),col=new Array(nv*3).fill(1);
  const pts={hand:[new THREE.Vector3(),new THREE.Vector3()],head:new THREE.Vector3()};
  for(let a=0;a<2;a++){
   const lo=SRC[a][0],hi=SRC[a][1],map=new Int32Array(nv).fill(-1),mount=NB+a*NX;let n=pos.length/3;
   for(let v=0;v<nv;v++){let tot=0;for(let k=0;k<4;k++){const j=J[v*4+k];if(j>=lo&&j<=hi)tot+=W[v*4+k]}
    if(tot<.5)continue;map[v]=n++;
    pos.push(P[v*3],P[v*3+1],P[v*3+2]);nor.push(N[v*3],N[v*3+1],N[v*3+2]);uv.push(U[v*2],U[v*2+1]);col.push(1,.66,.62);   // cor da pele nova: mais avermelhada
    for(let k=0;k<4;k++){const j=J[v*4+k];jn.push(j>=lo&&j<=hi?mount+1+(j-lo):mount);wg.push(W[v*4+k])}}
   for(let i=0;i<idx.length-2;i+=3){const x=map[idx[i]],y=map[idx[i+1]],z=map[idx[i+2]];if(x>=0&&y>=0&&z>=0)idx.push(x,y,z)}
   /* ponto da mão (centro dos vértices dominados pelos ossos da mão/dedos = lo+3 … hi), em coords da malha — usado pra segurar pedras */
   let cnt=0;for(let v=0;v<nv;v++){let tot=0;for(let k=0;k<4;k++){const j=J[v*4+k];if(j>=lo+3&&j<=hi)tot+=W[v*4+k]}if(tot>=.5){pts.hand[a].x+=P[v*3];pts.hand[a].y+=P[v*3+1];pts.hand[a].z+=P[v*3+2];cnt++}}
   pts.hand[a].multiplyScalar(1/Math.max(1,cnt));
  }
  {let cnt=0;for(let v=0;v<nv;v++){let tot=0;for(let k=0;k<4;k++)if(J[v*4+k]===17)tot+=W[v*4+k];if(tot>=.5){pts.head.x+=P[v*3];pts.head.y+=P[v*3+1];pts.head.z+=P[v*3+2];cnt++}}pts.head.multiplyScalar(1/Math.max(1,cnt))}
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(pos),3));g.setAttribute('normal',new THREE.BufferAttribute(new Float32Array(nor),3));g.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(uv),2));
  g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(col),3));
  g.setAttribute('skinIndex',new THREE.Uint16BufferAttribute(new Uint16Array(jn),4));g.setAttribute('skinWeight',new THREE.BufferAttribute(new Float32Array(wg),4));
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(idx),1));g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,12,3),70);
  /* inversas de bind: mount = do peito (15); cadeia = a do osso original */
  const iv=inv.slice();for(let a=0;a<2;a++){iv.push(inv[15]);for(let k=0;k<=SRC[a][1]-SRC[a][0];k++)iv.push(inv[SRC[a][0]+k])}
  G4=g;INV4=iv;PTS=pts;
 }
 let mat4=null;
 const _m=new THREE.Matrix4(),_q=new THREE.Quaternion(),_v=new THREE.Vector3();

 /* IK dos braços extras (pedras e salto): estica o cotovelo/punho e gira o mount pra mão ir até um ponto do MUNDO. w = peso (0 = só a animação). */
 const _ik={mi:new THREE.Matrix4(),ci:new THREE.Matrix4(),p:new THREE.Vector3(),h:new THREE.Vector3(),prev:new THREE.Vector3(),u:new THREE.Vector3(),f:new THREE.Vector3(),t:new THREE.Vector3(),at:new THREE.Vector3(),r:new THREE.Quaternion(),qp:new THREE.Quaternion(),q1:new THREE.Quaternion(),id:new THREE.Quaternion()};
 function armIK(group,bones,mb,chain,a,d,g,u,w,target){
  const K=_ik,lo=SRC[a][0],handPt=()=>{_m.multiplyMatrices(chain[3].matrixWorld,inv[lo+3]);return K.h.copy(PTS.hand[a]).applyMatrix4(_m).applyMatrix4(K.mi)};
  group.updateMatrixWorld(true);K.mi.copy(mb.matrixWorld).invert();K.prev.copy(d.c);K.qp.copy(chain[0].quaternion);
  for(let j=1;j<=3;j++){const b=chain[j];
   K.p.setFromMatrixPosition(b.matrixWorld).applyMatrix4(K.mi);
   if(j<3)K.f.setFromMatrixPosition(chain[j+1].matrixWorld).applyMatrix4(K.mi);else K.f.copy(handPt());
   K.f.sub(K.p).normalize();K.u.copy(K.p).sub(K.prev).normalize();
   K.r.setFromUnitVectors(K.f,K.u);K.r.slerp(K.id,1-w);
   K.q1.copy(K.qp).invert().multiply(K.r).multiply(K.qp);b.quaternion.premultiply(K.q1);
   b.updateMatrixWorld(true);K.qp.multiply(b.quaternion);K.prev.copy(K.p)}
  handPt().sub(d.c);
  K.at.copy(d.aF).lerp(d.aO,u);K.ci.copy(bones[15].matrixWorld).invert();K.t.copy(target).applyMatrix4(K.ci).sub(K.at);
  const s=Math.max(.8,Math.min(2,K.t.length()/Math.max(.001,K.h.length())));
  K.r.setFromUnitVectors(K.h.normalize(),K.t.normalize());mb.quaternion.slerp(K.r,w);
  const sc=g*(1+(s-1)*w);mb.scale.setScalar(sc);K.p.copy(d.c).multiplyScalar(-sc).applyQuaternion(mb.quaternion);mb.position.copy(K.at).add(K.p);
 }

 function make(four){
  if(four&&!G4)buildG4();
  const bones=[];for(let k=0;k<NB;k++){const b=new THREE.Bone();b.position.fromArray(T,k*3);b.quaternion.fromArray(Q,k*4);b.scale.fromArray(S,k*3);bones.push(b)}
  let rootBone=null;for(let k=0;k<NB;k++){if(SK.par[k]>=0)bones[SK.par[k]].add(bones[k]);else rootBone=bones[k]}
  const mounts=[],xb=[[],[]];
  if(four)for(let a=0;a<2;a++){   // ossos novos: mount (filho do peito) + cadeia que copia o braço
   const lo=SRC[a][0],hi=SRC[a][1],mb=new THREE.Bone();bones.push(mb);bones[15].add(mb);mounts.push(mb);
   for(let k=0;k<=hi-lo;k++){const b=lo+k,nb=new THREE.Bone();nb.position.fromArray(T,b*3);nb.quaternion.fromArray(Q,b*4);nb.scale.fromArray(S,b*3);bones.push(nb);xb[a].push(nb)}
   for(let k=0;k<=hi-lo;k++){const p=SK.par[lo+k];(p>=lo&&p<=hi?xb[a][p-lo]:mb).add(xb[a][k])}
   mb.scale.setScalar(.0001)}
  let m;
  if(four){if(!mat4){mat4=mat.clone();mat4.vertexColors=true;mat4.needsUpdate=true}m=mat4.clone();m.vertexColors=true}
  else m=mat.clone();
  const mesh=new THREE.SkinnedMesh(four?G4:geo,m);mesh.add(rootBone);mesh.bind(new THREE.Skeleton(bones,four?INV4:inv),new THREE.Matrix4());mesh.frustumCulled=false;
  const group=new THREE.Group();group.add(mesh);
  const snap=new Float32Array(PL),pose=new Float32Array(PL),pose2=[new Float32Array(PL),new Float32Array(PL)];let cur=null,t=0,fade=0,fadeT=0,hitDone=false;
  function apply(p){for(let b=0;b<NB;b++)bones[b].quaternion.set(p[b*4],p[b*4+1],p[b*4+2],p[b*4+3]);for(let k=0;k<NT;k++)bones[TJ[k]].position.set(p[NB*4+k*3],p[NB*4+k*3+1],p[NB*4+k*3+2])}
  const inst={group,mesh,mat:m,get clip(){return cur&&cur.name},
   ik:[{w:0,p:new THREE.Vector3()},{w:0,p:new THREE.Vector3()}],   // alvo das mãos extras (mundo) e peso
   ag:1,au:1,ar:0,sc:0,lag:[.05,.11],   // 4 braços (só create4); lag = defasagem (s) dos braços extras no ataque
   play(name,fadeTime,restart){const c=CL[name];if(!c)return;if(cur&&cur.name===name&&!restart)return;if(cur){snap.set(pose);fade=fadeTime==null?.15:fadeTime;fadeT=0}
    cur={name,c};hitDone=false;t=c.loop?Math.random()*c.len:0},   // loops começam em fases diferentes (zumbis não andam em sincronia)
   seek(ts){if(cur)t=Math.max(0,Math.min(cur.c.len,ts))},   // põe o clipe num instante (use update(dt,0) pra segurar a pose)
   /* avança o clipe; devolve true no quadro do golpe (máxima extensão do braço) */
   update(dt,speed){if(!cur)return false;const c=cur.c;let ev=false;t+=dt*(four&&speed===0?0:(speed||1));
    if(c.loop)t%=c.len;else{if(t>c.len)t=c.len;if(c.hit!=null&&!hitDone&&t/c.len>=c.hit){hitDone=true;ev=true}}
    sample(c,t,pose);
    if(fade>0){fadeT+=dt;const k=Math.min(1,fadeT/fade);if(k>=1)fade=0;else{
     for(let b=0;b<NB;b++){qa.fromArray(snap,b*4);qb.fromArray(pose,b*4);qa.slerp(qb,k);pose[b*4]=qa.x;pose[b*4+1]=qa.y;pose[b*4+2]=qa.z;pose[b*4+3]=qa.w}
     for(let k2=NB*4;k2<PL;k2++)pose[k2]=snap[k2]+(pose[k2]-snap[k2])*k}}
    apply(pose);
    if(four){
     /* braços extras: pose do mesmo clipe em outro instante (loop: meio ciclo de diferença = balançam em oposição; ataque: chegam logo depois) */
     const on=inst.ag>.02;
     for(let a=0;a<2;a++){
      const mb=mounts[a],d=A4V[a];
      if(on){
       const p=pose2[a];
       if(fade>0)p.set(pose);else sample(c,c.loop?t+c.len*(a?.37:.5):t-inst.lag[a],p);
       const lo=SRC[a][0];for(let k=0;k<xb[a].length;k++){const b=lo+k;xb[a][k].quaternion.set(p[b*4],p[b*4+1],p[b*4+2],p[b*4+3])}
      }
      /* mount: T(fixação)·R·S(g)·T(−pivô) em coords do peito — abre (au) e abaixa pro chão (ar); cresce em volta da fixação */
      const g=Math.max(.0001,inst.ag),u=Math.max(0,Math.min(1,inst.au)),r=Math.max(0,Math.min(1,inst.ar));
      _q.copy(d.qF).slerp(d.qO,u);if(r>0)_q.slerp(d.qR,r);
      mb.quaternion.copy(_q);mb.scale.setScalar(g);
      _v.copy(d.c).multiplyScalar(-g).applyQuaternion(_q);mb.position.copy(d.aF).lerp(d.aO,u).add(_v);
      mb.visible=on;
      const ik=inst.ik[a];if(on&&ik.w>.001)armIK(group,bones,mb,xb[a],a,d,g,u,Math.min(1,ik.w),ik.p);
     }
     if(inst.sc>0){   // grito: cabeça (osso 17) e pescoço (16) pra trás
      const s=inst.sc;_q.setFromAxisAngle(_v.set(0,1,0),-.6*s);bones[17].quaternion.multiply(_q);_q.setFromAxisAngle(_v.set(1,0,0),-.25*s);bones[16].quaternion.multiply(_q)}
    }
    return ev},
   /* posição no mundo de um ponto da mão (k: 0 esquerda, 1 direita, 2 extra esquerda, 3 extra direita) e da cabeça — pra prender pedras e partículas */
   /* mutação: engorda/estica partes do corpo. parts = [[osso,fator],…], k = 0…1 (as poses não mexem na escala dos ossos, então fica) */
   warp(parts,k){for(const[b,f]of parts)bones[b].scale.fromArray(S,b*3).multiplyScalar(1+(f-1)*k)},
   handPos(k,out){if(!four)return out;group.updateMatrixWorld(true);const a=k&1,b=k<2?bones[SRC[a][0]+3]:xb[a][3];
    _m.multiplyMatrices(b.matrixWorld,inv[SRC[a][0]+3]);return out.copy(PTS.hand[a]).applyMatrix4(_m)},
   headPos(out){if(!four)return out;group.updateMatrixWorld(true);_m.multiplyMatrices(bones[17].matrixWorld,inv[17]);return out.copy(PTS.head).applyMatrix4(_m)},
   set coil(v){},get coil(){return 0},   // sem enrolar (API comum das espécies)
   get done(){return !!cur&&!cur.c.loop&&t>=cur.c.len},get time(){return t},dur(n){return CL[n].len},
   dispose(){m.dispose()}};
  return inst;
 }
 const create=()=>make(false),create4=()=>make(true);
 return{create,create4,clips:CL,SCALE:PK.sc,bbox:PK.bbox,walkV0:PK.walkV0};
});
