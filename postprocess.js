/* Open World Mayhem — céu, sol e lua com bloom real, tone mapping e correção sRGB no passe final.

   Por que o bloom antigo não funcionava: nas builds "examples/js" do three r128 as classes ficam em
   THREE.EffectComposer / THREE.UnrealBloomPass etc., não em variáveis globais — então a checagem
   typeof EffectComposer sempre dava "undefined" e o bloom nunca era criado. */
(()=>{
const {$,S,R,scene,cam}=OWM;

R.shadowMap.enabled=true;R.shadowMap.type=OWM.touch?THREE.PCFShadowMap:THREE.PCFSoftShadowMap;   // celular: PCF (mais barato)
R.shadowMap.autoUpdate=false;   // o mapa de sombra é regerado só em updateShadowFrame (~30 Hz), via R.shadowMap.needsUpdate
const TONES=[THREE.NoToneMapping,THREE.LinearToneMapping,THREE.ReinhardToneMapping,THREE.CineonToneMapping,THREE.ACESFilmicToneMapping];

const DAY_DURATION=600;           // ciclo completo de 10 min → 5 min de dia e 5 min de noite
let dayTime=0.15;                 // começa de manhã
const SUN_DIST=75;

/* Bloom: só o que passa de "threshold" brilha. Materiais normais (com tone mapping) ficam abaixo de 1;
   sol (~5) e lua (~2.7) são HDR e passam. */
const BLOOM={strength:.9,radius:.6,threshold:1.9,knee:.01};   // knee = largura do "ombro" do filtro (smoothWidth): do threshold até threshold+knee o bloom entra gradualmente

/* ---------- Visual baseado no print do Skibidi Toilet: Blockade Battlefront ----------
   Do print: céu azul-claro com nuvens brancas, horizonte enevoado cinza-azulado (prédios ainda visíveis ao longe),
   grama verde bem viva, luz ambiente alta e sombras suaves (nada preto), cores limpas de Roblox.
   RBX.on=false volta ao visual antigo. */
const RBX={on:true,sat:1.18,contrast:1.04,exposure:1.04,vib:.25,tint:[1.01,1.0,.99],ambBoost:1.04,ambFloor:.22,sunBoost:1.18,fogK:.9,
 glow:true};   // glow: bloom forte em tudo que é bem brilhante (telas/lentes/emissivos), como no 2º print. Custa FPS — false desliga.
/* Bloom pega brilho MÉDIO (não só HDR): threshold em luminância linear (~.45 ≈ cinza-claro) com ombro largo (.4), então o bloom começa suave em ~.45 e fica cheio em ~.85.
   Pra pegar menos coisa suba BLOOM.threshold; pra pegar mais, baixe. Obs.: azul/roxo puros têm pouca luminância — por isso os emissivos/efeitos roxos do drone são HDR (cor > 1). */
if(RBX.on&&RBX.glow){BLOOM.threshold=.45;BLOOM.knee=.4;BLOOM.strength=.85;BLOOM.radius=.75}
/* BLOOM CONFIGURÁVEL: os valores vêm de S.bloomStr (intensidade, %), S.bloomRad (raio, %), S.bloomThr (limiar de brilho, %) e S.bloomKnee (suavidade, %).
   Padrões mais fortes que os antigos pra o bloom ser claramente visível. O editor de Shaders (setFx) só MULTIPLICA intensidade/raio quando ele está ligado. */
console.log('[OWM] postprocess.js carregado (bloom v2)');
if(S.bloom===undefined||S.bloom===null||isNaN(Number(S.bloom)))S.bloom=1;
if(S.bloomVer!==3){S.bloomVer=3;S.bloomStr=150;S.bloomRad=70;S.bloomThr=70;S.bloomKnee=60}   // bloom novo: limiar 1.0 (só HDR/emissivo), ombro suave; valores antigos eram pro UnrealBloomPass   // sem valor salvo = ligado (antes ficava undefined → useComposer() falso → bloom nunca rodava)
let fxBK=1,fxBR=1,bloomWhy='';
function bloomRead(){
 const g=(k,d)=>{const v=Number(S[k]);return S[k]===undefined||S[k]===null||isNaN(v)?d:v};
 BLOOM.strength=g('bloomStr',150)/100;BLOOM.radius=Math.max(.05,Math.min(1,g('bloomRad',70)/100));
 BLOOM.threshold=Math.max(0,g('bloomThr',70)/100);BLOOM.knee=Math.max(.01,Math.min(1,g('bloomKnee',60)/100));
}

/* ---------- Céu ---------- */
const skyMat=new THREE.ShaderMaterial({
 side:THREE.BackSide,depthWrite:false,fog:false,
 uniforms:{topColor:{value:new THREE.Color(0x3f88dc)},bottomColor:{value:new THREE.Color(0xb4c8dc)},
  cloudColor:{value:new THREE.Color(0xffffff)},cloudShade:{value:new THREE.Color(0xb4c3d8)},cloudAmt:{value:1},cloudTime:{value:0},sunD:{value:new THREE.Vector3(0,1,0)},sunAmt:{value:0}},
 vertexShader:`varying vec3 vW;varying vec3 vL;void main(){vec4 wp=modelMatrix*vec4(position,1.0);vW=wp.xyz;vL=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);gl_Position.z=gl_Position.w;}`,
 fragmentShader:`uniform vec3 topColor;uniform vec3 bottomColor;uniform vec3 cloudColor;uniform vec3 cloudShade;uniform float cloudAmt;uniform float cloudTime;uniform vec3 sunD;uniform float sunAmt;varying vec3 vW;varying vec3 vL;
 float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
 float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1.,0.)),f.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),f.x),f.y);}
 float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+vec2(17.1,9.3);a*=.5;}return s;}
 void main(){
  float h=normalize(vW).y;float f=pow(max(0.,h),0.6);
  vec3 col=mix(bottomColor,topColor,f);
  float sd=max(dot(normalize(vL),sunD),0.);
  vec3 halo=vec3(1.,.62,.30)*sunAmt;
  col+=halo*(pow(sd,6.)*.10+pow(sd,48.)*.22);
  float hc=normalize(vL).y;
  if(hc>0.){
   vec2 uv=normalize(vL).xz/(hc+.14)*1.35+vec2(cloudTime*.018,cloudTime*.007);
   float n=fbm(uv);
   float dens=smoothstep(.47,.80,n);
   float under=smoothstep(.55,.95,fbm(uv+vec2(.07,.05)*2.));
   vec3 cc=mix(cloudColor,cloudShade,under*.75);
   float fade=smoothstep(.03,.28,hc);
   cc+=halo*pow(sd,10.)*(1.-dens)*.7;   // borda prateada/dourada perto do sol
   col=mix(col,cc,dens*fade*cloudAmt);
  }
  gl_FragColor=vec4(col,1.0);}`
});
const skyDome=new THREE.Mesh(new THREE.SphereGeometry(95,32,16),skyMat);
skyDome.frustumCulled=false;skyDome.renderOrder=10;   /* depois dos opacos (maior renderOrder opaco é 5), com z=w no vértice (profundidade 1.0): terreno além do raio da cúpula continua na frente, e o early-z pula o fbm onde já há geometria */
scene.add(skyDome);

/* ---------- Glow suave (sprite aditivo) — sempre ligado; é o brilho do sol/lua quando não há bloom ---------- */
const glowTex=(()=>{
 const c=document.createElement('canvas');c.width=c.height=128;const g=c.getContext('2d');
 const gr=g.createRadialGradient(64,64,0,64,64,64);
 gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.12,'rgba(255,255,255,.55)');
 gr.addColorStop(.35,'rgba(255,255,255,.16)');gr.addColorStop(.65,'rgba(255,255,255,.04)');gr.addColorStop(1,'rgba(255,255,255,0)');
 g.fillStyle=gr;g.fillRect(0,0,128,128);
 return new THREE.CanvasTexture(c);
})();
function mkGlow(r,g,b,size,opacity){
 const m=new THREE.SpriteMaterial({map:glowTex,color:new THREE.Color(r,g,b),transparent:true,opacity,
  blending:THREE.AdditiveBlending,depthWrite:false,fog:false,toneMapped:false});
 const s=new THREE.Sprite(m);s.scale.set(size,size,1);s.renderOrder=6;s.frustumCulled=false;s.userData.size=size;
 return s;
}

/* ---------- SOL (HDR) ---------- */
const sunMat=new THREE.MeshBasicMaterial({color:0xffffff,fog:false,toneMapped:false});
sunMat.color.setRGB(5,4.5,3);
const sunMesh=new THREE.Mesh(new THREE.SphereGeometry(6,32,32),sunMat);
sunMesh.renderOrder=5;sunMesh.frustumCulled=false;scene.add(sunMesh);
const sunGlow=mkGlow(1,.78,.42,46,.9);sunMesh.add(sunGlow);

/* ---------- LUA (HDR) ---------- */
const moonMat=new THREE.MeshBasicMaterial({color:0xffffff,fog:false,toneMapped:false});
moonMat.color.setRGB(2.5,2.7,3.2);
const moonMesh=new THREE.Mesh(new THREE.SphereGeometry(4.5,24,24),moonMat);
moonMesh.renderOrder=5;moonMesh.frustumCulled=false;scene.add(moonMesh);
const moonGlow=mkGlow(.55,.68,1,30,.7);moonMesh.add(moonGlow);

/* ---------- Estrelas ---------- */
const starVerts=[];
for(let i=0;i<800;i++){
 const r=85+Math.random()*10,th=Math.random()*Math.PI*2,ph=Math.acos(2*Math.random()-1);
 starVerts.push(r*Math.sin(ph)*Math.cos(th),r*Math.cos(ph),r*Math.sin(ph)*Math.sin(th));
}
const starGeo=new THREE.BufferGeometry();
starGeo.setAttribute('position',new THREE.Float32BufferAttribute(starVerts,3));
const starMat=new THREE.PointsMaterial({color:0xffffff,size:0.3,sizeAttenuation:false,transparent:true,opacity:0,fog:false,toneMapped:false});
const stars=new THREE.Points(starGeo,starMat);
stars.frustumCulled=false;stars.renderOrder=4;scene.add(stars);

/* Sol, lua e estrelas sempre ATRÁS do horizonte (profundidade quase máxima): sem isso apareceriam na frente das montanhas distantes. */
const behindAll=sh=>{sh.vertexShader=sh.vertexShader.replace('#include <fog_vertex>','#include <fog_vertex>\ngl_Position.z=gl_Position.w*0.999995;')};
for(const m of [sunMat,sunGlow.material,moonMat,moonGlow.material,starMat])m.onBeforeCompile=behindAll;

/* ---------- Luzes ---------- */
const hemi=new THREE.HemisphereLight(0xdcecff,0xa8a08a,0.9);scene.add(hemi);
const sunLight=new THREE.DirectionalLight(0xfff2dc,1.2);
sunLight.castShadow=true;sunLight.shadow.mapSize.set(2048,2048);
const sc=sunLight.shadow.camera;
sc.left=sc.bottom=-35;sc.right=sc.top=35;sc.near=1;sc.far=200;
sc.updateProjectionMatrix();
sunLight.shadow.bias=-0.0004;sunLight.shadow.normalBias=0.03;
scene.add(sunLight);scene.add(sunLight.target);

/* ---------- NÉVOA VOLUMÉTRICA ----------
   Passe de raymarching em tela cheia, antes do bloom (tudo em linear/HDR). Reconstrói a posição de mundo pela textura de
   profundidade e marcha do olho até a superfície acumulando: densidade (camada rente ao chão + ruído 3D com vento) ×
   luz (ambiente = cor do horizonte; sol com fase Henyey-Greenstein → raios de luz; no nível "Alta" o shadow map do sol
   recorta os raios entre as árvores). Níveis: S.vfog 0=desligada, 1=normal (menos passos, sem sombras), 2=alta. */
const FOG_FRAG=`
uniform sampler2D tDepth;uniform sampler2D tShadow;uniform vec2 lowSize;uniform vec2 fullSize;
uniform mat4 projInv;uniform mat4 camWorld;uniform mat4 shadowMat;
uniform vec3 camPos;uniform vec3 fogCol;uniform vec3 sunDir;uniform vec3 sunCol;
uniform float time;uniform float dens;uniform float hFall;uniform float baseY;uniform float maxDist;uniform float nearD;uniform float useShadow;
uniform int steps;uniform int octaves;uniform float sand;uniform vec2 sandDir;uniform float volK;
varying vec2 vUv;
const float UnpackDownscale=255./256.;
const vec3 PackFactors=vec3(256.*256.*256.,256.*256.,256.);
const vec4 UnpackFactors=vec4(UnpackDownscale/PackFactors.x,UnpackDownscale/PackFactors.y,UnpackDownscale/PackFactors.z,UnpackDownscale);
float unpackDepth(vec4 v){return dot(v,UnpackFactors);}
float hash3(vec3 p){p=fract(p*0.3183099+vec3(.1,.2,.3));p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vnoise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(hash3(i),hash3(i+vec3(1.,0.,0.)),f.x),mix(hash3(i+vec3(0.,1.,0.)),hash3(i+vec3(1.,1.,0.)),f.x),f.y),
            mix(mix(hash3(i+vec3(0.,0.,1.)),hash3(i+vec3(1.,0.,1.)),f.x),mix(hash3(i+vec3(0.,1.,1.)),hash3(i+vec3(1.,1.,1.)),f.x),f.y),f.z);}
float density(vec3 p,float dt){
 float h=max(p.y-baseY,0.);
 float layer=exp(-h*hFall)+0.05*exp(-h*0.025);                      // camada de névoa rente ao chão + neblina fina no ar
 float base=0.;
 if(dens*layer*1.7*dt>=1e-5){                                        // abaixo do corte: pula o ruído 3D (resultado idêntico)
  vec3 q=p*0.085+vec3(time*0.035,0.,time*0.02);                      // vento
  float n=vnoise(q);if(octaves>1)n=n*0.65+vnoise(q*2.3+vec3(7.1,3.7,1.3))*0.35;
  base=dens*layer*(0.3+1.4*n);
 }
 if(sand>0.001){                                                     // tempestade de areia: massas de poeira carregadas pelo vento
  vec3 qs=p*vec3(.06,.1,.06)-vec3(sandDir.x,0.,sandDir.y)*time*.9;
  float ns=vnoise(qs);if(octaves>1)ns=ns*.7+vnoise(qs*2.9+vec3(3.1,8.2,5.4))*.3;
  base+=sand*(.05+.20*ns)*(.55+.45*exp(-h*.03));                     // bolsões mais claros, rajadas mais densas; sobe alto, mas é mais densa perto do chão
 }
 return base;
}
float shadowAt(vec3 p){
 if(useShadow<0.5)return 1.;
 vec4 s=shadowMat*vec4(p,1.);s.xyz/=s.w;
 if(s.x<0.||s.x>1.||s.y<0.||s.y>1.||s.z>1.)return 1.;
 return step(s.z-0.0008,unpackDepth(texture2D(tShadow,s.xy)));
}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
 vec2 ij=floor(vUv*lowSize);
 float d=texture2D(tDepth,(ij*2.+.5)/fullSize).x;                      // profundidade do 1º texel do bloco 2x2 (o composite lê o mesmo)
 vec4 vf=projInv*vec4(vUv*2.-1.,1.,1.);vf/=vf.w;
 vec3 dv=normalize(vf.xyz);
 vec3 dir=normalize((camWorld*vec4(dv,0.)).xyz);
 float L=maxDist;
 if(d<0.99999){vec4 zv=projInv*vec4(0.,0.,d*2.-1.,1.);L=min((-zv.z/zv.w)/max(-dv.z,1e-4),maxDist);}
 if(!(L>0.)||L>1e5||L<=nearD){gl_FragColor=vec4(0.,0.,0.,1.);return;}   // NÉVOA DE BORDA: tudo que está mais perto que nearD (a parte renderizada) sai sem nenhum passo de raymarch
 float band=L-nearD;
 float sl=(maxDist-nearD)/float(steps);int ns=int(clamp(ceil(band/sl),3.,float(steps)));   // passo fixo na faixa; trechos curtos usam menos amostras
 float dt=band/float(ns),j=ign(gl_FragCoord.xy);
 float cs=dot(dir,sunDir),g=0.55;
 float ph=(1.-g*g)/(4.*3.14159265*pow(max(1.+g*g-2.*g*cs,1e-3),1.5));   // Henyey-Greenstein
 float T=1.;vec3 acc=vec3(0.);
 for(int i=0;i<48;i++){
  if(i>=ns||T<0.02)break;
  vec3 p=camPos+dir*(nearD+(float(i)+j)*dt);
  float dn=density(p,dt)*dt;if(dn<1e-5)continue;
  vec3 lit=fogCol+sunCol*(0.05+1.0*ph*volK)*shadowAt(p);   // volK = intensidade da luz volumétrica (shaders.js)
  float e=exp(-dn);acc+=T*(1.-e)*lit;T*=e;
 }
 if(!(acc.r<1e5&&acc.g<1e5&&acc.b<1e5&&acc.r>=0.&&acc.g>=0.&&acc.b>=0.&&T>=0.&&T<=1.0001)){acc=vec3(0.);T=1.;}   // NaN/Inf nunca chegam no bloom
 gl_FragColor=vec4(acc,T);
}`;
const FOG_COMP=`
uniform sampler2D tDiffuse;uniform sampler2D tFog;uniform sampler2D tDepth;uniform mat4 projInv;uniform vec2 lowSize;uniform vec2 fullSize;
varying vec2 vUv;
float linZ(float d){if(d>=0.99999)return 60000.;vec4 v=projInv*vec4(0.,0.,d*2.-1.,1.);return -v.z/v.w;}
void main(){
 vec3 col=texture2D(tDiffuse,vUv).rgb;
 float dF=linZ(texture2D(tDepth,vUv).x);
 vec2 q=vUv*fullSize*.5-.5;vec2 i0=floor(q);vec2 f=q-i0;
 vec4 acc=vec4(0.);float ws=0.;
 for(int j=0;j<2;j++)for(int k=0;k<2;k++){
  vec2 ij=clamp(i0+vec2(float(k),float(j)),vec2(0.),lowSize-1.);
  float dL=linZ(texture2D(tDepth,(ij*2.+.5)/fullSize).x);
  vec4 fg=texture2D(tFog,(ij+.5)/lowSize);
  float wb=(k==0?1.-f.x:f.x)*(j==0?1.-f.y:f.y);
  float w=wb/(0.002+abs(dF-dL)/max(dF,1.));                       // amostras de outra superfície (árvore x fundo) quase não contam
  acc+=fg*w;ws+=w;
 }
 vec4 fg=acc/max(ws,1e-6);
 gl_FragColor=vec4(col*fg.a+fg.rgb,1.);
}`;
const FOG_VERT=`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`;
/* FXAA (passe opcional S.aa, depois do passe final): trabalha em sRGB já com tone mapping, então a luminância é perceptual. Pixels sem contraste local
   saem IDÊNTICOS (retorno antecipado); só as bordas são suavizadas. O WebGLMultisampleRenderTarget do r128 não resolve a depthTexture (a névoa precisa dela) e
   é frágil entre navegadores, por isso FXAA em vez de MSAA. */
const FXAA_FRAG=`
uniform sampler2D tDiffuse;uniform vec2 rcp;varying vec2 vUv;
float lum(vec3 c){return dot(c,vec3(.299,.587,.114));}
void main(){
 vec3 cM=texture2D(tDiffuse,vUv).rgb;
 vec3 cNW=texture2D(tDiffuse,vUv+vec2(-1.,-1.)*rcp).rgb,cNE=texture2D(tDiffuse,vUv+vec2(1.,-1.)*rcp).rgb;
 vec3 cSW=texture2D(tDiffuse,vUv+vec2(-1.,1.)*rcp).rgb,cSE=texture2D(tDiffuse,vUv+vec2(1.,1.)*rcp).rgb;
 float lM=lum(cM),lNW=lum(cNW),lNE=lum(cNE),lSW=lum(cSW),lSE=lum(cSE);
 float lMin=min(lM,min(min(lNW,lNE),min(lSW,lSE))),lMax=max(lM,max(max(lNW,lNE),max(lSW,lSE)));
 if(lMax-lMin<max(.0625,lMax*.25)){gl_FragColor=vec4(cM,1.);return;}
 vec2 dir=vec2(-((lNW+lNE)-(lSW+lSE)),((lNW+lSW)-(lNE+lSE)));
 float red=max((lNW+lNE+lSW+lSE)*.03125,.0078125);
 dir=clamp(dir/(min(abs(dir.x),abs(dir.y))+red),-8.,8.)*rcp;
 vec3 a=.5*(texture2D(tDiffuse,vUv+dir*(1./3.-.5)).rgb+texture2D(tDiffuse,vUv+dir*(2./3.-.5)).rgb);
 vec3 b=a*.5+.25*(texture2D(tDiffuse,vUv-dir*.5).rgb+texture2D(tDiffuse,vUv+dir*.5).rgb);
 float lB=lum(b);
 gl_FragColor=vec4((lB<lMin||lB>lMax)?a:b,1.);
}`;

/* ---------- GOD RAYS (raios crepusculares) — passe PRÓPRIO, independente da névoa volumétrica ----------
   Dois termos, somados no passe final (HDR linear, antes do tone map), calculados em METADE da resolução num alvo 8 bits (r e g):
   · r = TELA — "Volumetric Light Scattering as a Post-Process", Kenny Mitchell, GPU Gems 3 (cap. 13): marcha em espaço de tela até o sol somando
     o céu aberto (profundidade = 1) com decaimento; feixes longos entre árvores/montanhas. Só existe com o sol na frente da câmera.
   · g = MUNDO — raymarch do olho até a superfície usando o shadow map do sol (luz espalhada só onde o ponto está iluminado, fase Henyey-Greenstein
     suave): os feixes aparecem em QUALQUER direção, inclusive de costas pro sol, e acompanham as sombras das árvores. Usa meio fino e uniforme (sem
     ruído de névoa), por isso não depende da névoa volumétrica. Alcance = área do shadow map (~35 m ao redor do jogador). */
const GOD_FRAG=`
uniform sampler2D tDepth;uniform sampler2D tShadow;uniform vec2 sunP;uniform float sunR;uniform float aspect;uniform int steps;uniform float decay;uniform float sunOn;
uniform mat4 projInv;uniform mat4 camWorld;uniform mat4 shadowMat;uniform vec3 camPos;uniform vec3 sunDir;uniform float useShadow;uniform float maxDist;uniform int wsteps;uniform float wDens;
varying vec2 vUv;
const float UnpackDownscale=255./256.;
const vec3 PackFactors=vec3(256.*256.*256.,256.*256.,256.);
const vec4 UnpackFactors=vec4(UnpackDownscale/PackFactors.x,UnpackDownscale/PackFactors.y,UnpackDownscale/PackFactors.z,UnpackDownscale);
float unpackDepth(vec4 v){return dot(v,UnpackFactors);}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float skyAt(vec2 sp){
 vec2 d=(sp-sunP)*vec2(aspect,1.);
 if(dot(d,d)<sunR*sunR)return 1.;                                   // o disco do sol escreve profundidade: conta como céu
 if(sp.x<0.||sp.x>1.||sp.y<0.||sp.y>1.)return 1.;                   // fora da tela: assume céu aberto
 return step(0.99999,texture2D(tDepth,sp).x);
}
float litAt(vec3 p){   // 1 = iluminado, 0 = na sombra; fora do shadow map devolve -1 (sem informação)
 vec4 s=shadowMat*vec4(p,1.);s.xyz/=s.w;
 if(s.x<0.||s.x>1.||s.y<0.||s.y>1.||s.z>1.)return -1.;
 return step(s.z-0.0008,unpackDepth(texture2D(tShadow,s.xy)));
}
void main(){
 float j=ign(gl_FragCoord.xy);
 float rScreen=0.;
 if(sunOn>0.5){
  vec2 d=sunP-vUv;float dist=length(d*vec2(aspect,1.));
  vec2 stp=d*0.97/float(steps);
  float acc=0.,w=1.,tot=0.;
  for(int i=0;i<40;i++){if(i>=steps)break;acc+=skyAt(vUv+stp*(float(i)+j))*w;tot+=w;w*=decay;}
  acc/=max(tot,1e-4);
  float fall=1.-smoothstep(0.,1.2,dist);fall*=fall;                  // mais forte perto do sol
  rScreen=pow(acc,1.35)*fall*(1.-0.8*skyAt(vUv));                    // no próprio céu quase não soma
 }
 float gWorld=0.;
 if(useShadow>0.5){
  float dd=texture2D(tDepth,vUv).x;
  vec4 vf=projInv*vec4(vUv*2.-1.,1.,1.);vf/=vf.w;vec3 dv=normalize(vf.xyz);
  vec3 dir=normalize((camWorld*vec4(dv,0.)).xyz);
  float L=maxDist;
  if(dd<0.99999){vec4 zv=projInv*vec4(0.,0.,dd*2.-1.,1.);L=min((-zv.z/zv.w)/max(-dv.z,1e-4),maxDist);}
  float N=float(wsteps),lit=0.,tot=0.;
  /* passos NÃO uniformes (mais densos perto da câmera, onde os feixes são mais visíveis e os troncos finos precisam de amostra fina) */
  for(int i=0;i<40;i++){
   if(i>=wsteps)break;
   float u=(float(i)+j)/N,t=L*pow(u,1.6),dt=L*1.6*pow(max(u,1e-3),.6)/N;
   float l=litAt(camPos+dir*t);
   if(l>=0.){float fadeT=1.-smoothstep(maxDist*.6,maxDist,t);lit+=l*dt*fadeT;tot+=dt*fadeT;}   // fora do shadow map não conta; some com a distância
  }
  float frac=lit/max(tot,1e-4);                                       // fração do raio que está iluminada (0..1)
  float cs=dot(dir,sunDir),g=.6;
  float ph=(1.-g*g)/(4.*3.14159265*pow(max(1.+g*g-2.*g*cs,1e-3),1.5));
  float k=.45+.55*clamp(ph*12.566/2.5,0.,1.);                         // fase: mais forte olhando pro sol, mas nunca zera
  float medium=1.-exp(-tot*.05);                                      // meio fino embutido neste efeito (não usa a névoa do jogo)
  gWorld=clamp(pow(frac,2.2)*medium*k*wDens,0.,1.);                   // expoente alto = contraste forte entre coluna iluminada e sombra
 }
 gl_FragColor=vec4(rScreen,gWorld,0.,1.);
}`;
/* NÉVOA DE BORDA: a névoa só existe onde o jogo deixa de renderizar. Distância de renderização = FARW (S.dist chunks × 16 m):
   · EDGE_NEAR..EDGE_FAR (fração de FARW) = rampa da névoa de hardware (scene.fog, de graça no shader dos materiais);
   · o raymarch volumétrico só marcha de EDGE_NEAR×FARW até o fim: pixels cuja superfície está antes disso nem entram no laço.
   Tempestade de areia / cerejeiral puxam o início pra perto da câmera (volta ao alcance antigo de 110 m), então o clima continua igual. */
const EDGE_NEAR=.8,EDGE_FAR=.985;
const FOG={dens:.0085*(RBX.on?RBX.fogK:1),hFall:.11,maxDist:110};
let godPass=null,godTex=null,fxGod=0;const _gc=new THREE.Color();
let fxAmb=1,fxSunI=1,fxVol=1,fxFogK=1,todLock=-1;   // luz global do jogador (shaders.js): ambiente, sol, luz volumétrica, densidade da névoa, hora fixa (-1 = ciclo normal)
let FARW=160,fogSteps=10,fogPass=null,fogBroken=false,fogChecks=0,fogTime=0,groundY=14,baseYs=14,fogAmt=1;
const _cp=new THREE.Vector3(),_sd=new THREE.Vector3(),_sc=new THREE.Color();

/* ---------- BLOOM (cena HDR em half-float → bloom → tone/sRGB) ---------- */
let composer=null,bloomPass=null,finPass=null,aaPass=null,heatV=0,heatT=0,bloomWant=true,fxOn=false,fxRays=0;   // fxOn/fxRays: sistema de shaders do jogador (shaders.js)

/* confirma que a GPU consegue renderizar em half-float (senão a tela ficaria preta) */
function hdrTargetOk(){
 try{
  ['EXT_color_buffer_float','EXT_color_buffer_half_float'].forEach(n=>{if(R.extensions.has(n))R.extensions.get(n)});
  const t=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter});
  R.setRenderTarget(t);
  const gl=R.getContext(),ok=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
  R.setRenderTarget(null);t.dispose();
  return ok;
 }catch(e){try{R.setRenderTarget(null)}catch(_){}return false}
}

