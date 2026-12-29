/* Open World Mayhem — personalização dos controles do HUD (estilo "Personalizar controles" do Minecraft).
   - Edição direto na tela do jogo: os botões REAIS ficam visíveis e você arrasta cada um com o dedo/mouse.
   - Ímã de alinhamento (bordas, centro e outros botões) com linhas-guia.
   - Tamanho, opacidade, visibilidade e "voltar ao padrão" por botão.
   - Layouts separados para Retrato e Paisagem (gire o aparelho para editar o outro).
   - Posição guardada como ÂNCORA (canto mais próximo + distância em px), então não quebra em telas diferentes.
   - Layout salvo é ESPARSO: só o que você mexeu é gravado; o resto continua vindo do CSS original do jogo. */
(()=>{
'use strict';
const O=window.OWM;
if(!O||!O.screens||!O.screens.settings||!O.screens.pause)return;
const {E,B,go,ld,st,toast,$}=O;
const KEY='bc.hud.layout.v3',V2='bc.hud.layout.v2',V1='bc.hud.layout.v1';
const IDS=['joy','bJump','bPunch','bM1','bM2','bKick','bBlock','bSwap','bDash','bFly','bSmash','bTackle','bGunEquip','gunAmmo','bLaser','bMode','bDisab','bBarr','bElec','bSwarm','bBreath','bHBarr','bScar','bHStomp','bHSun','bHTor','bHForm','bStand','bStBarr','bLock','bShiftLock','bInv','bSprint','bPause','collect'];
const SEL={};IDS.forEach(id=>SEL[id]='#'+id);
const META={
 joy:{label:'Joystick',min:40,max:200,drag:true,round:true},
 bJump:{label:'Pular',min:20,max:112,drag:true},
 bPunch:{label:'Socar',min:20,max:112,drag:true},
 bM1:{label:'M1 (6 dano)',min:20,max:112,drag:true},
 bM2:{label:'M2 (8 dano)',min:20,max:112,drag:true},
 bKick:{label:'Chute (14 dano)',min:20,max:112,drag:true,dyn:true,anchor:'bM1'},
 bBlock:{label:'Block (-25% dano)',min:20,max:112,drag:true,dyn:true,anchor:'bM1'},
 bSwap:{label:'Trocar M1/M2 ⇄ Chute/Block',min:20,max:112,drag:true},
 bDash:{label:'Dash',min:20,max:112,drag:true},
 bFly:{label:'Voo (Jetpack)',min:20,max:112,drag:true,dyn:true,anchor:'bM2',note:'Aparece no jogo só com o jetpack equipado.'},
 bSmash:{label:'Soco Impacto (Jetpack)',min:20,max:112,drag:true,dyn:true,anchor:'bM2',note:'Aparece no jogo só com o jetpack equipado.'},
 bTackle:{label:'Tackle (Jetpack)',min:20,max:112,drag:true,dyn:true,anchor:'bM2',note:'Aparece no jogo só com o jetpack equipado.'},
 bGunEquip:{label:'Equipar Stun Gun',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só com a Stun Gun comprada/ativa.'},
 gunAmmo:{label:'Munição (Stun Gun)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só com a Stun Gun equipada.'},
  bDisab:{label:'Disabler (Android)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só com a skill Disabler. Canhões das costas: stun + eletricidade (tecla I). Padrão: à esquerda do botão Laser.'},
  bBarr:{label:'Shoot Barrage (Power 1)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só com a skill Power 1. Barragem de tiros carregados (tecla 2).'},
  bElec:{label:'Electric Bullets (Power 2)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só com a skill Power 2. Tiro elétrico duplo (tecla 3).'},
  bSwarm:{label:'Enxame (Android)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só com a skill do Android (tecla K).'},
 bMode:{label:'Mode (Android)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só com a sub-raça Android. Guarda/tira o canhão. Padrão: acima do botão Laser.'},
  bLaser:{label:'Laser (Android)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só com a sub-raça Android. Padrão: acima do joystick.'},
 bBreath:{label:'Respirar (Hamon)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só para Humano com a habilidade Hamon. Padrão: acima do joystick.'},
 bHBarr:{label:'Overdrive Barrage (Hamon)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só para Humano com a habilidade Hamon. Padrão: acima do joystick.'},
 bScar:{label:'Scarlet Overdrive (Hamon)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só para Humano com a habilidade Hamon. Padrão: acima do joystick.'},
 bHStomp:{label:'Overdrive Stomp (Hamon)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só para Humano com a habilidade Hamon. Padrão: acima do joystick.'},
 bHSun:{label:'Sunlight Yellow Overdrive (Hamon)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só para Humano com a habilidade Hamon. Padrão: acima do joystick.'},
 bHTor:{label:'Tornado Overdrive (Hamon)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só para Humano com a habilidade Hamon. Padrão: acima do joystick.'},
 bHForm:{label:'Transformar (Hamon)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece só para Humano com a Lifeform 1. Padrão: acima do joystick.'},
 bStBarr:{label:'Barrage (Star Platinum)',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece com o stand manifestado e o Barrage desbloqueado (tecla G).'},
 bStand:{label:'Manifestar Stand',min:20,max:112,drag:true,dyn:true,anchor:'bM1',note:'Aparece depois de usar a Flecha Stand (tecla 5).'},
  bLock:{label:'Lock-on (LOCK)',min:20,max:88,drag:true},
 bShiftLock:{label:'Shift Lock (SL)',min:20,max:88,drag:true},
 bInv:{label:'Inventário',min:20,max:112,drag:true},
 bSprint:{label:'Sprint',min:20,max:112,drag:true},
 bPause:{label:'Pausa',min:20,max:88,drag:true},
 collect:{label:'Coletar',min:20,max:96,drag:false}
};
const COLLECT_BASE=52;
const COLLECT_NOTE='Este botão aparece sobre o item coletável quando você chega perto — a posição é automática.';
/* botões "dinâmicos" (FLY, SOCO IMPACTO, CHUTE, BLOCK): o jogo cria/posiciona/mostra eles sozinho. Por isso o layout deles vai por regras !important
   numa <style> (vale mesmo antes do botão existir e não briga com o posicionamento do jogo) e o tamanho padrão segue o do M1/M2 (anchor). */
const clone=v=>JSON.parse(JSON.stringify(v));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const fin=v=>v!=null&&v!==''&&Number.isFinite(+v);
const ORI=()=>innerWidth>=innerHeight?'landscape':'portrait';
const ORI_LABEL={portrait:'Retrato',landscape:'Paisagem'};
const emptyCfg=()=>({schema:'owm-hud-layout',version:3,profiles:{portrait:{controls:{}},landscape:{controls:{}}}});
const isEmpty=c=>!c||['portrait','landscape'].every(o=>!Object.keys(c.profiles[o].controls).length);
const entry=(cfg,id,create)=>{const p=cfg.profiles[ORI()].controls;return p[id]||(create?(p[id]={}):null)};

let active=null,draft=null,editing=false,selected=null,returnScreen='pause',snapOn=true,hudWasHidden=false,dynState=null;
const dynStyle=E('style',null,null,document.head);dynStyle.id='hud-dyn-custom-style';
/* Durante a edição, os botões REAIS que ficam fora do #hud (FLY, IMPACTO, TACKLE, CHUTE, BLOCK) não podem receber toque:
   eles têm z-index alto e ficavam POR CIMA das alças de arrastar, "engolindo" o dedo (e disparando a ação em vez de mover). */
const edCss=E('style',null,null,document.head);edCss.id='hud-ed-pointer-fix';
edCss.textContent='body.hud-editing #bFly,body.hud-editing #bSmash,body.hud-editing #bTackle,body.hud-editing #bKick,body.hud-editing #bBlock,body.hud-editing #bGunEquip,body.hud-editing #bStand,body.hud-editing #bStBarr,body.hud-editing #gunAmmo,body.hud-editing #bLaser,body.hud-editing #bMode,body.hud-editing #bDisab,body.hud-editing #bBarr,body.hud-editing #bElec,body.hud-editing #bSwarm,body.hud-editing #bBreath,body.hud-editing #bHBarr,body.hud-editing #bScar,body.hud-editing #bHStomp,body.hud-editing #bHSun,body.hud-editing #bHTor,body.hud-editing #bHForm{pointer-events:none!important}';
const BUILD='build 10';
const callGame=fn=>{try{O.hudExt&&O.hudExt[fn]&&O.hudExt[fn]()}catch(e){}};


/* ---------- medidas: safe areas e tamanhos originais (vindos do CSS) ---------- */
const probe=E('div',null,null,document.body);
probe.style.cssText='position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
function insets(){return{t:0,r:0,b:0,l:0}}   // sem margem: botões vão até a borda

const CLEAR=['min-width','min-height','display','left','top','right','bottom','width','height','font-size','padding','opacity','transform'];
function clearEl(el,id){
 el.classList.remove('hud-custom-hidden');
 for(const p of CLEAR)el.style.removeProperty(p);
 if(id==='joy'){const k=el.querySelector('#knob');if(k)for(const p of ['left','top','width','height'])k.style.removeProperty(p)}
}
let defCache=null,defKey='';
function defaults(){
 const key=innerWidth+'x'+innerHeight;
 if(defCache&&defKey===key)return defCache;
 for(const id of IDS){const el=$(SEL[id]);if(el&&!META[id].dyn)clearEl(el,id)}
 defCache={};
 for(const id of IDS){
  if(META[id].dyn)continue;
  const el=$(SEL[id]);
  if(id==='collect'||!el){defCache[id]={size:COLLECT_BASE,font:13};continue}
  const cs=getComputedStyle(el);
  defCache[id]={size:parseFloat(cs.width)||64,font:parseFloat(cs.fontSize)||13};
 }
 for(const id of IDS){const m=META[id];if(m.dyn){const an=defCache[m.anchor];defCache[id]={size:an?an.size:64,font:an?an.font:13}}}   // padrão = tamanho do M1/M2
 defKey=key;return defCache;
}

/* ---------- aplicar layout nos botões reais ---------- */
function effSize(ctl,id,d){const e=ctl[id],m=META[id];return e&&e.size!=null?clamp(+e.size,m.min,m.max):d[id].size}
function syncDyn(ctl,isEditing,W,H,ins,d){
 const css=[];
 for(const id of IDS){
  const m=META[id];if(!m.dyn)continue;
  const e=ctl[id]||{},rules=[],an=d[m.anchor]||{size:64,font:13};
  const size=e.size!=null?clamp(+e.size,m.min,m.max):effSize(ctl,m.anchor,d);
  if(e.size!=null)rules.push('min-width:0!important','min-height:0!important','padding:0!important','width:'+size+'px!important','height:'+size+'px!important','font-size:'+(an.font*size/an.size)+'px!important');
  const p=e.pos;
  if(p&&m.drag){
   if(p.ax==='l')rules.push('left:'+clamp(+p.ox,ins.l,W-size-ins.r)+'px!important','right:auto!important');
   else rules.push('right:'+clamp(+p.ox,ins.r,W-size-ins.l)+'px!important','left:auto!important');
   if(p.ay==='t')rules.push('top:'+clamp(+p.oy,ins.t,H-size-ins.b)+'px!important','bottom:auto!important');
   else rules.push('bottom:'+clamp(+p.oy,ins.b,H-size-ins.t)+'px!important','top:auto!important');
  }
  if(e.opacity!=null)rules.push('opacity:'+clamp(+e.opacity,.15,1)+'!important');
  if(e.visible===false){if(isEditing)rules.push('opacity:.28!important');else rules.push('display:none!important')}
  if(isEditing)rules.push('display:flex!important');   // no editor todos aparecem (inclusive os do jetpack), mesmo fora de partida
  if(rules.length)css.push('#'+id+'{'+rules.join(';')+'}');
 }
 dynStyle.textContent=css.join('\n');
 dynState={ctl};
 pinDyn();
}
/* Fixa a posição/tamanho escolhidos DIRETO no elemento (inline + !important) e marca data-owm-moved="1".
   O jogo (altPlace / jpPlace) respeita essa marca e para de reposicionar o botão — assim CHUTE, BLOCK, IMPACTO e TACKLE
   realmente ficam onde você arrastou. Roda também em intervalo pra pegar botões que o jogo cria depois (jetpack). */
function pinDyn(){
 if(!dynState)return;
 const ctl=dynState.ctl,W=innerWidth,H=innerHeight,ins=insets(),d=defaults();
 for(const id of IDS){
  const m=META[id];if(!m.dyn)continue;
  const el=$(SEL[id]);if(!el)continue;
  const e=ctl[id]||{},p=e.pos;
  if(p&&m.drag){
   const size=e.size!=null?clamp(+e.size,m.min,m.max):effSize(ctl,m.anchor,d);
   const set=(k,v)=>el.style.setProperty(k,v,'important');
   el.dataset.owmMoved='1';
   set('position','fixed');set('margin','0');set('box-sizing','border-box');
   set('width',size+'px');set('height',size+'px');set('min-width','0');set('min-height','0');set('padding','0');
   if(p.ax==='l'){set('left',clamp(+p.ox,ins.l,W-size-ins.r)+'px');set('right','auto')}
   else{set('right',clamp(+p.ox,ins.r,W-size-ins.l)+'px');set('left','auto')}
   if(p.ay==='t'){set('top',clamp(+p.oy,ins.t,H-size-ins.b)+'px');set('bottom','auto')}
   else{set('bottom',clamp(+p.oy,ins.b,H-size-ins.t)+'px');set('top','auto')}
  }else if(el.dataset.owmMoved==='1'){
   delete el.dataset.owmMoved;
   for(const k of ['left','top','right','bottom','width','height'])el.style.removeProperty(k);
  }
 }
}
setInterval(pinDyn,500);

function apply(cfg,isEditing){
 const d=defaults(),W=innerWidth,H=innerHeight,ins=insets();
 const ctl=cfg?cfg.profiles[ORI()].controls:{};
 for(const id of IDS){
  const m=META[id];if(m.dyn)continue;   // FLY / SOCO / CHUTE / BLOCK: ver syncDyn
  const el=$(SEL[id]);if(!el)continue;
  clearEl(el,id);
  const e=ctl[id]||{};
  const hidden=e.visible===false&&id!=='bPause';
  if(e.opacity!=null)el.style.opacity=String(clamp(+e.opacity,.15,1));
  if(hidden){if(isEditing)el.style.opacity='.28';else el.style.display='none'}
  const size=e.size!=null?clamp(+e.size,m.min,m.max):d[id].size;
  if(id==='collect'){   // a posição do Coletar é calculada pelo sistema de coleta; só tamanho/opacidade/visibilidade
   if(e.size!=null){const s=size/COLLECT_BASE;el.style.fontSize=(13*s)+'px';el.style.padding=(6*s)+'px '+(14*s)+'px'}
   continue;
  }
  if(e.size!=null){
   el.style.width=size+'px';el.style.height=size+'px';el.style.minWidth=el.style.minHeight='0';el.style.padding='0';
   el.style.fontSize=(d[id].font*size/d[id].size)+'px';
   if(id==='joy'){const k=el.querySelector('#knob');if(k){const inner=size*.3387;k.style.width=inner+'px';k.style.height=inner+'px';k.style.left=((size-inner)/2)+'px';k.style.top=((size-inner)/2)+'px'}}
  }
  const p=e.pos;
  if(p&&m.drag){
   if(p.ax==='l'){el.style.left=clamp(p.ox,ins.l,W-size-ins.r)+'px';el.style.right='auto'}
   else{el.style.right=clamp(p.ox,ins.r,W-size-ins.l)+'px';el.style.left='auto'}
   if(p.ay==='t'){el.style.top=clamp(p.oy,ins.t,H-size-ins.b)+'px';el.style.bottom='auto'}
   else{el.style.bottom=clamp(p.oy,ins.b,H-size-ins.t)+'px';el.style.top='auto'}
  }
 }
 syncDyn(ctl,isEditing,W,H,ins,d);
}
function posFromRect(left,top,w,h){
 const W=innerWidth,H=innerHeight,ax=left+w/2<W/2?'l':'r',ay=top+h/2<H/2?'t':'b';
 return{ax,ay,ox:Math.round(ax==='l'?left:W-left-w),oy:Math.round(ay==='t'?top:H-top-h)};
}

/* ---------- validação / migração ---------- */
function sanitize(raw){
 if(!raw||typeof raw!=='object')return null;
 if(raw.version===3&&raw.profiles){
  const out=emptyCfg();
  for(const o of ['portrait','landscape']){
   const src=(raw.profiles[o]&&raw.profiles[o].controls)||{};
   for(const id of IDS){
    const s=src[id];if(!s||typeof s!=='object')continue;const m=META[id],e={};
    const p=s.pos;
    if(m.drag&&p&&(p.ax==='l'||p.ax==='r')&&(p.ay==='t'||p.ay==='b')&&fin(p.ox)&&fin(p.oy))e.pos={ax:p.ax,ay:p.ay,ox:clamp(+p.ox,0,4000),oy:clamp(+p.oy,0,4000)};
    if(fin(s.size))e.size=clamp(+s.size,m.min,m.max);
    if(fin(s.opacity)&&+s.opacity<.999)e.opacity=clamp(+s.opacity,.15,1);
    if(s.visible===false&&id!=='bPause')e.visible=false;
    if(Object.keys(e).length)out.profiles[o].controls[id]=e;
   }
  }
  if(raw.savedAt)out.savedAt=raw.savedAt;
  return out;
 }
 return migrateOld(raw);
}
/* formatos antigos (v1/v2): centro em % da tela. Convertido para a orientação atual. */
function migrateOld(raw){
 const src=raw&&raw.controls;
 if(!src||raw.mode==='original'||raw.coordinateSystem==='css-anchor-offsets')return null;
 const bad={joy:[24,81,124],bJump:[86,86,64],bPunch:[65,86,64],bM1:[0,0,64],bM2:[0,0,64],bSwap:[0,0,64],bDash:[65,94,64],bLock:[0,0,64],bShiftLock:[44,94,64],bInv:[86,76,64],bSprint:[86,94,64],bPause:[91,4,44],collect:[50,60,52]};
 const flagged=IDS.some(id=>src[id]&&['customPosition','customSize','customVisibility'].some(k=>typeof src[id][k]==='boolean'));
 const out=emptyCfg(),ctl=out.profiles[ORI()].controls,d=defaults();
 for(const id of IDS){
  const s=src[id];if(!s)continue;const m=META[id],e={};
  const posC=flagged?s.customPosition===true:(Number(s.x)!==bad[id][0]||Number(s.y)!==bad[id][1]);
  const sizeC=flagged?s.customSize===true:Number(s.size)!==bad[id][2];
  const visC=flagged?s.customVisibility===true:s.visible===false;
  if(sizeC&&fin(s.size))e.size=clamp(+s.size,m.min,m.max);
  if(posC&&m.drag&&fin(s.x)&&fin(s.y)){const sz=e.size!=null?e.size:d[id].size;e.pos=posFromRect(clamp(+s.x,0,100)/100*innerWidth-sz/2,clamp(+s.y,0,100)/100*innerHeight-sz/2,sz,sz)}
  if(visC&&s.visible===false&&id!=='bPause')e.visible=false;
  if(Object.keys(e).length)ctl[id]=e;
 }
 return isEmpty(out)?null:out;
}
function dropLegacy(){try{localStorage.removeItem(V1);localStorage.removeItem(V2)}catch(e){}}

/* ---------- carga inicial ---------- */
{
 const raw=ld(KEY,null);
 if(raw)active=sanitize(raw);
 else{const old=ld(V2,null)||ld(V1,null);if(old){const m=migrateOld(old);if(m){active=m;st(KEY,m)}dropLegacy()}}
 if(isEmpty(active))active=null;
 apply(active,false);
}

/* ---------- interface do editor ---------- */
const hudEl=$('#hud');
const root=E('div',null,null,document.body);root.id='hud-ed';root.classList.add('hidden');
const bg=E('div','hud-ed-bg',null,root);
E('div','hud-ed-safe',null,root);
const guideV=E('div','hud-ed-guide v hidden',null,root),guideH=E('div','hud-ed-guide h hidden',null,root);
const layer=E('div','hud-ed-layer',null,root);
const handles={};
for(const id of IDS){
 const h=E('button','hud-ed-h'+(META[id].round?' round':'')+(id==='collect'?' collect':''),null,layer);
 h.type='button';h.setAttribute('aria-label','Editar '+META[id].label);
 if(id==='collect')E('span','hud-ed-lbl','Coletar',h);
 E('span','hud-ed-tag',META[id].label,h);
 handles[id]=h;
 h.addEventListener('pointerdown',e=>onDown(id,e));
}
const tbar=E('div','hud-ed-top',null,root);
const bCancel=E('button','hud-ed-tbtn','✕ Cancelar',tbar),bReset=E('button','hud-ed-tbtn','↺ Resetar',tbar);
E('div','hud-ed-spacer',null,tbar);
const bMore=E('button','hud-ed-tbtn more','⋯',tbar),bSave=E('button','hud-ed-tbtn save','✓ Salvar',tbar);
for(const b of [bCancel,bReset,bMore,bSave])b.type='button';
const menu=E('div','hud-ed-menu hidden',null,root);
const mSnap=E('button','hud-ed-mi',null,menu),mExp=E('button','hud-ed-mi','Exportar JSON',menu),mImp=E('button','hud-ed-mi','Importar JSON',menu);
const fileInput=E('input',null,null,root);fileInput.type='file';fileInput.accept='.json,application/json';fileInput.hidden=true;

const stack=E('div','hud-ed-stack',null,root);
const hint=E('div','hud-ed-hint','Toque em um botão para selecionar · arraste para mover',stack);
const panel=E('div','hud-ed-panel hidden',null,stack);
const ph=E('div','hud-ed-ph',null,panel);
const uiName=E('span','hud-ed-name',null,ph),uiVis=E('button','hud-ed-pbtn',null,ph),uiReset=E('button','hud-ed-pbtn','↺ Padrão',ph);
uiVis.type=uiReset.type='button';
function slider(label,onInput){
 const row=E('label','hud-ed-row',null,panel);E('span',null,label,row);
 const input=E('input',null,null,row);input.type='range';input.step=1;
 const out=E('output',null,null,row);
 input.addEventListener('input',()=>onInput(+input.value));
 return{input,out};
}
const uiSize=slider('Tamanho',v=>{const e=entry(draft,selected,true);e.size=v;refresh()});
const uiOp=slider('Opacidade',v=>{const e=entry(draft,selected,true);if(v>=100)delete e.opacity;else e.opacity=v/100;refresh()});
uiOp.input.min=15;uiOp.input.max=100;
const uiNote=E('div','hud-ed-note hidden','Este botão aparece sobre o item coletável quando você chega perto — a posição é automática.',panel);
const uiOri=E('div','hud-ed-ori',null,stack);uiOri.style.whiteSpace='pre-line';

function diagOf(id,tag){
 const t=$('#'+id);if(!t)return tag+': NÃO EXISTE'+(O.hudExtErr?' (erro: '+(O.hudExtErr.message||O.hudExtErr)+')':'');
 const r=t.getBoundingClientRect(),cs=getComputedStyle(t);
 return tag+': '+cs.display+'/'+cs.visibility+'/op'+(+cs.opacity).toFixed(2)+' @'+Math.round(r.left)+','+Math.round(r.top)+' '+Math.round(r.width)+'x'+Math.round(r.height)+' z'+cs.zIndex+' bg='+cs.backgroundColor;
}
function oriText(){return 'Editando layout de '+ORI_LABEL[ORI()]+' · gire o aparelho para editar o outro · HUD '+BUILD+' · jogo '+(O.gameBuild?('build '+O.gameBuild):'ANTIGO')+' · tela '+innerWidth+'x'+innerHeight+'\n'+diagOf('bTackle','TACKLE')+'\n'+diagOf('bSmash','IMPACTO')}
function refresh(){apply(draft,true);callGame('place');positionHandles();renderPanel()}
function positionHandles(){
 for(const id of IDS){
  const h=handles[id],e=entry(draft,id,false)||{};
  h.classList.toggle('off',e.visible===false&&id!=='bPause');
  if(id==='collect'){
   const s=(e.size!=null?e.size:COLLECT_BASE)/COLLECT_BASE;
   h.style.fontSize=(13*s)+'px';h.style.padding=(6*s)+'px '+(14*s)+'px';
   h.style.opacity=e.visible===false?.35:(e.opacity!=null?e.opacity:1);continue;
  }
  const el=$(SEL[id]);
  if(!el){h.style.display='none';continue}
  const r=el.getBoundingClientRect();
  h.style.display=(r.width<2&&r.height<2)?'none':'';
  h.style.left=r.left+'px';h.style.top=r.top+'px';h.style.width=r.width+'px';h.style.height=r.height+'px';
  h.classList.toggle('tag-below',r.top<34);
 }
}
function renderPanel(){
 const has=!!selected;
 hint.classList.toggle('hidden',has);panel.classList.toggle('hidden',!has);
 uiOri.textContent=oriText();
 for(const id of IDS)handles[id].classList.toggle('sel',id===selected);
 if(!has)return;
 const id=selected,m=META[id],e=entry(draft,id,false)||{},d=defaults()[id];
 uiName.textContent=m.label;
 const size=e.size!=null?e.size:(m.dyn?effSize(draft.profiles[ORI()].controls,m.anchor,defaults()):d.size);
 uiSize.input.min=m.min;uiSize.input.max=m.max;uiSize.input.value=Math.round(size);
 uiSize.out.textContent=id==='collect'?Math.round(size/COLLECT_BASE*100)+'%':Math.round(size)+' px';
 const op=e.opacity!=null?e.opacity:1;uiOp.input.value=Math.round(op*100);uiOp.out.textContent=Math.round(op*100)+'%';
 const vis=e.visible!==false;
 uiVis.textContent=id==='bPause'?'● Sempre visível':(vis?'● Visível':'○ Oculto');
 uiVis.disabled=id==='bPause';uiVis.classList.toggle('off',!vis);
 const note=id==='collect'?COLLECT_NOTE:(m.note||'');uiNote.textContent=note;uiNote.classList.toggle('hidden',!note);
 uiReset.disabled=!(entry(draft,id,false)&&Object.keys(entry(draft,id,false)).length);
}
function select(id){selected=id;renderPanel()}
bg.addEventListener('pointerdown',e=>{e.preventDefault();menu.classList.add('hidden');if(selected){selected=null;renderPanel()}});
uiVis.onclick=()=>{if(!selected||selected==='bPause')return;const e=entry(draft,selected,true);if(e.visible===false)delete e.visible;else e.visible=false;refresh()};
uiReset.onclick=()=>{if(!selected)return;delete draft.profiles[ORI()].controls[selected];refresh()};

/* ---------- arrastar + ímã ---------- */
function targets(id){
 const ins=insets(),xs=[ins.l,innerWidth/2,innerWidth-ins.r],ys=[ins.t,innerHeight/2,innerHeight-ins.b];
 for(const o of IDS){
  if(o===id||o==='collect')continue;const el=$(SEL[o]);if(!el)continue;
  const r=el.getBoundingClientRect();if(r.width<2||r.height<2)continue;xs.push(r.left,r.left+r.width/2,r.right);ys.push(r.top,r.top+r.height/2,r.bottom);
 }
 return{xs,ys};
}
function snap(left,top,w,h,t){
 if(!snapOn)return{left,top};
 const TH=7;let bx=null,by=null;
 for(const off of [0,w/2,w])for(const x of t.xs){const d=x-(left+off);if(Math.abs(d)<=TH&&(!bx||Math.abs(d)<Math.abs(bx.d)))bx={d,at:x}}
 for(const off of [0,h/2,h])for(const y of t.ys){const d=y-(top+off);if(Math.abs(d)<=TH&&(!by||Math.abs(d)<Math.abs(by.d)))by={d,at:y}}
 return{left:bx?left+bx.d:left,top:by?top+by.d:top,gx:bx&&bx.at,gy:by&&by.at};
}
function showGuides(gx,gy){
 guideV.classList.toggle('hidden',gx==null);if(gx!=null)guideV.style.left=gx+'px';
 guideH.classList.toggle('hidden',gy==null);if(gy!=null)guideH.style.top=gy+'px';
}
function moveTo(id,left,top,w,h){
 const ins=insets();
 left=clamp(left,ins.l,innerWidth-w-ins.r);top=clamp(top,ins.t,innerHeight-h-ins.b);
 entry(draft,id,true).pos=posFromRect(left,top,w,h);
 refresh();
}
function onDown(id,e){
 e.preventDefault();menu.classList.add('hidden');select(id);
 if(!META[id].drag)return;
 const h=handles[id],el=$(SEL[id]);if(!el)return;
 const r=el.getBoundingClientRect(),sx=e.clientX,sy=e.clientY,t=targets(id),pid=e.pointerId;
 let moved=false;
 try{h.setPointerCapture(pid)}catch(_){}
 const mv=ev=>{
  if(ev.pointerId!==pid)return;
  const dx=ev.clientX-sx,dy=ev.clientY-sy;
  if(!moved&&Math.hypot(dx,dy)<4)return;
  moved=true;h.classList.add('drag');
  const ins=insets();
  let left=clamp(r.left+dx,ins.l,innerWidth-r.width-ins.r),top=clamp(r.top+dy,ins.t,innerHeight-r.height-ins.b);
  const s=snap(left,top,r.width,r.height,t);
  showGuides(s.gx,s.gy);
  moveTo(id,s.left,s.top,r.width,r.height);
 };
 const up=ev=>{
  if(ev.pointerId!==pid)return;
  h.removeEventListener('pointermove',mv);h.removeEventListener('pointerup',up);h.removeEventListener('pointercancel',up);
  h.classList.remove('drag');showGuides(null,null);
 };
 h.addEventListener('pointermove',mv);h.addEventListener('pointerup',up);h.addEventListener('pointercancel',up);
}
function onKey(e){
 if(!editing)return;
 if(e.key==='Escape'){e.preventDefault();e.stopPropagation();cancel();return}
 if(!selected||!META[selected].drag||!e.key.startsWith('Arrow'))return;
 if(e.target&&e.target.tagName==='INPUT')return;
 const el=$(SEL[selected]);if(!el)return;
 const step=e.shiftKey?10:1,r=el.getBoundingClientRect();
 const dx=e.key==='ArrowLeft'?-step:e.key==='ArrowRight'?step:0,dy=e.key==='ArrowUp'?-step:e.key==='ArrowDown'?step:0;
 e.preventDefault();moveTo(selected,r.left+dx,r.top+dy,r.width,r.height);
}

/* ---------- ações ---------- */
function checkTackle(){   // diagnóstico: avisa na tela por que o Tackle não aparece
 setTimeout(()=>{
  if(!editing)return;
  const t=$('#bTackle');
  if(!O.gameBuild)toast('game.js ANTIGO carregado: limpe o cache / troque o game.js');
  else if(O.hudExtErr)toast('Erro ao criar botão: '+(O.hudExtErr.message||O.hudExtErr));
  else if(!t)toast('Tackle não foi criado pelo jogo');
  else{const r=t.getBoundingClientRect(),cs=getComputedStyle(t);
   const info='display='+cs.display+' vis='+cs.visibility+' op='+cs.opacity+' pos='+Math.round(r.left)+','+Math.round(r.top)+' '+Math.round(r.width)+'x'+Math.round(r.height)+' tela='+innerWidth+'x'+innerHeight;
   console.log('[HUD] Tackle:',info,t);
   if(r.width<2||r.height<2||cs.display==='none'||cs.visibility==='hidden')toast('Tackle escondido: '+info);
   else if(r.right<0||r.left>innerWidth||r.bottom<0||r.top>innerHeight)toast('Tackle fora da tela: '+info);
   else toast('Tackle OK: '+info)}
 renderPanel();
 },600);
}
function open(from){
 returnScreen=from||'pause';draft=clone(active||emptyCfg());selected=null;editing=true;
 hudWasHidden=hudEl.classList.contains('hidden');hudEl.classList.remove('hidden');
 document.body.classList.add('hud-editing');
 callGame('ensure');checkTackle();   // cria FLY e SOCO IMPACTO mesmo sem jetpack equipado, pra dar pra personalizar
 for(const k in O.screens)O.screens[k].classList.add('hidden');   // sem go(): não troca a música
 root.classList.remove('hidden');menu.classList.add('hidden');
 mSnap.textContent='Ímã de alinhamento: '+(snapOn?'ligado':'desligado');
 refresh();
}
function close(){
 editing=false;selected=null;root.classList.add('hidden');menu.classList.add('hidden');showGuides(null,null);
 document.body.classList.remove('hud-editing');
 if(hudWasHidden)hudEl.classList.add('hidden');
 apply(active,false);
 go(returnScreen);
 callGame('place');   // esconde CHUTE/BLOCK na hora se não estiver em partida
}
function cancel(){close()}
function save(){
 const c=sanitize(draft);
 if(isEmpty(c)){active=null;try{localStorage.removeItem(KEY)}catch(e){}dropLegacy();close();toast('Controles originais mantidos');return}
 c.savedAt=new Date().toISOString();active=c;st(KEY,c);dropLegacy();close();toast('Controles salvos!');
}
function resetCurrent(){draft.profiles[ORI()].controls={};selected=null;refresh();toast('Original restaurado ('+ORI_LABEL[ORI()]+') — toque em Salvar para confirmar')}
function exportJSON(){
 const data=JSON.stringify(sanitize(draft)||emptyCfg(),null,2),url=URL.createObjectURL(new Blob([data],{type:'application/json'})),a=document.createElement('a');
 a.href=url;a.download='owm-hud-personalizado.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
bCancel.onclick=cancel;bSave.onclick=save;bReset.onclick=resetCurrent;
bMore.onclick=()=>menu.classList.toggle('hidden');
mSnap.onclick=()=>{snapOn=!snapOn;mSnap.textContent='Ímã de alinhamento: '+(snapOn?'ligado':'desligado');menu.classList.add('hidden')};
mExp.onclick=()=>{menu.classList.add('hidden');exportJSON()};
mImp.onclick=()=>{menu.classList.add('hidden');fileInput.click()};
fileInput.addEventListener('change',async()=>{
 const f=fileInput.files&&fileInput.files[0];if(!f)return;
 try{const c=sanitize(JSON.parse(await f.text()));if(!c)throw new Error('formato');draft=c;selected=null;refresh();toast('JSON importado — toque em Salvar para aplicar')}
 catch(e){toast('Não foi possível ler esse JSON')}
 fileInput.value='';
});
root.addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('keydown',onKey,true);
let rq=0;
const onResize=()=>{cancelAnimationFrame(rq);rq=requestAnimationFrame(()=>{if(editing)refresh();else apply(active,false)})};
addEventListener('resize',onResize);addEventListener('orientationchange',onResize);

const settings=O.screens.settings.querySelector('.grid');
if(settings)B('Personalizar HUD',()=>open('settings'),settings);
B('Personalizar HUD',()=>open('pause'),O.screens.pause);
O.hudCustomization={open,apply:()=>apply(active,false),get:()=>clone(active||emptyCfg()),storageKey:KEY};
})();
