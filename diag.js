/* Diagnóstico temporário: mostra erros de JS e de shader na tela. Carregue ANTES dos outros scripts. */
(()=>{
let box;const seen=new Set();
function show(m){m=String(m).slice(0,900);if(seen.has(m)||seen.size>12)return;seen.add(m);
 if(!box){box=document.createElement('pre');box.style.cssText='position:fixed;inset:0 0 auto 0;max-height:70%;overflow:auto;z-index:2147483647;margin:0;padding:10px;background:#300d;color:#fff;font:11px monospace;white-space:pre-wrap;user-select:text';document.documentElement.appendChild(box)}
 box.textContent+=m+'\n\n'}
addEventListener('error',e=>show(e.message?e.message+' @ '+(e.filename||'').split('/').pop()+':'+e.lineno:'Falhou ao carregar: '+(e.target&&(e.target.src||e.target.href))),true);
addEventListener('unhandledrejection',e=>show('Promise: '+(e.reason&&e.reason.stack||e.reason)));
addEventListener('webglcontextlost',()=>show('Contexto WebGL perdido (GPU/memória)'),true);
for(const k of ['error','warn']){const f=console[k].bind(console);console[k]=(...a)=>{f(...a);const m=a.map(x=>x&&x.stack||String(x)).join(' ');if(k==='error'||/OWM|WebGL|shader/i.test(m))show(k+': '+m)}}
})();