function bloomSync(){   // aplica BLOOM (+ multiplicadores do editor de Shaders) no passe
 if(!bloomPass)return;bloomRead();
 bloomPass.strength=BLOOM.strength*fxBK;bloomPass.radius=Math.max(.05,Math.min(1,BLOOM.radius*fxBR));bloomPass.threshold=BLOOM.threshold;
 if(bloomPass.highPassUniforms&&bloomPass.highPassUniforms.smoothWidth)bloomPass.highPassUniforms.smoothWidth.value=BLOOM.knee;
}

/* ---------- OCLUSÃO DE AMBIENTE (SSAO em meia resolução) ----------
   Escurece cantos, pés de objetos e frestas. 1) calcula AO pela profundidade (amostragem em espiral); 2) desfoca respeitando bordas;
   3) MULTIPLICA direto no buffer da cena (antes da névoa). needsSwap=false: os passes seguintes continuam lendo a profundidade certa. */
const AO_VS='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const AO_HEAD=`uniform sampler2D tDepth;uniform mat4 proj;uniform mat4 projInv;varying vec2 vUv;
vec3 viewPos(vec2 uv){float d=texture2D(tDepth,uv).x;vec4 v=projInv*vec4(uv*2.-1.,d*2.-1.,1.);return v.xyz/v.w;}`;
const AO_FRAG=AO_HEAD+`
uniform vec2 texel;uniform float radius;uniform float strength;
void main(){
 if(texture2D(tDepth,vUv).x>=0.99999){gl_FragColor=vec4(1.);return;}
 vec3 P=viewPos(vUv);float dist=-P.z;
 if(dist>60.){gl_FragColor=vec4(1.);return;}
 vec3 r=viewPos(vUv+vec2(texel.x,0.))-P,l=P-viewPos(vUv-vec2(texel.x,0.));
 vec3 u=viewPos(vUv+vec2(0.,texel.y))-P,b=P-viewPos(vUv-vec2(0.,texel.y));
 vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l,abs(u.z)<abs(b.z)?u:b));
 vec2 rad=min(vec2(proj[0][0],proj[1][1])*radius*.5/dist,vec2(.12));
 float a=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2831;
 float occ=0.;
 for(int i=0;i<12;i++){
  float f=(float(i)+.5)/12.,ang=a+float(i)*2.39996;
  vec3 v=viewPos(vUv+vec2(cos(ang),sin(ang))*rad*f)-P;
  float d2=dot(v,v);
  occ+=max(dot(v,N)-.025-dist*.002,0.)/(d2+.08)*smoothstep(radius*radius*2.,0.,d2);
 }
 float ao=clamp(1.-occ/12.*strength,.3,1.);
 gl_FragColor=vec4(vec3(mix(ao,1.,smoothstep(35.,60.,dist))),1.);
}`;
const AO_BLUR=AO_HEAD+`
uniform sampler2D tAO;uniform vec2 aoTexel;
void main(){
 float z=viewPos(vUv).z,sum=0.,ws=0.;
 for(int x=-2;x<2;x++)for(int y=-2;y<2;y++){
  vec2 uv=vUv+(vec2(float(x),float(y))+.5)*aoTexel;
  float w=1./(.02+abs(z-viewPos(uv).z));
  sum+=texture2D(tAO,uv).r*w;ws+=w;
 }
 gl_FragColor=vec4(vec3(sum/ws),1.);
}`;
const AO_APPLY='uniform sampler2D tAO;varying vec2 vUv;void main(){gl_FragColor=vec4(texture2D(tAO,vUv).rgb,1.);}';
function makeAOPass(T){
 const qs=new T.Scene(),qc=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2));quad.frustumCulled=false;qs.add(quad);
 const mk=(fs,uni,o)=>new T.ShaderMaterial(Object.assign({uniforms:uni,vertexShader:AO_VS,fragmentShader:fs,depthTest:false,depthWrite:false,blending:T.NoBlending},o));
 const cu=()=>({tDepth:{value:null},proj:{value:new T.Matrix4()},projInv:{value:new T.Matrix4()}});
 const ao=mk(AO_FRAG,Object.assign(cu(),{texel:{value:new T.Vector2()},radius:{value:.9},strength:{value:1.1}}));
 const blur=mk(AO_BLUR,Object.assign(cu(),{tAO:{value:null},aoTexel:{value:new T.Vector2()}}));
 const apply=mk(AO_APPLY,{tAO:{value:null}},{blending:T.CustomBlending,blendSrc:T.DstColorFactor,blendDst:T.ZeroFactor,blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneFactor});
 const opt={type:T.UnsignedByteType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,stencilBuffer:false};
 let a=null,b=null;
 const draw=(r,m,t)=>{quad.material=m;r.setRenderTarget(t);r.render(qs,qc)};
 return{enabled:false,needsSwap:false,clear:false,renderToScreen:false,setSize(){},
  render(r,wb,rb){
   const w=Math.max(1,rb.width>>1),h=Math.max(1,rb.height>>1);
   if(!a){a=new T.WebGLRenderTarget(w,h,opt);b=new T.WebGLRenderTarget(w,h,opt)}else if(a.width!==w||a.height!==h){a.setSize(w,h);b.setSize(w,h)}
   const ac=r.autoClear;r.autoClear=false;
   for(const m of[ao,blur]){m.uniforms.tDepth.value=rb.depthTexture;m.uniforms.proj.value.copy(cam.projectionMatrix);m.uniforms.projInv.value.copy(cam.projectionMatrixInverse)}
   ao.uniforms.texel.value.set(1/rb.width,1/rb.height);draw(r,ao,a);
   blur.uniforms.tAO.value=a.texture;blur.uniforms.aoTexel.value.set(1/w,1/h);draw(r,blur,b);
   apply.uniforms.tAO.value=b.texture;draw(r,apply,rb);
   r.autoClear=ac;
  }};
}
/* ---------- NITIDEZ ADAPTATIVA (inspirada no AMD FidelityFX CAS): realça detalhe sem criar halo nas bordas fortes ---------- */
const SHARP_FRAG=`uniform sampler2D tDiffuse;uniform vec2 rcp;uniform float amt;varying vec2 vUv;
void main(){
 vec3 e=texture2D(tDiffuse,vUv).rgb;
 vec3 b=texture2D(tDiffuse,vUv+vec2(0.,-rcp.y)).rgb,h=texture2D(tDiffuse,vUv+vec2(0.,rcp.y)).rgb;
 vec3 d=texture2D(tDiffuse,vUv+vec2(-rcp.x,0.)).rgb,f=texture2D(tDiffuse,vUv+vec2(rcp.x,0.)).rgb;
 vec3 mn=min(e,min(min(b,h),min(d,f))),mx=max(e,max(max(b,h),max(d,f)));
 vec3 k=sqrt(clamp(min(mn,1.-mx)/max(mx,vec3(.001)),0.,1.));
 vec3 w=-k/mix(8.,5.,amt);
 gl_FragColor=vec4(clamp((e+(b+d+f+h)*w)/(1.+4.*w),0.,1.),1.);
}`;
let aoPass=null,sharpPass=null;

/* ---------- BLOOM DE QUALIDADE (estilo editor 3D / engine) ----------
   Método do "Next Generation Post Processing in Call of Duty: Advanced Warfare" (Jimenez, SIGGRAPH 2014), o mesmo usado no Blender (Glare Fog Glow) e em engines:
   1) PRÉ-FILTRO: threshold com SOFT KNEE (curva do Unity) medido no MAIOR canal — assim emissivos azuis/roxos/vermelhos puros também brilham, não só o que tem luminância alta —
      + KARIS AVERAGE (peso 1/(1+luma) por grupo de taps) pra um pixel HDR isolado não virar "vaga-lume" piscando.
   2) DOWNSAMPLE em cadeia de mips (meia resolução → 1/64) com filtro de 13 taps (estável, sem pulsar).
   3) UPSAMPLE somando de baixo pra cima com filtro tent 3x3; "radius" = quanto cada mip largo contribui (scatter): halo largo e suave, sem blur gaussiano caro.
   4) Soma ADITIVA na cena ainda em HDR linear (antes do tone map). Tudo acima do threshold brilha: sol, lua, lentes, fogo, partículas, emissivos... */
function makeBloomPass(T){
 const qs=new T.Scene(),qc=new T.OrthographicCamera(-1,1,1,-1,0,1),quad=new T.Mesh(new T.PlaneGeometry(2,2));quad.frustumCulled=false;qs.add(quad);
 const VS='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
 const LUM='float lum(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}';
 const sane='r=(r.r<1e5&&r.g<1e5&&r.b<1e5)?max(r,vec3(0.)):vec3(0.);';   // NaN/Inf nunca entram na cadeia
 const mk=(fs,uni,blend)=>new T.ShaderMaterial({uniforms:uni,vertexShader:VS,fragmentShader:fs,depthTest:false,depthWrite:false,
  blending:blend?T.CustomBlending:T.NoBlending,blendEquation:T.AddEquation,blendSrc:T.OneFactor,blendDst:T.OneFactor,blendSrcAlpha:T.OneFactor,blendDstAlpha:T.OneFactor});
 const tap=(x,y)=>'vUv+vec2('+x+','+y+')*t';
 const matPre=mk(`uniform sampler2D tSrc;uniform vec2 texel;uniform float thr;uniform float knee;varying vec2 vUv;${LUM}
  vec3 pf(vec2 uv){vec3 c=clamp(texture2D(tSrc,uv).rgb,vec3(0.),vec3(64.));
   float br=max(c.r,max(c.g,c.b));
   float w=max(1.-thr,.2);float x=clamp((br-thr)/w,0.,1.);x=mix(x,x*x*(3.-2.*x),knee);   // rampa do limiar até 1.0 (tela LDR: branco puro = 100% do brilho) + ombro suave
   return c*max(x,(br-thr)/max(br,1e-5));}                                                // HDR >1 mantém a energia toda
  void main(){vec2 t=texel;
   vec3 a=pf(${tap('-2.','2.')}),b=pf(${tap('0.','2.')}),c=pf(${tap('2.','2.')});
   vec3 d=pf(${tap('-2.','0.')}),e=pf(vUv),f=pf(${tap('2.','0.')});
   vec3 g=pf(${tap('-2.','-2.')}),h=pf(${tap('0.','-2.')}),i=pf(${tap('2.','-2.')});
   vec3 j=pf(${tap('-1.','1.')}),k=pf(${tap('1.','1.')}),l=pf(${tap('-1.','-1.')}),m=pf(${tap('1.','-1.')});
   vec3 g0=(a+b+d+e)*.25,g1=(b+c+e+f)*.25,g2=(d+e+g+h)*.25,g3=(e+f+h+i)*.25,g4=(j+k+l+m)*.25;
   float w0=.125/(1.+lum(g0)),w1=.125/(1.+lum(g1)),w2=.125/(1.+lum(g2)),w3=.125/(1.+lum(g3)),w4=.5/(1.+lum(g4));   // Karis average
   vec3 r=(g0*w0+g1*w1+g2*w2+g3*w3+g4*w4)/(w0+w1+w2+w3+w4);${sane}
   gl_FragColor=vec4(r,1.);}`,
  {tSrc:{value:null},texel:{value:new T.Vector2()},thr:{value:1},knee:{value:.5}});
 const matDown=mk(`uniform sampler2D tSrc;uniform vec2 texel;varying vec2 vUv;
  void main(){vec2 t=texel;
   vec3 a=texture2D(tSrc,${tap('-2.','2.')}).rgb,b=texture2D(tSrc,${tap('0.','2.')}).rgb,c=texture2D(tSrc,${tap('2.','2.')}).rgb;
   vec3 d=texture2D(tSrc,${tap('-2.','0.')}).rgb,e=texture2D(tSrc,vUv).rgb,f=texture2D(tSrc,${tap('2.','0.')}).rgb;
   vec3 g=texture2D(tSrc,${tap('-2.','-2.')}).rgb,h=texture2D(tSrc,${tap('0.','-2.')}).rgb,i=texture2D(tSrc,${tap('2.','-2.')}).rgb;
   vec3 j=texture2D(tSrc,${tap('-1.','1.')}).rgb,k=texture2D(tSrc,${tap('1.','1.')}).rgb,l=texture2D(tSrc,${tap('-1.','-1.')}).rgb,m=texture2D(tSrc,${tap('1.','-1.')}).rgb;
   vec3 r=e*.125+(a+c+g+i)*.03125+(b+d+f+h)*.0625+(j+k+l+m)*.125;${sane}
   gl_FragColor=vec4(r,1.);}`,
  {tSrc:{value:null},texel:{value:new T.Vector2()}});
 const matUp=mk(`uniform sampler2D tSrc;uniform vec2 texel;uniform float wgt;varying vec2 vUv;
  void main(){vec2 t=texel;
   vec3 a=texture2D(tSrc,${tap('-1.','1.')}).rgb,b=texture2D(tSrc,${tap('0.','1.')}).rgb,c=texture2D(tSrc,${tap('1.','1.')}).rgb;
   vec3 d=texture2D(tSrc,${tap('-1.','0.')}).rgb,e=texture2D(tSrc,vUv).rgb,f=texture2D(tSrc,${tap('1.','0.')}).rgb;
   vec3 g=texture2D(tSrc,${tap('-1.','-1.')}).rgb,h=texture2D(tSrc,${tap('0.','-1.')}).rgb,i=texture2D(tSrc,${tap('1.','-1.')}).rgb;
   vec3 r=(e*4.+(b+d+f+h)*2.+(a+c+g+i))*(1./16.)*wgt;${sane}
   gl_FragColor=vec4(r,1.);}`,
  {tSrc:{value:null},texel:{value:new T.Vector2()},wgt:{value:.7}},true);   // aditivo: soma no mip de cima
 const matComp=mk(`uniform sampler2D tDiffuse;uniform sampler2D tBloom;uniform float k;uniform vec3 tint;varying vec2 vUv;
  void main(){gl_FragColor=vec4(texture2D(tDiffuse,vUv).rgb+texture2D(tBloom,vUv).rgb*k*tint,1.);}`,
  {tDiffuse:{value:null},tBloom:{value:null},k:{value:.2},tint:{value:new T.Vector3(1,1,1)}});
 const opt={type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,stencilBuffer:false};
 let rts=[],bw=0,bh=0;
 function build(w,h){
  rts.forEach(t=>t.dispose());rts=[];bw=w;bh=h;
  let sw=Math.max(2,Math.ceil(w/2)),sh=Math.max(2,Math.ceil(h/2));
  for(let i=0;i<6;i++){rts.push(new T.WebGLRenderTarget(sw,sh,opt));if(Math.min(sw,sh)<=4)break;sw=Math.max(2,sw>>1);sh=Math.max(2,sh>>1)}
 }
 const draw=(r,mat,target)=>{quad.material=mat;r.setRenderTarget(target);r.render(qs,qc)};
 const pass={enabled:true,needsSwap:true,clear:false,renderToScreen:false,
  strength:1,radius:.7,threshold:1,highPassUniforms:{smoothWidth:{value:.5}},   // mesmos nomes do UnrealBloomPass: bloomSync() não muda
  setSize(){},dispose(){rts.forEach(t=>t.dispose());rts=[]},
  render(r,wb,rb){
   const W=rb.width,H=rb.height;if(!rts.length||bw!==W||bh!==H)build(W,H);
   const ac=r.autoClear;r.autoClear=false;
   matPre.uniforms.tSrc.value=rb.texture;matPre.uniforms.texel.value.set(1/W,1/H);
   matPre.uniforms.thr.value=this.threshold;matPre.uniforms.knee.value=Math.max(.01,Math.min(1,this.highPassUniforms.smoothWidth.value));
   draw(r,matPre,rts[0]);
   for(let i=1;i<rts.length;i++){matDown.uniforms.tSrc.value=rts[i-1].texture;matDown.uniforms.texel.value.set(1/rts[i-1].width,1/rts[i-1].height);draw(r,matDown,rts[i])}
   const wgt=Math.max(.05,Math.min(1,this.radius))*1.0;
   for(let i=rts.length-1;i>0;i--){matUp.uniforms.tSrc.value=rts[i].texture;matUp.uniforms.texel.value.set(1/rts[i].width,1/rts[i].height);matUp.uniforms.wgt.value=wgt;draw(r,matUp,rts[i-1])}   // soma i → i-1
   matComp.uniforms.tDiffuse.value=rb.texture;matComp.uniforms.tBloom.value=rts[0].texture;matComp.uniforms.k.value=this.strength*.2;
   draw(r,matComp,this.renderToScreen?null:wb);
   r.autoClear=ac;
  }};
 return pass;
}
function initBloom(){
 const T=THREE;
 if(!(T.EffectComposer&&T.RenderPass&&T.ShaderPass)){
  bloomWhy='scripts de pós-processamento do three não carregaram';console.warn('[OWM] Bloom indisponível — '+bloomWhy+'. Usando glow simples.');return;
 }
 if(!hdrTargetOk()){bloomWhy='GPU sem render target HDR';console.warn('[OWM] Bloom indisponível — '+bloomWhy+'. Usando glow simples.');return}
 try{
  const pr=R.getPixelRatio(),w=Math.max(2,Math.floor(innerWidth*pr)),h=Math.max(2,Math.floor(innerHeight*pr));
  const rt=new T.WebGLRenderTarget(w,h,{type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  /* profundidade legível pelo shader da névoa. ATENÇÃO: no r128 rt.clone() REAPROVEITA a mesma depthTexture; se os dois buffers
     do composer dividirem a profundidade, o passe lê a textura que está anexada ao framebuffer de destino (feedback loop) e a tela fica preta.
     Por isso cada buffer recebe a sua. */
  const depthOk=(R.capabilities.isWebGL2||R.extensions.has('WEBGL_depth_texture'))&&!!T.DepthTexture;
  if(depthOk)rt.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);
  composer=new T.EffectComposer(R,rt);
  if(depthOk)composer.renderTarget2.depthTexture=new T.DepthTexture(w,h,T.UnsignedIntType);
  composer.addPass(new T.RenderPass(scene,cam));
  if(depthOk&&composer.renderTarget1.depthTexture!==composer.renderTarget2.depthTexture){aoPass=makeAOPass(T);aoPass.enabled=!!S.ao;composer.addPass(aoPass)}
  if(depthOk&&composer.renderTarget1.depthTexture!==composer.renderTarget2.depthTexture){
   fogPass=new T.ShaderPass({
    uniforms:{lowSize:{value:new T.Vector2(2,2)},fullSize:{value:new T.Vector2(2,2)},tDepth:{value:null},tShadow:{value:null},projInv:{value:new T.Matrix4()},camWorld:{value:new T.Matrix4()},shadowMat:{value:new T.Matrix4()},
     camPos:{value:new T.Vector3()},fogCol:{value:new T.Color()},sunDir:{value:new T.Vector3(0,1,0)},sunCol:{value:new T.Color()},
     time:{value:0},dens:{value:FOG.dens},hFall:{value:FOG.hFall},baseY:{value:14},maxDist:{value:FOG.maxDist},nearD:{value:0},useShadow:{value:0},steps:{value:10},octaves:{value:1},sand:{value:0},sandDir:{value:new T.Vector2(1,0)},volK:{value:1}},
    vertexShader:FOG_VERT,fragmentShader:FOG_FRAG});
   /* Névoa em MEIA resolução: o raymarch (fogPass) escreve num alvo de metade do tamanho (rgb = luz espalhada, a = transmitância) e o
      composite (fogComp) faz o upsample bilinear com peso por profundidade, pra névoa não vazar sobre árvores/silhuetas. */
   /* God rays: roda ANTES da névoa e não troca os buffers (needsSwap=false), pois só a profundidade do buffer da cena existe nesse ponto. O resultado fica em godRT. */
   godPass=new T.ShaderPass({uniforms:{tDepth:{value:null},tShadow:{value:null},sunP:{value:new T.Vector2(.5,.5)},sunR:{value:.06},aspect:{value:1},steps:{value:24},decay:{value:.97},sunOn:{value:0},projInv:{value:new T.Matrix4()},camWorld:{value:new T.Matrix4()},shadowMat:{value:new T.Matrix4()},camPos:{value:new T.Vector3()},sunDir:{value:new T.Vector3(0,1,0)},useShadow:{value:0},maxDist:{value:60},wsteps:{value:20},wDens:{value:1}},vertexShader:FOG_VERT,fragmentShader:GOD_FRAG});
   godPass.needsSwap=false;godPass.enabled=false;
   {let godRT=null;const grd=godPass.render.bind(godPass);
    godPass.render=function(r,wb,rb,dt,m){
     const lw=Math.max(1,Math.ceil(rb.width/2)),lh=Math.max(1,Math.ceil(rb.height/2));
     if(!godRT)godRT=new T.WebGLRenderTarget(lw,lh,{type:T.UnsignedByteType,format:T.RGBAFormat,minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:false,stencilBuffer:false});
     else if(godRT.width!==lw||godRT.height!==lh)godRT.setSize(lw,lh);
     this.uniforms.tDepth.value=rb.depthTexture;grd(r,godRT,rb,dt,m);godTex=godRT.texture;
    }}
   composer.addPass(godPass);
   const rd=fogPass.render.bind(fogPass);
   const fogComp=new T.ShaderPass({uniforms:{tDiffuse:{value:null},tFog:{value:null},tDepth:{value:null},projInv:{value:new T.Matrix4()},lowSize:{value:new T.Vector2(2,2)},fullSize:{value:new T.Vector2(2,2)}},vertexShader:FOG_VERT,fragmentShader:FOG_COMP});
   let fogRT=null;
   fogPass.render=function(r,wb,rb,dt,m){
    const fw=rb.width,fh=rb.height,lw=Math.max(1,Math.ceil(fw/2)),lh=Math.max(1,Math.ceil(fh/2));
    if(!fogRT)fogRT=new T.WebGLRenderTarget(lw,lh,{type:T.HalfFloatType,format:T.RGBAFormat,minFilter:T.NearestFilter,magFilter:T.NearestFilter,depthBuffer:false,stencilBuffer:false});
    else if(fogRT.width!==lw||fogRT.height!==lh)fogRT.setSize(lw,lh);
    const u=this.uniforms,c=fogComp.uniforms;
    u.tDepth.value=rb.depthTexture;u.lowSize.value.set(lw,lh);u.fullSize.value.set(fw,fh);
    rd(r,fogRT,rb,dt,m);
    c.tFog.value=fogRT.texture;c.tDepth.value=rb.depthTexture;c.projInv.value.copy(u.projInv.value);c.lowSize.value.set(lw,lh);c.fullSize.value.set(fw,fh);
    fogComp.render(r,wb,rb,dt,m);
   };
   composer.addPass(fogPass);
  }else console.warn('[OWM] Névoa volumétrica indisponível — GPU sem textura de profundidade.');

  bloomPass=makeBloomPass(T);composer.addPass(bloomPass);bloomSync();console.log('[OWM] Bloom v2 (dual-filter, soft knee, Karis) montado e ativo.');

  /* passe final: "ombro" suave para valores > 0.8 + conversão linear → sRGB (o render target é linear) */
  const fin=new T.ShaderPass({
   uniforms:{tDiffuse:{value:null},uHeat:{value:0},uTime:{value:0},uSand:{value:0},uFlow:{value:new T.Vector2(1,-.12)},uRes:{value:new T.Vector2(1,1)},uCine:{value:1},uSCol:{value:new T.Color(.5,.25,.09)},uPixel:{value:0},uVhs:{value:0},uCrt:{value:0},uFxOn:{value:0},uGrade:{value:new T.Vector4(1,1,1,0)},uTint:{value:new T.Vector3(1,1,1)},uSunP:{value:new T.Vector3(.5,.5,0)},tGod:{value:null},uGodCol:{value:new T.Vector3()},uGodMix:{value:new T.Vector2(1,1)},uGodOn:{value:0},uSharp:{value:0},uRays:{value:0},uPost:{value:0},uVig:{value:0},uGrain:{value:0},uRbx:{value:new T.Vector4(RBX.on?RBX.sat:0,RBX.contrast,RBX.exposure,RBX.vib)},uRbxT:{value:new T.Vector3(RBX.tint[0],RBX.tint[1],RBX.tint[2])}},
   vertexShader:`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
   fragmentShader:`
    uniform sampler2D tDiffuse;uniform float uHeat;uniform float uTime;varying vec2 vUv;
    uniform float uSand;uniform vec2 uFlow;uniform vec2 uRes;uniform vec3 uSCol;uniform float uPixel;uniform float uVhs;uniform float uCrt;
    uniform float uCine;uniform float uFxOn,uSharp,uRays,uPost,uVig,uGrain;uniform vec4 uGrade;uniform vec4 uRbx;uniform vec3 uRbxT;uniform vec3 uTint,uSunP;uniform sampler2D tGod;uniform vec3 uGodCol;uniform vec2 uGodMix;uniform float uGodOn;
    float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
    float vn2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x),mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x),f.y);}
    float streak(vec2 q,float len,float dens,float seed){   // um rastro de areia por célula (células longas ao longo do vento)
     vec2 cl=floor(q),f=fract(q);
     if(h21(cl+seed)>dens)return 0.0;
     float y=0.2+0.6*h21(cl+seed+17.3);
     float ln=len*(0.45+0.55*h21(cl+seed+3.1));
     float x=(f.x-h21(cl+seed+9.7)*(1.0-ln))/ln;
     float dy=(f.y-y)/0.11;
     return smoothstep(0.0,0.2,x)*(1.0-smoothstep(0.55,1.0,x))*exp(-dy*dy);
    }
    vec3 shoulder(vec3 c){vec3 o=max(c-0.8,vec3(0.0));return min(c,vec3(0.8))+0.2*(vec3(1.0)-exp(-o/0.2));}
    vec3 toSRGB(vec3 c){return mix(pow(c,vec3(0.41666))*1.055-vec3(0.055),c*12.92,vec3(lessThanEqual(c,vec3(0.0031308))));}
    void main(){
     vec2 uv=vUv;
     float crtFrame=1.0;
     float gs=0.7+0.3*sin(uTime*0.8)*sin(uTime*0.31+1.0);   // rajada (0.4..1)
     if(uSand>0.001){   // rajada balança a imagem
      float sw=(vn2(vec2(vUv.y*6.0-uTime*1.3,uTime*0.5))-0.5)*0.010+(vn2(vec2(vUv.y*28.0+uTime*2.1,3.0))-0.5)*0.004;
      uv.x+=sw*uSand*gs;uv.y+=(vn2(vec2(vUv.x*5.0+uTime*0.9,7.0))-0.5)*0.004*uSand*gs;
     }
     if(uHeat>0.001){   // miragem: ondulação horizontal mais forte perto do horizonte
      float hz=smoothstep(0.0,0.55,vUv.y)*(1.0-smoothstep(0.55,1.0,vUv.y))*0.6+0.4;float a=uHeat*0.0032*hz;
      uv.x+=sin(vUv.y*55.0+uTime*3.1)*a+sin(vUv.y*21.0-uTime*1.7)*a*0.7;uv.y+=sin(vUv.x*37.0+uTime*2.3)*a*0.45;
     }
     /* Curvatura de tubo e resolução retro antes da amostragem do mundo/panorama. */
     vec2 crtPos=(uv-0.5)*2.0;
     vec2 crtMetric=crtPos*vec2(max(uRes.x/uRes.y,1.0),max(uRes.y/uRes.x,1.0));
     float radius2=dot(crtMetric,crtMetric);
     vec2 curvedPos=crtPos*(1.0+0.045*uCrt*radius2);
     uv=curvedPos*0.5+0.5;
     crtFrame=1.0-smoothstep(0.985,1.055,max(abs(curvedPos.x),abs(curvedPos.y)));
     /* Tracking horizontal e redução de resolução para o modo pixelado. */
     float tapeRow=floor(uv.y*uRes.y/3.0);
     float tapeJitter=(h21(vec2(tapeRow,floor(uTime*13.0)))-0.5)*0.0045*uVhs;
     float tapeTear=step(0.992,h21(vec2(floor(uv.y*54.0),floor(uTime*5.0))))*0.009*uVhs;
     uv.x+=tapeJitter+tapeTear;
     float pixelStep=mix(1.0,7.0,uPixel);
     if(uPixel>0.001)uv=(floor(uv*uRes/pixelStep)+0.5)*pixelStep/uRes;
     vec2 chroma=vec2(0.0018*uVhs,0.0);
     vec3 c;
     c.r=texture2D(tDiffuse,uv+chroma).r;
     c.g=texture2D(tDiffuse,uv).g;
     c.b=texture2D(tDiffuse,uv-chroma).b;
     if(uGodOn>0.5){vec2 gs=texture2D(tGod,uv).rg;c+=uGodCol*(gs.r*uGodMix.x+gs.g*uGodMix.y);}   // god rays (GPU Gems 3), somados em HDR linear
     if(uRbx.x>0.0){   /* visual base: roda sempre, os shaders do jogador vêm por cima */
      c=max(c*uRbx.z*uRbxT,vec3(0.0));
      float rl=dot(c,vec3(0.2126,0.7152,0.0722));
      c=mix(vec3(rl),c,uRbx.x);
      float rsat=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));
      c=mix(vec3(rl),c,1.0+uRbx.w*(1.0-clamp(rsat*2.0,0.0,1.0)));
      c=0.18*pow(max(c,vec3(0.0001))/0.18,vec3(uRbx.y));
     }
     if(uCine>0.5){   /* acabamento: sombras levemente frias, altas-luzes quentes e um pouco mais de contraste */
      float cl=dot(c,vec3(0.2126,0.7152,0.0722));
      c*=mix(vec3(0.95,0.99,1.06),vec3(1.035,1.0,0.955),smoothstep(0.02,0.55,cl));
      c=0.18*pow(max(c,vec3(0.0001))/0.18,vec3(1.045));
     }
     if(uFxOn>0.5){   /* ===== SHADERS DO JOGADOR (shaders.js): tudo em 1 passe, cada bloco só roda se ligado ===== */
      if(uSharp>0.001){vec2 px=1.0/uRes;vec3 nb=texture2D(tDiffuse,uv+vec2(px.x,0.0)).rgb+texture2D(tDiffuse,uv-vec2(px.x,0.0)).rgb+texture2D(tDiffuse,uv+vec2(0.0,px.y)).rgb+texture2D(tDiffuse,uv-vec2(0.0,px.y)).rgb;c+=clamp(c-nb*0.25,-0.25,0.25)*uSharp*1.4;}   // nitidez: 4 leituras
      if(uRays>0.001&&uSunP.z>0.5){   // raios de sol: 12 leituras em direção ao sol; só o que é HDR (o disco do sol) alimenta os raios
       vec2 dl=(uSunP.xy-vUv)*(0.9/12.0);vec2 sp=vUv;float acc=0.0,wg=1.0;
       for(int i=0;i<12;i++){sp+=dl;vec3 sm=texture2D(tDiffuse,sp).rgb;acc+=max(dot(sm,vec3(0.333))-1.6,0.0)*wg;wg*=0.93;}
       c+=vec3(1.0,0.86,0.62)*acc*uRays*0.05*(1.0-0.6*clamp(length(uSunP.xy-vUv),0.0,1.0));}
      c=max(c*uGrade.x*uTint,vec3(0.0));                                  // exposição + temperatura/matiz
      float gl=dot(c,vec3(0.2126,0.7152,0.0722));
      c=mix(vec3(gl),c,uGrade.z);                                         // saturação
      if(abs(uGrade.w)>0.001){float sat=max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b));c=mix(vec3(gl),c,1.0+uGrade.w*(1.0-clamp(sat*2.0,0.0,1.0)));}   // cores vivas: realça só o que está apagado
      if(abs(uGrade.y-1.0)>0.001)c=0.18*pow(max(c,vec3(0.0001))/0.18,vec3(uGrade.y));   // contraste em torno do cinza médio
      if(uPost>1.5){vec3 q=sqrt(max(c,vec3(0.0)));q=floor(q*uPost+0.5)/uPost;c=q*q;}   // cartoon: poucos tons por canal
      if(uVig>0.001){float vg2=smoothstep(0.35,0.95,length((vUv-0.5)*vec2(1.1,1.0)*1.3));c*=1.0-vg2*uVig*0.65;}
      if(uGrain>0.001){float gn=h21(vUv*uRes+fract(uTime)*97.0)-0.5;c+=gn*uGrain*0.12*(0.35+0.65*(1.0-clamp(gl,0.0,1.0)));c=max(c,vec3(0.0));}
     }
     if(uHeat>0.001){c*=mix(vec3(1.0),vec3(1.10,1.0,0.80),uHeat*0.7);c+=vec3(0.035,0.02,0.0)*uHeat;}   // brilho/tom quente
     if(uSand>0.001){   // tempestade de areia: tom ocre dessaturado, véus de poeira, rastros em 3 camadas e vinheta
      float lum=dot(c,vec3(0.299,0.587,0.114));
      c=mix(c,vec3(lum)*vec3(1.0,0.74,0.46)*1.1,0.42*uSand);
      c*=1.0-0.12*uSand;
      vec2 p=(vUv-0.5)*vec2(uRes.x/uRes.y,1.0);
      vec2 d=normalize(uFlow);vec2 nn=vec2(-d.y,d.x);
      vec2 q=vec2(dot(p,d),dot(p,nn));
      float spd=0.6+0.5*gs;
      float v=vn2(vec2(q.x*1.4-uTime*0.45*spd,q.y*4.5))*0.6+vn2(vec2(q.x*3.1-uTime*0.8*spd+7.0,q.y*10.0+3.0))*0.4;
      c=mix(c,uSCol*1.25,smoothstep(0.38,0.92,v)*(0.55+0.45*gs)*0.30*uSand);
      float st=streak(vec2(q.x*5.0-uTime*0.9*spd,q.y*70.0),0.9,0.32,1.0)*0.28
              +streak(vec2(q.x*3.0-uTime*1.5*spd,q.y*44.0),0.9,0.24,5.0)*0.42
              +streak(vec2(q.x*1.8-uTime*2.4*spd,q.y*24.0),0.9,0.14,9.0)*0.62;
      c+=(uSCol*1.7+vec3(0.04))*st*uSand*(0.6+0.4*gs);
      float vg=smoothstep(0.30,0.95,length((vUv-0.5)*vec2(1.15,1.0)*1.25));
      c=mix(c,c*vec3(0.62,0.44,0.28)+uSCol*0.15,vg*0.55*uSand);
     }
     if(uVhs>0.001){
      float lum=dot(c,vec3(0.299,0.587,0.114));
      c=mix(c,vec3(lum)*vec3(1.04,1.0,0.93),0.10*uVhs);
      float tapeScan=0.965+0.035*sin(uv.y*uRes.y*3.14159+uTime*11.0);
      float tapeGrain=h21(floor(uv*uRes*0.5)+floor(uTime*24.0))-0.5;
      c*=mix(1.0,tapeScan,uVhs);
      c+=tapeGrain*0.055*uVhs;
     }
     if(uCrt>0.001){
      float crtScan=0.94+0.06*sin(uv.y*uRes.y*3.14159);
      vec3 phosphor=0.975+0.025*cos(vec3(gl_FragCoord.x,gl_FragCoord.x-2.094,gl_FragCoord.x-4.188)*2.094);
      float edgeVignette=1.0-smoothstep(0.58,1.36,length(curvedPos*vec2(max(uRes.x/uRes.y,1.0),max(uRes.y/uRes.x,1.0))));
      c*=mix(1.0,crtFrame,uCrt);
      c*=mix(1.0,crtScan,uCrt);
      c*=mix(vec3(1.0),phosphor,0.7*uCrt);
      c*=mix(1.0,0.78+0.22*edgeVignette,0.72*uCrt);
      c*=1.0+0.035*uCrt;
     }
     vec3 outc=toSRGB(clamp(shoulder(c),0.0,1.0));
     outc+=(h21(gl_FragCoord.xy*0.731)-0.5)/255.0;   // dithering: tira as faixas do céu e da névoa
     gl_FragColor=vec4(outc,1.0);}`
  });
  fin.renderToScreen=true;finPass=fin;
  composer.addPass(fin);
  aaPass=new T.ShaderPass({uniforms:{tDiffuse:{value:null},rcp:{value:new T.Vector2(1,1)}},vertexShader:FOG_VERT,fragmentShader:FXAA_FRAG});
  aaPass.enabled=false;composer.addPass(aaPass);
  sharpPass=new T.ShaderPass({uniforms:{tDiffuse:{value:null},rcp:{value:new T.Vector2(1,1)},amt:{value:.5}},vertexShader:FOG_VERT,fragmentShader:SHARP_FRAG});
  sharpPass.enabled=false;composer.addPass(sharpPass);
 }catch(e){
  bloomWhy='falha ao montar o bloom';console.warn('[OWM] Falha ao montar o bloom — usando glow simples.',e);
  composer=null;bloomPass=null;
 }
}
initBloom();syncAA();
/* liga/desliga o FXAA: com ele, o passe final escreve num buffer e o FXAA vai pra tela; sem ele, o final vai direto pra tela (como antes). No r128 o composer não marca o último passe. */
function syncAA(){   // o último passe ligado é o que vai pra tela: final → FXAA → nitidez
 if(!finPass||!aaPass||!sharpPass)return;
 const aa=!!S.aa,amt=Math.max(0,Math.min(100,Number(S.sharp)||0))/100,sh=amt>0;
 aaPass.enabled=aa;sharpPass.enabled=sh;sharpPass.uniforms.amt.value=amt;
 finPass.renderToScreen=!aa&&!sh;aaPass.renderToScreen=aa&&!sh;sharpPass.renderToScreen=sh;
 finPass.uniforms.uCine.value=S.grade?1:0;
 if(aoPass)aoPass.enabled=!!S.ao;
}
const useComposer=()=>!!(composer&&(S.bloom||S.aa||S.ao||S.sharp>0||fxOn||(fogPass&&fogPass.enabled)));

