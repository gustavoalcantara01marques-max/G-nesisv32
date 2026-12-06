/* ======================================================= v22: MEMORY ENGINE (memória e contexto) */
/* Painel para ver e apagar o que o Gênesis guardou (lembranças, preferências, projetos 3D, fatos e notas)
   e memória que evolui: lembranças quase iguais viram uma só, as mais usadas sobem, e o Gênesis escreve
   sozinho um “perfil” curto do que aprendeu sobre você (com o Groq), que vai junto em cada conversa. */
const MEMV={tab:'mems',del:''};
/* lembranças quase iguais: atualiza a antiga em vez de duplicar */
const _memNoteV22=memNote;
memNote=async function(text,kind='nota',quiet=false){
  await memOpen();const w=new Set(memWords(text));
  if(w.size>=3){const near=MEM.mems.find(m=>{const mw=memWords(m.text);if(!mw.length)return false;let c=0;for(const x of mw)if(w.has(x))c++;return c/Math.max(w.size,mw.length)>=.8;});
    if(near){near.text=String(text).trim().slice(0,400);near.t=Date.now();near.v=(near.v||1)+1;if(kind==='preferencia')near.kind='preferencia';try{await memTx('mems','readwrite',s=>s.put(near));}catch(e){}return false;}}
  const r=await _memNoteV22(text,kind,quiet);
  if(r){cfg.memNew=(cfg.memNew||0)+1;saveCfg();if(cfg.memNew>=10)memProfileUpdate(false);}
  return r;
};
/* lembranças usadas na conversa ganham pontos (as mais úteis aparecem primeiro) */
const _memRelevantV22=memRelevant;
memRelevant=function(text,k=10){const L=_memRelevantV22(text,k);const now=Date.now();
  for(const m of L){if(now-(m.used||0)>60000){m.uses=(m.uses||0)+1;m.used=now;try{memTx('mems','readwrite',s=>s.put(m));}catch(e){}}}return L;};
/* perfil: um resumo curto do que o Gênesis aprendeu sobre você */
async function memProfileUpdate(force){
  if(!hasGroq()||!navigator.onLine)return false;if(!force&&Date.now()-(cfg.memPerfilT||0)<6*3600e3)return false;
  await memOpen();const L=MEM.mems.slice().sort((a,b)=>(b.uses||0)-(a.uses||0)||b.t-a.t).slice(0,60).map(m=>`- ${m.kind==='preferencia'?'(preferência) ':''}${m.text}`);
  const f=_memoryText0();if(!L.length&&!f)return false;
  try{const t=await groqCall([{role:'system',content:'Você resume o que um assistente pessoal sabe sobre o usuário. Português do Brasil, em até 5 frases curtas, só fatos e preferências úteis (materiais, cores, medidas, rotinas, projetos). Sem inventar nada.'},
      {role:'user',content:`${f}\nLembranças:\n${L.join('\n')}${cfg.memPerfil?'\nPerfil anterior: '+cfg.memPerfil:''}`}],{max:260,temp:.2,ms:30000});
    const p=String(t||'').replace(/\s+/g,' ').trim();if(p.length>20){cfg.memPerfil=p.slice(0,700);cfg.memPerfilT=Date.now();cfg.memNew=0;saveCfg();return true;}}
  catch(e){console.warn('perfil',e);}
  return false;
}
const _memoryTextV22=memoryText;
memoryText=function(){let t=_memoryTextV22();if(cfg.memPerfil)t=`Perfil do usuário (aprendido): ${cfg.memPerfil} `+t;return t;};

