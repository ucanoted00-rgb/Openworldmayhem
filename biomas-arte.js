/* Biomas novos: árvores, cerejeiras, cactos e texturas estilizadas, tudo gerado por código.
   Carregar depois de bioflorest.js/biodesert.js e antes de game.js. */
(()=>{
const O=window.OWM=window.OWM||{},TAU=Math.PI*2;
let seed=7;const R=(a=0,b=1)=>{seed=(seed*16807)%2147483647;return a+(b-a)*seed/2147483647};
const b64=a=>{const u=new Uint8Array(a.buffer);let s='';for(let i=0;i<u.length;i++)s+=String.fromCharCode(u[i]);return btoa(s)};
const i16=(a,k)=>b64(Int16Array.from(a,v=>Math.round(v*k))),i8=a=>b64(Int8Array.from(a,v=>Math.round(v*127)));
const mesh=()=>({p:[],n:[],uv:[],c:[],i:[]});
const norm=v=>{const l=Math.hypot(...v)||1;return v.map(x=>x/l)};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

/* ── Modelagem: tubo suave ao longo de pontos [x,y,z,raio] ── */
function tube(M,pts,seg,col=[255,255,255],rib=0){
 const base=M.p.length/3,w=seg+1;
 pts.forEach((q,j)=>{
  const a=pts[Math.max(0,j-1)],b=pts[Math.min(pts.length-1,j+1)],d=norm([b[0]-a[0],b[1]-a[1],b[2]-a[2]]);
  const u=norm(cross(d,Math.abs(d[2])>.9?[1,0,0]:[0,0,1])),v=cross(d,u);
  for(let k=0;k<=seg;k++){const t=k/seg*TAU,c=Math.cos(t),s=Math.sin(t),g=rib&&k%2?1-rib:1;
   const n=[0,1,2].map(e=>u[e]*c+v[e]*s);
   for(let e=0;e<3;e++){M.p.push(q[e]+n[e]*q[3]*g);M.n.push(n[e])}
   M.uv.push(k/seg*2,q[1]*.6);M.c.push(...col.map(x=>x*(g<1?.78:1)))}
 });
 for(let j=0;j<pts.length-1;j++)for(let k=0;k<seg;k++){const a=base+j*w+k,b=a+w;M.i.push(a,a+1,b,a+1,b+1,b)}
}
/* copa: cartões em volta de um centro, normais radiais = sombreamento macio de desenho */
function clump(M,c,r,n,size){
 for(let q=0;q<n;q++){
  const y=R(-.7,1),t=R(0,TAU),h=Math.sqrt(1-y*y),d=[h*Math.cos(t),y,h*Math.sin(t)];
  const u=norm(cross(d,[R(-.3,.3),1,R(-.3,.3)])),v=cross(u,d),base=M.p.length/3,nn=norm([d[0],d[1]+.6,d[2]]);
  for(const[a,b]of[[-1,-1],[1,-1],[1,1],[-1,1]]){
   for(let e=0;e<3;e++)M.p.push(c[e]+d[e]*r*(e===1?.75:1)+(u[e]*a+v[e]*b)*size);
   M.n.push(...nn);M.uv.push((a+1)/2,(b+1)/2)}
  M.i.push(base,base+1,base+2,base,base+2,base+3)
 }
}
/* tronco curvo com raiz alargada + galhos que terminam em tufos de folha */
function tree(h,rad,crown,cr,cards,seg){
 const B=mesh(),L=mesh(),bx=R(-.35,.35),bz=R(-.35,.35);
 const at=f=>[bx*f*f,h*f,bz*f*f];
 tube(B,[[0,0,1.8],[.06,h*.06,1.15],[.35,h*.35,.85],[.65,h*.65,.55],[.85,h*.85,.25]].map(([f,y,k])=>[...at(f).map((v,e)=>e===1?y:v),rad*k]),seg);
 for(const[x,y,z,s]of crown){
  const s0=at(Math.max(.35,y-.3)),end=[x*cr,h*y,z*cr];
  if(x||z)tube(B,[[...s0,rad*.45],[(s0[0]+end[0])/2,(s0[1]+end[1])/2+.25,(s0[2]+end[2])/2,rad*.28],[...end,rad*.1]],Math.max(4,seg-3));
  clump(L,end,cr*s,cards,cr*s*.6)
 }
 return{B,L}
}
const ROUND=[[0,.92,0,1],[.8,.72,.2,.75],[-.75,.75,-.25,.75],[.1,.7,-.85,.7],[-.2,.68,.85,.7]];
const TALL=[[0,1,0,.6],[.35,.84,0,.8],[-.35,.72,.2,.85],[.1,.58,-.4,.95],[-.1,.45,.35,1]];

/* ── Textura: pintada em canvas ── */
function paint(n,fn){const c=document.createElement('canvas');c.width=c.height=n;fn(c.getContext('2d'),n);return c.toDataURL()}
const leaves=cols=>paint(128,g=>{cols.forEach((col,l)=>{for(let k=0;k<26;k++){
 const t=R(0,TAU),d=Math.sqrt(R())*(46-l*9),x=64+Math.cos(t)*d-l*4,y=64+Math.sin(t)*d-l*6;
 g.save();g.translate(x,y);g.rotate(t);g.fillStyle=col;g.beginPath();g.ellipse(0,0,13,7,0,0,TAU);g.fill();g.restore()}})});
const bark=(base,dark,light)=>paint(128,(g,n)=>{g.fillStyle=base;g.fillRect(0,0,n,n);
 for(let k=0;k<70;k++){g.fillStyle=k%3?dark:light;const x=R(0,n),y=R(0,n),w=R(3,7),h=R(18,46);
  for(const ox of[-n,0,n])for(const oy of[-n,0,n]){g.beginPath();g.ellipse(x+ox,y+oy,w/2,h/2,0,0,TAU);g.fill()}}});
const flat=c=>paint(4,g=>{g.fillStyle=c;g.fillRect(0,0,4,4)});

/* ── Floresta ── */
const quads=(L)=>{const nq=L.p.length/12;return{nq,pos:i16(L.p,100),nor:i8(L.n),uv:i16(L.uv,2048),pat:b64(Uint8Array.from({length:nq*6},(_,i)=>[0,1,2,0,2,3][i%6]))}};
function forest(h,rad,crown,cr){
 const s=seed,hi=tree(h,rad,crown,cr,26,9);seed=s;const lo=tree(h,rad,crown,cr,1,5);
 const B=hi.B,T=lo.B;
 return{h,hx:rad,hz:rad,bark:{pos:i16(B.p,100),nor:i8(B.n),uv:i16(B.uv,2048),idx:b64(Uint16Array.from(B.i)),
  tpos:i16(T.p,100),tnor:i8(T.n),tuv:i16(T.uv,2048),tidx:b64(Uint16Array.from(T.i))},leaf:quads(hi.L)}
}
const TX={bark:bark('#8a5a3b','#6b4129','#a8754d'),leaf:leaves(['#3f7d3a','#64a83e','#a6d65a']),normal:flat('#8080ff'),rough:flat('#dddddd')};
O.treePack={tex:{hi:TX,lo:TX,bt:TX.leaf},   // o jogo lê tex.hi / tex.lo
 trees:{round:forest(5.4,.34,ROUND,2),tall:forest(7.6,.3,TALL,1.8),birch1:forest(6.2,.2,TALL,1.5),birch2:forest(5,.22,ROUND,1.5)}};

/* ── Cerejeiras ── */
const pack=M=>({pos:i16(M.p,100),nor:i8(M.n),uv:i16(M.uv,2048),idx:b64(Uint16Array.from(M.i))});
function cherry(h,cr){
 const s=seed,a=tree(h,.3,ROUND,cr,30,8);seed=s;const c=tree(h,.3,ROUND,cr,8,5);
 /* cartões do LOD longe maiores, pra copa não ficar rala */
 const P=c.L.p;for(let q=0;q<P.length;q+=12)for(let e=0;e<3;e++){const m=(P[q+e]+P[q+3+e]+P[q+6+e]+P[q+9+e])/4;for(let v=0;v<4;v++)P[q+v*3+e]=m+(P[q+v*3+e]-m)*1.7}
 return{h,hx:.3,hz:.3,lod:[{b:pack(a.B),l:pack(a.L)},{b:pack(c.B),l:pack(c.L)}]}
}
O.cherryPack={tex:{bark:bark('#6d4350','#4f2e3b','#916070'),leaf:leaves(['#d9628f','#f291b4','#ffd0df'])},trees:[cherry(4.6,2.3),cherry(5.6,2.6)]};

/* ── Deserto ── */
function cactus(g,build){
 const lod=[9,6].map(seg=>{const M=mesh();build(M,seg*2);
  return{p:i16(M.p,100),n:i8(M.n),c:b64(Uint8Array.from(M.c,v=>Math.round(v))),l:b64(new Uint8Array(M.p.length/3)),i:b64(Uint16Array.from(M.i))}});
 const M=mesh();build(M,12);let h=0,hx=0,hz=0;
 for(let i=0;i<M.p.length;i+=3){hx=Math.max(hx,Math.abs(M.p[i]));h=Math.max(h,M.p[i+1]);hz=Math.max(hz,Math.abs(M.p[i+2]))}
 return{g,h,hx,hz,lod}
}
const G=[76,148,92],G2=[112,170,84],PINK=[240,104,138],YEL=[250,205,80];
const bud=(M,x,y,z,r,col)=>tube(M,[[x,y-r*.3,z,r*.4],[x,y,z,r],[x,y+r*.6,z,.01]],6,col);
const saguaro=(M,s)=>{
 tube(M,[[0,0,0,.2],[0,.5,0,.25],[0,1.9,0,.23],[0,2.25,0,.17],[0,2.38,0,.01]],s,G,.14);
 for(const[d,y,t]of[[1,.9,1.8],[-1,1.25,1.95]])tube(M,[[0,y,0,.13],[d*.45,y+.02,0,.15],[d*.6,y+.25,0,.15],[d*.62,t,0,.13],[d*.62,t+.13,0,.01]],s,G,.14);
 bud(M,0,2.4,0,.11,PINK)};
const barrel=(M,s)=>{tube(M,[[0,0,0,.22],[0,.18,0,.4],[0,.45,0,.42],[0,.66,0,.27],[0,.73,0,.01]],s,G2,.18);bud(M,0,.76,0,.12,YEL)};
const pad=(M,s)=>{for(const[x,y,x2,y2,r]of[[0,0,0,.55,.24],[0,.45,.28,.9,.2],[0,.45,-.3,.82,.18]]){
 tube(M,[[x,y,0,.05],[(x*2+x2)/3,y+(y2-y)*.33,0,r],[(x+x2*2)/3,y+(y2-y)*.7,0,r*.9],[x2,y2,0,.02]],s,G2);bud(M,x2,y2+.04,0,.07,PINK)}};
const aloe=(M,s)=>{for(let k=0;k<9;k++){const a=k*2.4,r=k<5?.5:.26,y=k<5?.35:.65,c=Math.cos(a),n=Math.sin(a);
 tube(M,[[0,0,0,.09],[c*r*.55,y*.7,n*r*.55,.065],[c*r,y,n*r,.005]],Math.max(4,s/3),k<5?G:G2)}};
O.cactusPack={models:[cactus('saguaro',saguaro),cactus('barrel',barrel),cactus('pad',pad),cactus('aloe',aloe)]};
/* ── Árvores grandes (cada uma com silhueta própria) e arbustos ── */
const flatten=(L,from,cy,k)=>{for(let i=from+1;i<L.p.length;i+=3)L.p[i]=cy+(L.p[i]-cy)*k};
const tuft=(L,c,r,n,size,k=1)=>{const from=L.p.length;clump(L,c,r,n,size);flatten(L,from,c[1],k)};
const custom=(h,hx,build)=>{const s=seed,B=mesh(),L=mesh();build(B,L,1,9);const after=seed;seed=s;const T=mesh(),X=mesh();build(T,X,0,5);seed=after;
 return{h,hx,hz:hx,bark:{pos:i16(B.p,100),nor:i8(B.n),uv:i16(B.uv,2048),idx:b64(Uint16Array.from(B.i)),tpos:i16(T.p,100),tnor:i8(T.n),tuv:i16(T.uv,2048),tidx:b64(Uint16Array.from(T.i))},leaf:quads(L)}};
/* cartões embaralhados: o LOD usa só os primeiros, então precisam cobrir a copa inteira */
const mix=L=>{for(let q=L.p.length/12-1;q>0;q--){const j=Math.floor(R()*(q+1));for(const[k,w]of[['p',12],['n',12],['uv',8]]){const x=L[k].slice(q*w,q*w+w),y=L[k].slice(j*w,j*w+w);for(let e=0;e<w;e++){L[k][q*w+e]=y[e];L[k][j*w+e]=x[e]}}}};
const T=O.treePack.trees;
/* Ancião: três troncos torcidos, raízes à mostra e copa larga em guarda-chuva */
T.anciao=custom(12,1,(B,L,hq,seg)=>{
 for(let k=0;k<3;k++){const a=k*2.1,p=(r,t,y,w)=>[Math.cos(a+t)*r,y,Math.sin(a+t)*r,w];
  tube(B,[p(1,0,0,.6),p(.45,.7,2,.45),p(.35,1.6,4.5,.38),p(1.4,2,6.8,.3),p(3.2,2.1,8.6,.12)],seg)}
 for(let k=0;k<7;k++){const a=k*.9,c=Math.cos(a),n=Math.sin(a);tube(B,[[c*.6,1.1,n*.6,.32],[c*1.6,.3,n*1.6,.24],[c*2.8,-.05,n*2.8,.05]],Math.max(4,seg-3))}
 for(let k=0;k<11;k++){const a=k*2.4,r=k?1.5+k*.33:0;tuft(L,[Math.cos(a)*r,10.4-r*.35,Math.sin(a)*r],2,hq?22:1,1.25,.45)}
 mix(L)});
/* Pinheiro gigante: tronco reto e andares de galhos caídos */
T.pinheiro=custom(17,.7,(B,L,hq,seg)=>{
 tube(B,[[0,0,0,1],[0,1,0,.62],[0,9,0,.4],[0,16.5,0,.06]],seg);
 for(let j=0;j<8;j++){const y=4+j*1.6,r=4.2-j*.47,n=6;
  for(let k=0;k<n;k++){const a=k/n*TAU+j*.6,end=[Math.cos(a)*r*.75,y-.5,Math.sin(a)*r*.75];
   tube(B,[[0,y+.3,0,.14],[...end,.03]],4);tuft(L,end,r*.38,hq?6:1,r*.27,.35)}}
 tuft(L,[0,16.4,0],.6,hq?8:2,.55,1.6);mix(L)});
/* Salgueiro: galhos em arco e cortinas de folhas penduradas */
T.salgueiro=custom(9.5,.6,(B,L,hq,seg)=>{
 tube(B,[[0,0,0,.95],[.1,.8,0,.55],[-.3,3,.2,.45],[.2,5.5,0,.3]],seg);
 for(let k=0;k<8;k++){const a=k*.785+R(-.2,.2),c=Math.cos(a),n=Math.sin(a),r=R(2.8,3.8);
  tube(B,[[0,5,0,.2],[c*r*.5,8,n*r*.5,.12],[c*r,7,n*r,.04]],Math.max(4,seg-4));
  tuft(L,[c*r*.55,8,n*r*.55],1.3,hq?12:1,.85,.6);
  for(let j=0;j<(hq?14:3);j++){const q=r*R(.65,1.15),b=a+R(-.35,.35);tuft(L,[Math.cos(b)*q,R(3,6.8),Math.sin(b)*q],.3,1,.4,2.6)}}
 mix(L)});
/* Arbustos */
const bush=(h,spots,size)=>custom(h,.2,(B,L,hq)=>{for(const[x,y,z,r]of spots){tube(B,[[0,0,0,.09],[x*.7,y*.8,z*.7,.02]],4);tuft(L,[x,y,z],r,hq?14:2,r*size,.8)}mix(L)});
T.arbusto=bush(1.3,[[0,.7,0,.6],[.55,.45,.2,.45],[-.5,.45,-.2,.48],[0,.4,.55,.4]],.65);
T.moita=bush(.8,[[0,.35,0,.4],[.65,.28,0,.34],[-.65,.3,.1,.36],[.2,.28,-.6,.32],[-.2,.26,.6,.32]],.7);
T.arbustoAlto=bush(2,[[0,1.5,0,.5],[.25,.9,.1,.55],[-.25,.6,-.1,.6]],.62);

/* ── Pedras e toras: mesmas medidas das antigas, forma nova em tons chapados ── */
const u8=a=>b64(Uint8Array.from(a)),u16=a=>b64(Uint16Array.from(a));
function solid(e,rings,seg,fn,pal){
 const p=[],c=[],ix=[];
 for(let j=0;j<=rings;j++)for(let k=0;k<seg;k++){const[v,col]=fn(j/rings,k/seg*TAU,j,k);p.push(...v);c.push(col)}
 for(let j=0;j<rings;j++)for(let k=0;k<seg;k++){const a=j*seg+k,b=j*seg+(k+1)%seg;ix.push(a,a+seg,b,b,a+seg,b+seg)}
 Object.assign(e,{p:i16(p,100),c:u8(c),i:u16(ix),pal,nv:p.length/3,ni:ix.length})}
for(const e of((O.pack||{}).rocks||[]))solid(e,6,10,(f,t,j)=>{
 const r=j===0?.75:j===6?0:Math.sin(Math.PI*(.2+f*.8))*.45+.62,q=r*R(.82,1.12),y=e.h*f*(j===6?1:R(.92,1.05));
 return[[Math.cos(t)*e.hx*q,y,Math.sin(t)*e.hz*q],f>.72?(R()<.7?3:2):f>.35?(R()<.7?1:2):0]},[[96,100,118],[138,142,156],[176,178,186],[112,156,76]]);
for(const e of((O.logPack||{}).logs||[])){
 const up=e.h>Math.max(e.hx,e.hz),alongX=e.hx>e.hz;
 const prof=[[0,0],[0,.55],[0,1],[.5,.93],[1,1],[1,.55],[1,0]];
 solid(e,6,10,(f,t,j,k)=>{
  const[a,r]=prof[j],end=j<2||j>4,col=end?(j===1||j===5?4:2):(k%2?0:1),g=r*(end||k%2?1:1.1);
  if(up)return[[Math.cos(t)*e.hx*g*(a?.75:1),a*e.h,-Math.sin(t)*e.hz*g*(a?.75:1)],col];
  const L=alongX?e.hx:e.hz,w=alongX?e.hz:e.hx,l=(a*2-1)*L,y=e.h/2+Math.sin(t)*e.h/2*g,s=Math.cos(t)*w*g;
  return[alongX?[l,y,s]:[-s,y,l],col]},[[88,56,40],[130,86,54],[214,170,112],[160,116,72],[170,122,76]])}

/* ── Chão pintado: R = grama, G = areia (170 = brilho neutro) ── */
O.chao=()=>{const n=256,c=document.createElement('canvas');c.width=c.height=n;const g=c.getContext('2d');
 const L=[0,1].map(()=>{const x=document.createElement('canvas');x.width=x.height=n;return x.getContext('2d')});
 const wrap=fn=>{for(const ox of[-n,0,n])for(const oy of[-n,0,n])fn(ox,oy)};
 const [G,A]=L,gray=v=>`rgb(${v},${v},${v})`;
 G.fillStyle=A.fillStyle=gray(168);G.fillRect(0,0,n,n);A.fillRect(0,0,n,n);
 for(let k=0;k<60;k++){const x=R(0,n),y=R(0,n),r=R(10,26);G.fillStyle=gray(k%2?150:188);wrap((a,b)=>{G.beginPath();G.ellipse(x+a,y+b,r,r*.7,0,0,TAU);G.fill()})}
 for(let k=0;k<150;k++){const x=R(0,n),y=R(0,n),h=R(7,13);G.fillStyle=gray(k%4?215:125);wrap((a,b)=>{for(const d of[-4,0,4]){G.beginPath();G.moveTo(x+a+d-2,y+b);G.lineTo(x+a+d*1.8,y+b-h);G.lineTo(x+a+d+2,y+b);G.fill()}})}
 for(const[dy,w,v]of[[0,7,205],[6,4,135]]){A.strokeStyle=gray(v);A.lineWidth=w;for(let r=0;r<8;r++)wrap((a,b)=>{A.beginPath();for(let x=0;x<=n;x+=8){const y=r*32+dy+Math.sin(x/n*TAU*2+r*.8)*7;A[x?'lineTo':'moveTo'](x+a,y+b)}A.stroke()})}
 const d=G.getImageData(0,0,n,n),e=A.getImageData(0,0,n,n).data;for(let i=0;i<d.data.length;i+=4){d.data[i+1]=e[i];d.data[i+2]=128}
 g.putImageData(d,0,0);return c};

/* ── Dunas em meia-lua, cristas marcadas ── */
if(O.dunePack){const n=O.dunePack.n,a=new Uint8Array(n*n);
 for(let y=0;y<n;y++)for(let x=0;x<n;x++){const u=x/n*TAU,v=y/n*TAU,
  ph=((v*2+Math.sin(u*2)*1.3+Math.sin(u*3+v)*.5)/TAU%1+1)%1,
  crest=ph<.72?Math.pow(ph/.72,1.6):Math.pow((1-ph)/.28,1.3);
  a[y*n+x]=Math.round(255*crest*(.55+.45*(.5+.5*Math.sin(u+1.7)*Math.cos(v)))) }
 O.dunePack.d=b64(a)}
})();