/* ---------- Configurações ---------- */
let lt=-1,ls=-1,lf=-1;
const vig=$('#vig');

function refreshMaterials(){
 const up=m=>{if(m)m.needsUpdate=true};
 scene.traverse(o=>{if(o.material)[].concat(o.material).forEach(up)});
 OWM.extraMats.forEach(f=>f().forEach(up));
}

/* ---------- Resolução (fixa, automática pelo aparelho e dinâmica) ----------
   Altura-alvo = lado MENOR da tela, em pixels (nunca passa da resolução nativa).
   · Fixa (Baixa…Alta): RES_H[S.rq]; com "dinâmica" ligada ela pode cair em degraus (100% · 88% · 77% · 67%).
   · Automática (rq=5): parte do nível do aparelho (OWM.tier, core.js) e sobe/desce por uma escada de alturas conforme o FPS real.
   Trocar a resolução realoca todos os buffers (canvas, composer, névoa, bloom) e isso custa um soluço; por isso: poucos degraus, janelas de medição
   longas, pausa depois de cada troca, subida só após estabilidade (e cada subida que falha dobra a espera) e, se baixar não ganhou FPS (gargalo de CPU,
   tela limitada a 30 Hz…), volta atrás e para de tentar por um tempo. */
const RES_H=[480,550,640,740,1080],LADDER=[360,420,480,550,640,740,900,1080,1440,2160],AUTO_START=[3,5,6,7],AUTO_MAX=[5,6,7,9],FIX_SC=[1,.88,.77,.67];
const TIER=Math.max(0,Math.min(3,OWM.tier==null?1:OWM.tier));
let aIdx=AUTO_START[TIER],fIdx=0,curH=0;
const isAuto=()=>S.rq===5;
const natH=()=>Math.min(innerWidth,innerHeight)*(devicePixelRatio||1);
/* qualidade q: automática = índice da escada (maior = melhor); fixa = -fIdx (0 = melhor) */
const hOf=q=>Math.min(natH(),isAuto()?LADDER[q]:(RES_H[S.rq]||740)*FIX_SC[-q]);
const qNow=()=>isAuto()?aIdx:-fIdx;
const qLo=()=>isAuto()?(DY.floor||0):-(FIX_SC.length-1),qHi=()=>isAuto()?AUTO_MAX[TIER]:0;
function setQ(q){if(isAuto())aIdx=q;else fIdx=-q;resize()}
function stepQ(dir){   // próximo q (dir=+1 sobe, -1 desce) que de fato muda a altura; null se não houver
 const q0=qNow(),h0=hOf(q0);
 for(let q=q0+dir;q>=qLo()&&q<=qHi();q+=dir)if(Math.abs(hOf(q)-h0)>2)return q;
 return null;
}
function resize(){
 const h=isAuto()?hOf(aIdx):hOf(-fIdx);curH=h;
 R.setPixelRatio(Math.max(.3,Math.min(devicePixelRatio||1,h/Math.min(innerWidth,innerHeight))));
 R.setSize(innerWidth,innerHeight,false);
 cam.aspect=innerWidth/innerHeight;cam.updateProjectionMatrix();
 if(composer){
  const pr=R.getPixelRatio();
  if(composer.setPixelRatio){composer.setPixelRatio(pr);composer.setSize(innerWidth,innerHeight)}
  else composer.setSize(innerWidth*pr,innerHeight*pr);
  for(const t of [composer.renderTarget1,composer.renderTarget2])if(t.depthTexture){t.depthTexture.image.width=t.width;t.depthTexture.image.height=t.height}
 }
}