/* ---------- painel ---------- */
function memvOpen(tab){
  MEMV.tab=tab||MEMV.tab;MEMV.del='';
  let m=$('#memv');
  if(!m){m=document.createElement('div');m.className='modal v22m';m.id='memv';
    m.innerHTML=`<div class="card"><div class="set-h"><h2>MEMÓRIA</h2><button type="button" class="set-x" id="memvX" title="Fechar">×</button></div>
      <div class="hint">Tudo fica só neste celular. Toque em ✕ duas vezes para apagar um item. “Apagar tudo” pede o seu “sim” por voz.</div>
      <div class="v22tabs" id="memvTabs"><button data-t="perfil">Perfil</button><button data-t="mems">Lembranças</button><button data-t="projs">Projetos 3D</button><button data-t="fatos">Fatos e notas</button></div>
      <div class="v22list" id="memvList"></div>
      <div class="set-foot"><button class="btn ghost" id="memvAll">Apagar tudo</button><button class="btn pri" id="memvOk">Fechar</button></div></div>`;
    document.body.appendChild(m);
    m.onclick=e=>{if(e.target.id==='memv')m.classList.remove('open');};
    $('#memvX').onclick=$('#memvOk').onclick=()=>m.classList.remove('open');
    $('#memvTabs').onclick=e=>{const b=e.target.closest('button[data-t]');if(b){MEMV.tab=b.dataset.t;MEMV.del='';memvDraw();}};
    $('#memvList').onclick=memvClick;
    $('#memvAll').onclick=()=>{m.classList.remove('open');handleUser('apague toda a sua memória');};
  }
  m.classList.add('open');memOpen().then(memvDraw);
}
function memvDraw(){
  const L=$('#memvList');if(!L)return;document.querySelectorAll('#memvTabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===MEMV.tab));
  const it=(id,txt,sub,btn)=>`<div class="v22it"><span class="tx">${escAttr(txt)}<small>${escAttr(sub)}</small></span>${btn||''}<button class="btn sm ghost" data-del="${escAttr(id)}">${MEMV.del===id?'Apagar?':'✕'}</button></div>`;
  const when=t=>`${dayLabel(t)} ${hourLabel(t)}`;
  let h='';
  if(MEMV.tab==='perfil'){h=`<div class="v22it"><span class="tx">${escAttr(cfg.memPerfil||'Ainda não escrevi um perfil. Ele aparece depois de algumas lembranças, ou toque em “Atualizar”.')}<small>${cfg.memPerfilT?'Atualizado '+when(cfg.memPerfilT):'Feito pelo Groq a partir das suas lembranças'}</small></span><button class="btn sm" data-a="perfil">Atualizar</button>${cfg.memPerfil?`<button class="btn sm ghost" data-del="perfil">${MEMV.del==='perfil'?'Apagar?':'✕'}</button>`:''}</div>`;}
  else if(MEMV.tab==='mems'){const M=MEM.mems.slice().sort((a,b)=>(b.kind==='preferencia')-(a.kind==='preferencia')||(b.uses||0)-(a.uses||0)||b.t-a.t);
    h=M.length?M.map(m=>it('m:'+m.id,m.text,`${m.kind==='preferencia'?'Preferência':'Lembrança'} · ${when(m.t)}${m.uses?` · usada ${m.uses}x`:''}${m.v>1?` · confirmada ${m.v}x`:''}`)).join(''):'<div class="hint">Nenhuma lembrança. Diga “lembre que eu prefiro PLA preto”.</div>';}
  else if(MEMV.tab==='projs'){const P=MEM.projs.slice().sort((a,b)=>b.tUpd-a.tUpd);
    h=P.length?P.map(p=>it('p:'+p.id,p.title,`${when(p.tUpd)}${p.dims&&p.dims.length?` · ${p.dims.join(' × ')} mm`:''}${p.edits>1?` · ${p.edits} versões`:''}`,`<button class="btn sm" data-open="${escAttr(p.id)}">Abrir</button>`)).join(''):'<div class="hint">Nenhum projeto 3D guardado ainda.</div>';}
  else{const f=cfg.facts||{},rows=[];for(const k in f)rows.push(it('f:'+k,`${k}: ${Array.isArray(f[k])?f[k].join(', '):f[k]}`,'Fato'));
    (cfg.notes||[]).forEach((n,i)=>rows.push(it('n:'+i,n.t,'Nota'+(n.at?' · '+when(n.at):''))));
    h=rows.length?rows.join(''):'<div class="hint">Nenhum fato ou nota.</div>';}
  L.innerHTML=h;
}
async function memvClick(e){
  const o=e.target.closest('button[data-open]');if(o){const p=MEM.projs.find(x=>x.id===o.dataset.open);if(p){$('#memv').classList.remove('open');const t=await memProjectOpen(p);showSub(t);speak(t);}return;}
  const a=e.target.closest('button[data-a="perfil"]');if(a){a.textContent='…';const ok=await memProfileUpdate(true);toast(ok?'Perfil atualizado.':hasGroq()?'Não consegui atualizar agora.':'Precisa da chave do Groq.');memvDraw();return;}
  const b=e.target.closest('button[data-del]');if(!b)return;const id=b.dataset.del;
  if(MEMV.del!==id){MEMV.del=id;memvDraw();return;}
  MEMV.del='';const [k,v]=[id.slice(0,id.indexOf(':')>0?id.indexOf(':'):id.length),id.slice(id.indexOf(':')+1)];
  if(id==='perfil'){cfg.memPerfil='';cfg.memPerfilT=0;saveCfg();secLog('apagar','perfil da memória','livre');}
  else if(k==='m'){const m=MEM.mems.find(x=>x.id===v);MEM.mems=MEM.mems.filter(x=>x.id!==v);try{await memTx('mems','readwrite',s=>s.delete(v));}catch(e){}secLog('apagar','lembrança: '+(m?m.text:v),'livre');}
  else if(k==='p'){const p=MEM.projs.find(x=>x.id===v);MEM.projs=MEM.projs.filter(x=>x.id!==v);try{await memTx('projs','readwrite',s=>s.delete(v));await memTx('mesh','readwrite',s=>s.delete(v));}catch(e){}if(MEM.pid===v)MEM.pid=null;secLog('apagar','projeto: '+(p?p.title:v),'livre');}
  else if(k==='f'){delete cfg.facts[v];saveCfg();secLog('apagar','fato: '+v,'livre');}
  else if(k==='n'){const i=+v;const n=cfg.notes[i];cfg.notes.splice(i,1);saveCfg();secLog('apagar','nota: '+(n?n.t:''),'livre');}
  memvDraw();
}
async function memWipe(){
  await memOpen();const n=MEM.mems.length,p=MEM.projs.length;
  for(const st of ['mems','projs','mesh']){try{await memTx(st,'readwrite',s=>s.clear());}catch(e){}}
  MEM.mems=[];MEM.projs=[];MEM.pid=null;cfg.facts={};cfg.notes=[];cfg.recent=[];cfg.memPerfil='';cfg.memPerfilT=0;cfg.memNew=0;llmHistory=[];saveCfg();
  return `Memória apagada, ${U()}: ${n===1?'1 lembrança':n+' lembranças'} e ${p===1?'1 projeto':p+' projetos'}. Começamos do zero.`;
}
SKILLS.unshift({n:'memoria-painel',t:/\b(memoria|lembrancas|perfil)\b/,run:(m,raw,n)=>{
  if(/\b(apag\w*|limp\w*|zer\w*|exclu\w*)\b.*\b(toda|tudo|inteira|completa)\b|\b(apag\w*|limp\w*|zer\w*) (a |sua |minha )?memoria\b/.test(n)&&!/\b(historico|notas?|lista)\b/.test(n))
    return secGate('apagar','Apagar toda a memória: lembranças, projetos 3D, fatos, notas e perfil',memWipe,{q:`Vou apagar toda a memória: lembranças, projetos 3D, fatos, notas e o perfil. Isso não tem volta. Confirma? Diga “sim” ou “não”.`});
  if(/\b(mostr\w*|abr\w*|ver|veja|exib\w*|painel|tela)\b/.test(n)&&/\b(memoria|lembrancas|perfil)\b/.test(n)){memvOpen(/\bperfil\b/.test(n)?'perfil':/\bprojeto/.test(n)?'projs':'mems');const pl=(k,a,b)=>k===1?`1 ${a}`:`${k} ${b}`;return `Aqui está a sua memória, ${U()}: ${pl(MEM.mems.length,'lembrança','lembranças')} e ${pl(MEM.projs.length,'projeto','projetos')}.`;}
  if(/\b(atualiz\w*|refa\w*|resum\w*)\b.*\bperfil\b|\bo que voce aprendeu (sobre|de) mim\b/.test(n)){
    return memProfileUpdate(true).then(ok=>cfg.memPerfil?`${ok?'Perfil atualizado. ':''}${cfg.memPerfil}`:`Ainda não sei o suficiente para um perfil, ${U()}.`);}
  return null;}});
/* "Ver" e "Apagar" da memória nas configurações abrem o painel novo */
$('#seeMem').onclick=e=>{e.preventDefault();$('#modal').classList.remove('open');memvOpen('mems');};
$('#clearMem').onclick=e=>{e.preventDefault();$('#modal').classList.remove('open');handleUser('apague toda a sua memória');};
const _vuiRouteMem=vuiRoute;
vuiRoute=async function(raw,n){const m=$('#memv');if(m&&m.classList.contains('open')&&CLOSE_RE.test(n)){m.classList.remove('open');return '';}return _vuiRouteMem(raw,n);};
AUREN.reg('memoria','Memory Engine','Memória e contexto',()=>MEM.db?{s:'ok',d:`${MEM.mems.length} lembranças · ${MEM.projs.length} projetos${cfg.memPerfil?' · perfil pronto':''}`}:{s:'warn',d:'Abrindo o banco do aparelho…'});