/* controlador: chamado 1x por quadro de jogo (game.js) com o tempo real do quadro em ms */
const DY={n:0,sum:0,win:40,cool:0,dn:0,up:0,upNeed:10,lock:0,lockMs:60000,chk:null,t0:0,lastUp:-1e9,calib:true,floor:0,ceil:99,ceilUntil:0,ceilMs:150000};
function dynReset(){DY.n=0;DY.sum=0;DY.cool=2;DY.dn=0;DY.up=0;DY.chk=null;DY.t0=0;DY.calib=true}
/* Taxa de atualização da tela: mede os intervalos do requestAnimationFrame (o quinto percentil mais rápido de 90 quadros, encaixado numa taxa padrão;
   vale o menor entre as duas últimas janelas pra não superestimar). S.hz: 0=Automática · 1=60 · 2=90 · 3=120. Só a resolução AUTOMÁTICA persegue alvo > 60:
   em resolução fixa o alvo continua 60 pra não borrar a imagem que o jogador escolheu. Automática em aparelho abaixo do nível 3 também fica em 60. */
const HZ_STD=[30,48,50,60,72,75,90,100,120,144,165,240],HZ={buf:new Float32Array(90),n:0,i:0,est:60,prev:999};
function hzFeed(ms){
 if(!(ms>2&&ms<60))return;
 HZ.buf[HZ.i]=ms;HZ.i=(HZ.i+1)%90;if(HZ.n<90){HZ.n++;return}
 if(HZ.i!==0)return;
 const a=Array.from(HZ.buf).sort((x,y)=>x-y),raw=1000/a[4];let best=HZ_STD[0];
 for(const h of HZ_STD)if(Math.abs(h-raw)<Math.abs(best-raw))best=h;
 HZ.est=Math.min(best,HZ.prev);HZ.prev=best;
}
function targetFps(){
 if(!isAuto())return 60;
 const h=S.hz|0,want=h===1?60:h===2?90:h===3?120:(TIER>=3?120:60);
 return Math.max(30,Math.min(want,HZ.est));
}
function sample(ms){
 hzFeed(ms);
 if(!(ms>0)||ms>250){DY.n=0;DY.sum=0;return}   // aba em segundo plano / pausa longa: não conta
 if(!S.dyn){   // dinâmica desligada: volta pro degrau-base
  if((isAuto()?aIdx!==AUTO_START[TIER]:fIdx!==0)){aIdx=AUTO_START[TIER];fIdx=0;resize()}
  return;
 }
 const now=performance.now();if(!DY.t0)DY.t0=now;
 DY.n++;DY.sum+=ms;
 const calib=DY.calib&&now-DY.t0<12000;if(!calib)DY.calib=false;   // nos primeiros 12 s mede mais rápido e baixa de vez se estiver muito mal
 if(DY.n<(calib?20:DY.win))return;
 const fps=1000*DY.n/DY.sum;DY.n=0;DY.sum=0;
 if(DY.cool>0){DY.cool--;return}
 const Tt=targetFps(),T=fps>=55?Tt:60,q=qNow();DY.floor=T>60?4:0;   // alvo > 60: nunca desce abaixo de 640p por causa dele; se o FPS cair de 55, volta a mirar 60 (comportamento antigo)
 
 if(DY.chk){   // conferência do último passo pra baixo
  const c=DY.chk;DY.chk=null;
  if(fps<c.fps*1.06&&fps<T*.9){setQ(c.q);DY.lock=now+DY.lockMs;DY.lockMs=Math.min(DY.lockMs*2,600000);DY.dn=0;DY.up=0;DY.cool=3;return}
  DY.lockMs=60000;
 }
 if(fps<T*.88){
  DY.up=0;DY.dn++;
  const severe=fps<T*.6;
  if((DY.dn>=(severe||calib?1:2))&&now>=DY.lock){
   let nq=stepQ(-1);
   if(nq!=null&&severe){const n2=nq-(isAuto()?1:1);if(n2>=qLo()){const t=hOf(n2);if(Math.abs(t-hOf(nq))>2)nq=n2}}
   if(nq!=null){
    if(now-DY.lastUp<20000){DY.upNeed=Math.min(DY.upNeed*2,90);DY.ceil=q;DY.ceilUntil=now+DY.ceilMs;DY.ceilMs=Math.min(DY.ceilMs*2,900000)}   // subiu há pouco e já não aguentou: esse degrau fica vetado por um tempo (cada falha dobra)
    DY.chk={q,fps};DY.dn=0;DY.cool=3;setQ(nq);
   }
  }
 }else if(fps>=T*.96){
  DY.dn=0;DY.up++;
  if(now-DY.lastUp>120000&&DY.upNeed>10){DY.upNeed=10;DY.ceilMs=150000}
  if(DY.up>=DY.upNeed){const nq=stepQ(1);DY.up=0;if(nq!=null&&!(now<DY.ceilUntil&&nq>=DY.ceil)){DY.lastUp=now;DY.cool=3;setQ(nq)}}
 }else{DY.dn=0;DY.up=0}
}
const info=()=>Math.round(R.getPixelRatio()*Math.min(innerWidth,innerHeight))+'p'+(S.rq===5?' auto':'');

/* Alcance da névoa e da câmera. Com horizonte (HZD>0) a névoa vai até o fim dele, em vez de acabar na borda dos chunks. */
let HZD=0;
function edgeRange(){
  FOGN0=FARW*EDGE_NEAR;FOGF0=HZD>0?Math.max(HZD,FARW*1.3):FARW*EDGE_FAR;sandFogD=false;
  if(scene.fog){scene.fog.near=FOGN0;scene.fog.far=FOGF0}
  cam.far=HZD>0?Math.max(HZD,FARW)+200:FARW+80;cam.updateProjectionMatrix();
}
function setHorizon(d){if(d===HZD)return;HZD=d;edgeRange()}
function apply(far){
  FARW=far;scene.fog=new THREE.Fog(0xb4c8dc,1,2);edgeRange();
 const k=.55+S.bright/100*.9;
 hemi.intensity=.9*k;
 sunLight.intensity=1.2*k;

 if(lt!==S.tone){lt=S.tone;R.toneMapping=TONES[S.tone]!==undefined?TONES[S.tone]:THREE.ReinhardToneMapping;refreshMaterials();}
 if(ls!==S.shadow){ls=S.shadow;shForce=true;const sz=ls===2?2048:1024;
  if(sunLight.shadow.mapSize.x!==sz){sunLight.shadow.mapSize.set(sz,sz);if(sunLight.shadow.map){sunLight.shadow.map.dispose();sunLight.shadow.map=null}}
  sunLight.castShadow=ls>0;
 }
 if(lf!==S.rq){lf=S.rq;DY.chk=null;DY.cool=2;resize();}
 vig.style.opacity=S.vig?1:0;
 const worldFx=Number(S.fxScope)!==0;document.body.classList.toggle('world-fx-enabled',worldFx);document.body.classList.toggle('world-fx-fallback',!finPass);
 if(finPass){const u=finPass.uniforms;u.uPixel.value=worldFx?Math.max(0,Math.min(100,Number(S.uiPixel)||0))/100:0;u.uVhs.value=worldFx?Math.max(0,Math.min(100,Number(S.uiVhs)||0))/100:0;u.uCrt.value=worldFx?Math.max(0,Math.min(100,Number(S.uiCrt)||0))/100:0;}
 bloomWant=!!S.bloom;if(bloomPass){bloomPass.enabled=bloomWant;bloomSync()}syncAA();
 if(fogPass){fogPass.enabled=S.vfog>0&&!fogBroken;const u=fogPass.uniforms;u.octaves.value=S.vfog>1?2:1;fogSteps=S.vfog>1?20:10}
 cam.updateProjectionMatrix();
 return Math.min(1.6,k*1.35);
}

/* ---------- Atualização celeste ---------- */
const dayTop=new THREE.Color(0x3f88dc),dayBot=new THREE.Color(0xb4c8dc);   // azul-claro + horizonte enevoado (print)
const duskTop=new THREE.Color(0x2a1a4a),duskBot=new THREE.Color(0xff6a3a);
const nightTop=new THREE.Color(0x050a18),nightBot=new THREE.Color(0x0a1028);
const _sunColor=new THREE.Color(),_dusk=new THREE.Color(0xff7a3a);
const _top=new THREE.Color(),_bot=new THREE.Color();let cloudT=0;const _cl=new THREE.Color(),_cs=new THREE.Color(),_clDay=new THREE.Color(0xffffff),_clDusk=new THREE.Color(0xffa070);

/* Sombra do sol: a câmera da luz é "grudada" na grade de texels do mapa (sem tremor quando o jogador anda) e o mapa só é regerado ~30x/s
   (R.shadowMap.autoUpdate=false). Posição/alvo da luz só mudam nesses quadros, então a matriz da sombra e o mapa ficam sempre consistentes.
   Entre uma regeração e outra a luz continua com a mesma direção (sunOff), só a posição fica meio quadro atrás. */
const SH_STEP=1/30-.003;let shAcc=1,shForce=true;
const sunOff=new THREE.Vector3(0,1,0),_zz=new THREE.Vector3(),_xx=new THREE.Vector3(),_yy=new THREE.Vector3(),_tt=new THREE.Vector3();
function updateShadowFrame(dt){
 shAcc+=dt;if(!shForce&&shAcc<SH_STEP)return;
 shAcc=0;shForce=false;
 const c=cam.position,xl=Math.hypot(sunOff.x,sunOff.z)/sunOff.length();
 _zz.copy(sunOff).normalize();
 if(xl>1e-4){   // mesma base que o lookAt do three usa na câmera da sombra (up = +Y)
  const ts=(sc.right-sc.left)/sunLight.shadow.mapSize.x;
  _xx.set(_zz.z,0,-_zz.x).normalize();_yy.crossVectors(_zz,_xx);
  _tt.set(0,0,0).addScaledVector(_xx,Math.round(c.dot(_xx)/ts)*ts).addScaledVector(_yy,Math.round(c.dot(_yy)/ts)*ts).addScaledVector(_zz,c.dot(_zz));
 }else _tt.copy(c);
 sunLight.target.position.copy(_tt);sunLight.position.copy(_tt).add(sunOff);
 sunLight.target.updateMatrixWorld();
 R.shadowMap.needsUpdate=true;
}
function updateCelestial(dt){
 if(todLock>=0)dayTime=todLock;else dayTime=(dayTime+dt/DAY_DURATION)%1;   // hora fixa pelo jogador, ou ciclo normal
 const angle=dayTime*Math.PI*2;

 const sunX=Math.cos(angle)*SUN_DIST;
 const sunY=Math.sin(angle)*SUN_DIST;
 sunMesh.position.set(cam.position.x+sunX, cam.position.y+sunY, cam.position.z);
 moonMesh.position.set(cam.position.x-sunX, cam.position.y-sunY, cam.position.z);

 const sunHeight=Math.sin(angle);
 const dayFactor=Math.max(0,Math.min(1,(sunHeight+0.15)/0.5));

 sunOff.set(sunX,sunY,0);updateShadowFrame(dt);
 sunLight.intensity=(0.08+dayFactor*1.15*(RBX.on?RBX.sunBoost:1))*(0.55+S.bright/100*0.9)*(1-.55*SAND.k)*fxSunI;
 _sunColor.setHex(0xfff2dc).lerp(_dusk,Math.max(0,Math.min(1,1-sunHeight*2.2)));
 sunLight.color.copy(_sunColor);
 hemi.intensity=((RBX.on?RBX.ambFloor:0.12)+dayFactor*0.85*(RBX.on?RBX.ambBoost:1))*(0.55+S.bright/100*0.9)*(1-.15*SAND.k)*fxAmb;

 let top,bot;
 if(sunHeight>0.25){const t=Math.max(0,1-(sunHeight-0.25)/0.35);top=_top.copy(dayTop).lerp(duskTop,t);bot=_bot.copy(dayBot).lerp(duskBot,t);}
 else if(sunHeight>-0.15){const t=(sunHeight+0.15)/0.4;top=_top.copy(duskTop).lerp(nightTop,1-t);bot=_bot.copy(duskBot).lerp(nightBot,1-t);}
 else{top=nightTop;bot=nightBot;}
 if(biomeT>.001&&dayFactor>0){const k=biomeT*.24*dayFactor;top.lerp(_pkTop,k);bot.lerp(_pkBot,k*1.25)}   // top/bot aqui são cópias (_top/_bot) quando dayFactor>0
 if(SAND.k>.001&&dayFactor>0){const k=SAND.k,b=.35+.65*dayFactor;top.lerp(_sdT.copy(_sdTop).multiplyScalar(b),k*.92);bot.lerp(_sdB.copy(_sdBot).multiplyScalar(b),k*.95)}   // céu e horizonte da cor da poeira (sem borda de névoa)
 skyMat.uniforms.topColor.value.copy(top);
 skyMat.uniforms.bottomColor.value.copy(bot);
 /* O céu escreve a cor "crua" (já em sRGB). Com o composer o passe final converte linear→sRGB,
    então o céu entra convertido para linear e sai igualzinho ao modo sem bloom. */
 if(useComposer()){skyMat.uniforms.topColor.value.convertSRGBToLinear();skyMat.uniforms.bottomColor.value.convertSRGBToLinear()}
 /* nuvens: brancas de dia, alaranjadas no pôr do sol, azul-escuro à noite; deslizam devagar */
 cloudT+=dt;
 _cl.setHex(0x1b2438).lerp(_clDay,dayFactor);
 _cl.lerp(_clDusk,Math.max(0,Math.min(1,1-sunHeight*2.2))*Math.min(1,dayFactor*2.2)*.7);
 if(SAND.k>.001)_cl.lerp(_sdCl,SAND.k*.7);
 _cs.copy(_cl).multiplyScalar(.72);
 skyMat.uniforms.cloudColor.value.copy(_cl);
 skyMat.uniforms.cloudShade.value.copy(_cs);
 skyMat.uniforms.cloudAmt.value=(.3+.7*dayFactor)*(1-.6*SAND.k);
 skyMat.uniforms.cloudTime.value=cloudT;
 if(useComposer()){skyMat.uniforms.cloudColor.value.convertSRGBToLinear();skyMat.uniforms.cloudShade.value.convertSRGBToLinear()}
 skyMat.uniforms.sunD.value.set(sunX,sunY,0).normalize();
 skyMat.uniforms.sunAmt.value=S.grade?Math.max(0,Math.min(1,(sunHeight+.12)*4))*(.6+.9*Math.max(0,1-Math.abs(sunHeight)*2.5))*(1-SAND.k):0;
 skyDome.position.copy(cam.position);

 /* sol mais forte e maior perto do horizonte */
 const hb=1+(1-Math.abs(sunHeight))*0.8;
 sunMat.color.setRGB(5*hb,4.5*hb*0.9,3*hb*0.6);if(SAND.k>.001)sunMat.color.multiplyScalar(1-.9*SAND.k);
 sunGlow.scale.set(sunGlow.userData.size*hb*(1-.65*SAND.k),sunGlow.userData.size*hb*(1-.65*SAND.k),1);
 moonMat.color.setRGB(2.5,2.7,3.2);

 starMat.opacity=Math.max(0,Math.min(1,(-sunHeight+0.2)/0.4))*(1-SAND.k);
 stars.position.copy(cam.position);
if(scene.fog){
  scene.fog.color.copy(bot);
  if(CHERRY_FOG.k>.001){
  const day=CHERRY_FOG.biome==='forest'?_forestFogSrgbDay:_chFogSrgbDay;
  const night=CHERRY_FOG.biome==='forest'?_forestFogSrgbNight:_chFogSrgbNight;
  _chFogSrgbMix.copy(day).lerp(night,CHERRY_FOG.night);scene.fog.color.lerp(_chFogSrgbMix,CHERRY_FOG.k*.78)
 }
 }
 if(scene.fog&&!(fogPass&&fogPass.enabled)){   // fallback linear de névoa quando o pós-processamento volumétrico está desligado
  const sandNear=FOGN0+(4-FOGN0)*SAND.k,sandFar=FOGF0+(46-FOGF0)*SAND.k;
  if(SAND.k>.001||CHERRY_FOG.k>.001){scene.fog.near=Math.min(sandNear,FOGN0*(1-.72*CHERRY_FOG.k));scene.fog.far=Math.min(sandFar,FOGF0*(1-.55*CHERRY_FOG.k));sandFogD=true}
  else if(sandFogD){scene.fog.near=FOGN0;scene.fog.far=FOGF0;sandFogD=false}
 }

 sunMesh.visible=sunHeight>-0.35;
 moonMesh.visible=sunHeight<0.35;
}

/* ---------- Tempestade de areia (estado vindo de sandstorm.js) ---------- */
const SAND={k:0,wx:1,wz:0};
const CHERRY_FOG={k:0,night:0,biome:'cherry'};
const _chFogDay=new THREE.Color(0xe9c8d7).convertSRGBToLinear(),_chFogNight=new THREE.Color(0x8790a7).convertSRGBToLinear(),_chFogMix=new THREE.Color(),_chFogSrgbDay=new THREE.Color(0xe9c8d7),_chFogSrgbNight=new THREE.Color(0x8790a7),_forestFogDay=new THREE.Color(0xe5e7e9).convertSRGBToLinear(),_forestFogNight=new THREE.Color(0x858d9b).convertSRGBToLinear(),_forestFogSrgbDay=new THREE.Color(0xe5e7e9),_forestFogSrgbNight=new THREE.Color(0x858d9b),_chFogSrgbMix=new THREE.Color();
const overlay=new THREE.Scene();   // desenhado DEPOIS da névoa/pós (grãos de areia): a névoa apagaria o que estivesse na cena principal
let FOGN0=60,FOGF0=100,sandFogD=false;
const _sandA=new THREE.Color(0xcf9a5e).convertSRGBToLinear(),_sa=new THREE.Color(),_sdTop=new THREE.Color(0xa87a48),_sdBot=new THREE.Color(0xcfa268),_sdCl=new THREE.Color(0xc8a070),_sdT=new THREE.Color(),_sdB=new THREE.Color(),_rs=new THREE.Vector2();
function setSand(k,wx,wz){SAND.k=k;SAND.wx=wx;SAND.wz=wz}
function setCherryFog(k,night=0,biome='cherry'){CHERRY_FOG.k=Math.max(0,Math.min(1,k||0));CHERRY_FOG.night=Math.max(0,Math.min(1,night||0));CHERRY_FOG.biome=biome==='forest'?'forest':'cherry'}
function sandAmb(){const sh=Math.sin(dayTime*Math.PI*2),df=Math.max(0,Math.min(1,(sh+.15)/.5));_sa.copy(_sandA).multiplyScalar(.1+.9*df)}   // cor da poeira (linear), escura à noite
function drawOverlay(){
 const ch=overlay.children;let on=false;for(let i=0;i<ch.length;i++)if(ch[i].visible){on=true;break}
 if(!on)return;
 const ac=R.autoClear;R.autoClear=false;R.render(overlay,cam);R.autoClear=ac;
}
function updateFog(dt){
 if(!fogPass||!fogPass.enabled)return;
 const u=fogPass.uniforms,sh=sunLight.shadow;
 fogTime+=dt;baseYs+=(groundY-baseYs)*(1-Math.exp(-dt*1.5));
 const sunH=Math.sin(dayTime*Math.PI*2),dayF=Math.max(0,Math.min(1,(sunH+.15)/.5));
 const golden=Math.max(0,Math.min(1,1-Math.abs(sunH)*3));          // amanhecer/entardecer: névoa mais densa
 u.time.value=fogTime;u.baseY.value=baseYs-1.5;
 u.dens.value=FOG.dens*(1+1.3*golden)*(S.vfog>1?1:.85)*(1+2.4*CHERRY_FOG.k)*fxFogK;u.volK.value=fxVol;
 /* luz ambiente = cor do horizonte (já linear quando o composer está ativo); sol = cor da luz × dia */
 u.fogCol.value.copy(skyMat.uniforms.bottomColor.value).multiplyScalar(.55+.45*dayF);
 if(CHERRY_FOG.k>.001){
  const day=CHERRY_FOG.biome==='forest'?_forestFogDay:_chFogDay;
  const night=CHERRY_FOG.biome==='forest'?_forestFogNight:_chFogNight;
  _chFogMix.copy(day).lerp(night,CHERRY_FOG.night);u.fogCol.value.lerp(_chFogMix,CHERRY_FOG.k*.86)
 }
 _sc.copy(sunLight.color);if(!useComposer())_sc.convertSRGBToLinear();
 u.sunCol.value.copy(_sc).multiplyScalar(dayF*1.7);
 if(SAND.k>.001){u.fogCol.value.lerp(_sa,SAND.k*.88);u.sunCol.value.multiplyScalar(1-.5*SAND.k)}   // poeira ocre, sol quase apagado
 u.sand.value=SAND.k;u.sandDir.value.set(SAND.wx,SAND.wz);
 {const w=Math.max(SAND.k,CHERRY_FOG.k),wMax=FOG.maxDist*(1-.42*SAND.k)*(1-.58*CHERRY_FOG.k);   // w = quanto o clima (areia/cerejeiral) quer névoa perto da câmera
  const eN=FARW*EDGE_NEAR,eF=FARW*EDGE_FAR+10;
  u.nearD.value=eN*(1-w);u.maxDist.value=Math.max(u.nearD.value+8,eF+(wMax-eF)*w);
  u.steps.value=Math.min(32,Math.round(fogSteps*(1+.6*w)));}
 _sd.copy(sunLight.position).sub(sunLight.target.position).normalize();u.sunDir.value.copy(_sd);
 const useSh=S.vfog>0&&S.shadow>0&&sunLight.castShadow&&sh.map;
 u.useShadow.value=useSh?1:0;
 if(useSh){u.tShadow.value=sh.map.texture;u.shadowMat.value.copy(sh.matrix)}
}
function update(dt){dt=dt||0.016;if(SAND.k>.001)sandAmb();updateCelestial(dt);updateFog(dt);heatT+=dt;if(finPass){const fu=finPass.uniforms;fu.uTime.value=heatT;fu.uHeat.value=heatV;fu.uSand.value=SAND.k;if(SAND.k>.001)fu.uSCol.value.copy(_sa)}}
function setHeat(v){heatV=v}
/* Sistema de shaders do jogador: f = {on,exposure,contrast,saturation,vibrance,tint:[r,g,b],sharpen,rays,post,vig,grain,bloom,bloomRadius}. Só mexe em uniforms (sem recompilar). */
function setFx(f){
 if(!finPass)return false;const u=finPass.uniforms;fxOn=!!f.on;fxRays=fxOn?f.rays:0;
 u.uFxOn.value=fxOn?1:0;u.uGrade.value.set(f.exposure,f.contrast,f.saturation,f.vibrance);u.uTint.value.set(f.tint[0],f.tint[1],f.tint[2]);
 u.uSharp.value=f.sharpen;u.uRays.value=0;fxGod=fxOn?Math.max(0,f.rays):0;u.uPost.value=f.post;u.uVig.value=f.vig;u.uGrain.value=f.grain;
 fxAmb=f.amb!==undefined?f.amb:1;fxSunI=f.sunInt!==undefined?f.sunInt:1;fxVol=f.vol!==undefined?f.vol:1;fxFogK=f.volDens!==undefined?f.volDens:1;
 todLock=(f.tod!==undefined&&f.tod>=0)?((f.tod-6)/24+1)%1:-1;   // hora h (0–23): 6h = nascer do sol, 12h = meio-dia, 18h = pôr do sol, 0h = meia-noite
 fxBK=(fxOn&&f.bloom!=null&&!isNaN(f.bloom)&&f.bloom>.001)?f.bloom:1;fxBR=(fxOn&&f.bloomRadius!=null&&!isNaN(f.bloomRadius)&&f.bloomRadius>.001)?f.bloomRadius:1;   // multiplicador 0/ausente do editor NÃO zera o bloom (antes: strength×0 = bloom invisível com o editor ligado)
 bloomSync();console.log('[OWM] setFx bloom: editor='+f.bloom+' raio='+f.bloomRadius+' → força efetiva='+(bloomPass?bloomPass.strength.toFixed(2):'n/a')+' | S.bloom='+S.bloom+' on='+fxOn);   // com o editor desligado, vale só a config do Bloom
 return true}
const _sv=new THREE.Vector3();
function updateSunScreen(){   // posição do sol na tela (0..1) para os raios
 const u=finPass.uniforms.uSunP.value;if(!sunMesh.visible){u.z=0;return}
 cam.updateMatrixWorld();_bi.copy(cam.matrixWorld).invert();_sv.copy(sunMesh.position).applyMatrix4(_bi);
 if(_sv.z>=0){u.z=0;return}_sv.applyMatrix4(cam.projectionMatrix);u.set(_sv.x*.5+.5,_sv.y*.5+.5,1)}
let biomeT=0;function setBiome(v){biomeT=v}   // 0..1: peso do cerejeiral -> céu/névoa levemente rosados de dia
const _pkTop=new THREE.Color(0xe39ec2),_pkBot=new THREE.Color(0xffd6e4);
function setGround(y){groundY=y}
const _bv=new THREE.Vector3(),_bi=new THREE.Matrix4();
/* Só o sol (~5) e a lua (~2,7) passam do threshold do bloom; se nenhum está perto do quadro, o passe inteiro é pulado (margem 2x o quadro, a cauda do blur chega longe). */
function bodyNearScreen(m){
 if(!m.visible)return false;
 _bv.copy(m.position).applyMatrix4(_bi);if(_bv.z>=0)return false;
 const k=-_bv.z*Math.tan(cam.fov*Math.PI/360)*2;
 return Math.abs(_bv.y)<k&&Math.abs(_bv.x)<k*cam.aspect;
}
function render(){
 if(finPass)R.getDrawingBufferSize(finPass.uniforms.uRes.value);
 R.getDrawingBufferSize(_rs);if(aaPass&&aaPass.enabled)aaPass.uniforms.rcp.value.set(1/_rs.x,1/_rs.y);
 if(sharpPass&&sharpPass.enabled)sharpPass.uniforms.rcp.value.set(1/_rs.x,1/_rs.y);
 if(bloomPass)bloomPass.enabled=bloomWant;   // bloom vale pra QUALQUER pixel acima do threshold (emissivos, lentes, fogo, sol, lua...), não só sol/lua
 if(fogPass&&fogPass.enabled&&useComposer()){
  cam.updateMatrixWorld();const u=fogPass.uniforms;
  u.projInv.value.copy(cam.projectionMatrixInverse);u.camWorld.value.copy(cam.matrixWorld);u.camPos.value.setFromMatrixPosition(cam.matrixWorld);
 }
 if(finPass&&SAND.k>.001){   // direção do vento projetada na tela (eixo "direita" da câmera) + resolução, pros rastros
  cam.updateMatrixWorld();const e=cam.matrixWorld.elements;
  let fx=SAND.wx*e[0]+SAND.wz*e[2];if(Math.abs(fx)<.45)fx=fx<0?-.45:.45;
  finPass.uniforms.uFlow.value.set(fx,-.12);R.getDrawingBufferSize(_rs);finPass.uniforms.uRes.value.copy(_rs);
 }
  if(fxRays>.001&&finPass)updateSunScreen();
  let godOn=false;
  if(godPass&&finPass&&fxGod>.001&&useComposer()){
   const su=finPass.uniforms.uSunP.value,sh=Math.sin(dayTime*Math.PI*2),dayF=Math.max(0,Math.min(1,(sh+.15)/.5));
   if(dayF>.02){
    const golden=Math.max(0,Math.min(1,1-Math.abs(sh)*3)),k=fxGod*dayF*(1+1.1*golden)*.35*(1-SAND.k);
    let fade=0;
    if(su.z>.5){const off=Math.max(Math.abs(su.x-.5),Math.abs(su.y-.5))*2,t=Math.max(0,Math.min(1,(off-1)/1.2));fade=1-t*t*(3-2*t)}   // termo de tela some aos poucos quando o sol sai da tela
    const sm=sunLight.shadow,gu=godPass.uniforms;
    const useSh=S.shadow>0&&sunLight.castShadow&&!!sm.map;
    if(k>.002&&(fade>.01||useSh)){
     godOn=true;_gc.copy(sunLight.color).convertSRGBToLinear();
     gu.sunOn.value=fade>.01?1:0;gu.sunP.value.set(su.x,su.y);gu.aspect.value=cam.aspect;gu.steps.value=OWM.touch?20:32;
     gu.sunR.value=.04/Math.tan(cam.fov*Math.PI/360)*1.25;
     gu.projInv.value.copy(cam.projectionMatrixInverse);gu.camWorld.value.copy(cam.matrixWorld);gu.camPos.value.setFromMatrixPosition(cam.matrixWorld);
     gu.sunDir.value.copy(sunLight.position).sub(sunLight.target.position).normalize();
     gu.useShadow.value=useSh?1:0;gu.wsteps.value=OWM.touch?20:32;gu.maxDist.value=48;gu.wDens.value=1.8;
     if(useSh){gu.tShadow.value=sm.map.texture;gu.shadowMat.value.copy(sm.matrix)}
     const f=finPass.uniforms;f.uGodCol.value.set(_gc.r*k,_gc.g*k,_gc.b*k);f.uGodMix.value.set(fade,useSh?1:0);f.tGod.value=godTex;
    }
   }
  }
  if(godPass)godPass.enabled=godOn;if(finPass)finPass.uniforms.uGodOn.value=(godOn&&godTex)?1:0;
 if(useComposer()){
  const chk=fogPass&&fogPass.enabled&&fogChecks<6,gl=chk?R.getContext():null;
  if(chk)gl.getError();                                   // limpa erros antigos
  composer.render();
  if(chk){fogChecks++;const e=gl.getError();
   if(e!==gl.NO_ERROR){fogBroken=true;fogPass.enabled=false;console.warn('[OWM] Névoa volumétrica desativada: erro de GL 0x'+e.toString(16)+' ao renderizar o passe.')}}
  if(chk){try{const pr=R.info&&R.info.programs;if(pr)for(let i=0;i<pr.length;i++){const d=pr[i].diagnostics;if(d&&d.runnable===false&&!fogBroken){fogBroken=true;fogPass.enabled=false;console.warn('[OWM] Névoa volumétrica desativada: shader não compilou.',d.fragmentShader&&d.fragmentShader.log||d.runnable)}}}catch(_){}}   // shader que não compila vira passe preto: desliga a névoa em vez de deixar a tela preta
 }else R.render(scene,cam);
 drawOverlay();
}

addEventListener('resize',resize);resize();
function setBloom(o){o=o||{};const m={strength:'bloomStr',radius:'bloomRad',threshold:'bloomThr',knee:'bloomKnee'};for(const k in m)if(o[k]!==undefined)S[m[k]]=Math.round(o[k]*100);if(o.on!==undefined)S.bloom=o.on?1:0;bloomSync();if(OWM.applyAll)OWM.applyAll()}
const getBloom=()=>{bloomRead();return{on:!!S.bloom,strength:BLOOM.strength,radius:BLOOM.radius,threshold:BLOOM.threshold,knee:BLOOM.knee}};
const bloomStatus=()=>({available:!!bloomPass,why:bloomWhy,on:!!S.bloom,active:!!(bloomPass&&bloomPass.enabled),strength:bloomPass?bloomPass.strength:0,threshold:bloomPass?bloomPass.threshold:0,composer:useComposer()});
/* ajuste rápido pelo console: OWM.post.setGraphics({ao:1,sharp:45,grade:1}) */
function setGraphics(o){for(const n of['ao','sharp','grade'])if(o&&o[n]!==undefined)S[n]=Number(o[n])||0;OWM.st('bc.s',S);syncAA();return{ao:S.ao,sharp:S.sharp,grade:S.grade}}
OWM.post={setHorizon,setGraphics,setBloom,getBloom,bloomStatus,setFx,hasFx:()=>!!finPass,hasVolFog:()=>!!fogPass,targetFps,sunOff,setBiome,setHeat,setSand,setCherryFog,overlay,apply,update,resize,render,setGround,sample,info,dynReset,skyDome,hemi,sunLight,sunMesh,moonMesh,bloomActive:useComposer,getNightFactor:()=>{const h=Math.sin(dayTime*Math.PI*2);return 1-Math.max(0,Math.min(1,(h+.15)/.5))}};
})();
