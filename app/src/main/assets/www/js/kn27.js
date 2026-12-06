/* ======================================================= v27: Gênesis 3D KNOWLEDGE NETWORK
   Pesquisa modelos 3D gratuitos em várias bibliotecas ao mesmo tempo, numa tela só.
   • Conectores (cada fonte com o seu; para acrescentar outra, basta um objeto novo em KN27_SRC):
     - Thingiverse (API oficial; com a sua chave baixa sozinho), Sketchfab (API oficial: pesquisa sem chave,
       baixar pede a sua chave), Smithsonian 3D (API aberta, arquivos Open Access/CC0), NASA 3D Resources
       (repositório oficial no GitHub), MyMiniFactory (API com a sua chave; baixar exige o seu login no site,
       então eu abro a página), Printables, NIH 3D, MakerWorld e Creality Cloud (sem API pública: abro a busca).
     - Nada de contornar login ou bloqueio: onde não há API, é link.
   • Verificador de licenças: 5 classes; “grátis” não quer dizer “uso comercial”; desconhecida fica marcada.
   • Descoberta: o Groq (JSON de formato fixo) divide o pedido em componentes e consultas; sem o Groq, por palavras.
   • Resultados repetidos viram um; modelos parecidos pelo nome e pela forma.
   • Cache inteligente: buscas (7 dias), metadados e licença dos modelos usados, arquivos só dos usados
     (até 40 MB, os mais antigos saem sozinhos). Busca por sentido nos modelos já usados.
   Todo arquivo de fora é tratado como não confiável: limite de tamanho, formato conferido, nada é executado. */
/* componentes mecânicos citados no pedido (descoberta por componentes); antes ficava no orquestrador 3D da v27 */
var PARTS27_RE=/\b(dobradic\w*|trav\w*|fecho\w*|encaix\w*|parafus\w*|porca\w*|braco\w*|articula\w*|base|suporte\w*|roda\w*|eixo\w*|tampa\w*|alca\w*|gaveta\w*|engrenage\w*|mola\w*|trilho\w*|regulage\w*|passagem de cabo\w*|pino\w*|haste\w*|garra\w*|presilha\w*|ima\w*|rolamento\w*|manivela\w*|pe\b|pes\b|pernas?)\b/g;
const KN27={open:false,q:'',en:'',hits:[],el:null,busy:false,link:null,last:null,filters:{}};
const KN27_MAXB=60*1048576;
/* ---------- licenças ---------- */
const LIC27_CLS={1:'Uso comercial permitido',2:'Uso permitido com atribuição',3:'Uso somente não comercial',4:'Uso permitido com restrições específicas',5:'Licença desconhecida ou não verificada'};
function lic27(raw,src){const s=norm(String(raw||'')).replace(/-/g,' ');const L={raw:String(raw||''),src:src||'',cls:5,commercial:null,modify:null,attribution:null,sharealike:false,redistribute:null,notes:[]};
  const set=(cls,o)=>Object.assign(L,{cls},o);
  if(!s){if(src==='smithsonian')set(1,{commercial:true,modify:true,attribution:false,redistribute:true,notes:['Smithsonian Open Access (CC0)']});
    else if(src==='nasa')set(4,{commercial:true,modify:true,attribution:false,redistribute:true,notes:['material da NASA: livre, mas sem usar logotipos e insígnias da NASA e sem sugerir apoio da NASA']});
    return L;}
  const nc=/\b(nc|non commercial|noncommercial|nao comercial|not for commercial|personal use|uso pessoal)\b|by nc/.test(s),nd=/\b(nd|no ?derivs?|no ?derivatives?|sem derivac\w*)\b|by nd|nc nd/.test(s),sa=/\b(sa|share alike|sharealike|compartilha igual)\b|by sa|nc sa/.test(s);
  if(/\b(cc0|public domain|dominio publico|cc zero|creative commons zero)\b/.test(s))set(1,{commercial:true,modify:true,attribution:false,redistribute:true});
  else if(/\b(gnu|gpl|lgpl)\b/.test(s))set(4,{commercial:true,modify:true,attribution:true,sharealike:true,redistribute:true,notes:['GPL/LGPL: derivados com a mesma licença e o código/arquivo aberto']});
  else if(/\b(bsd|mit|apache)\b/.test(s))set(2,{commercial:true,modify:true,attribution:true,redistribute:true});
  else if(/creative commons|\bcc\b|\bby\b|attribution|atribuicao/.test(s)){
    if(nc)set(3,{commercial:false,modify:!nd,attribution:true,sharealike:sa,redistribute:true,notes:nd?['sem derivações: não pode modificar e distribuir']:sa?['derivados com a mesma licença']:[]});
    else if(nd)set(4,{commercial:true,modify:false,attribution:true,redistribute:true,notes:['sem derivações: não pode modificar e distribuir a versão modificada']});
    else if(sa)set(4,{commercial:true,modify:true,attribution:true,sharealike:true,redistribute:true,notes:['derivados com a mesma licença (compartilha igual)']});
    else set(2,{commercial:true,modify:true,attribution:true,redistribute:true});}
  else if(/standard digital file|sketchfab standard|\bstandard\b/.test(s))set(4,{commercial:true,modify:true,attribution:false,redistribute:false,notes:['licença padrão: pode usar e modificar em projetos, inclusive comerciais, mas não pode redistribuir o arquivo']});
  else if(/editorial/.test(s))set(3,{commercial:false,modify:false,attribution:true,redistribute:false,notes:['uso editorial apenas']});
  else if(/all rights reserved|todos os direitos|copyright|©/.test(s))set(4,{commercial:false,modify:false,attribution:true,redistribute:false,notes:['todos os direitos reservados: só para uso pessoal, sem modificar e sem redistribuir (peça permissão ao autor)']});
  return L;}
function lic27Text(L){if(!L)return LIC27_CLS[5];const p=[LIC27_CLS[L.cls]];if(L.raw)p.push(`(${L.raw})`);
  const f=[];if(L.cls!==5){f.push(L.commercial?'comercial: sim':'comercial: não');f.push(L.modify===false?'modificar: não':'modificar: sim');if(L.attribution)f.push('precisa citar o autor');if(L.sharealike)f.push('derivados com a mesma licença');if(L.redistribute===false)f.push('não redistribuir o arquivo');}
  else f.push('não use para vender nem redistribua até confirmar a licença na página do modelo');
  return p.join(' ')+': '+f.concat(L.notes||[]).join('; ');}
/* a licença mais restritiva de um conjunto (para o projeto inteiro) */
function lic27Merge(list){const L=list.filter(Boolean);if(!L.length)return lic27('');const o={cls:1,commercial:true,modify:true,attribution:false,sharealike:false,redistribute:true,notes:[],raw:''};
  for(const x of L){if(x.cls===5)o.cls=5;else if(o.cls!==5)o.cls=Math.max(o.cls,x.cls);if(x.commercial!==true)o.commercial=x.commercial===false?false:(o.commercial===false?false:null);if(x.modify===false)o.modify=false;if(x.attribution)o.attribution=true;if(x.sharealike)o.sharealike=true;if(x.redistribute===false)o.redistribute=false;}
  if(o.cls===5)o.commercial=null;return o;}
/* ---------- download seguro ---------- */
async function kn27Fetch(url,o={}){if(!/^https:\/\//i.test(url))throw new Error('só baixo por https');const r=await gfetch(url,{headers:o.headers||{}});if(r.status===401||r.status===403)throw new Error('chave');if(!r.ok)throw new Error('http '+r.status);
  if(o.json)return r.json();const buf=await gbuf(r);if(buf.byteLength>KN27_MAXB)throw new Error('grande');return buf;}
const kn27Ext=n=>(String(n||'').toLowerCase().match(/\.([a-z0-9]+)(?:\?|$)/)||[])[1]||'';
const KN27_OK_EXT=/^(stl|obj|3mf|glb|gltf|ply|zip)$/;
/* ---------- conectores ---------- */
const KN27_SRC={
  thingiverse:{n:'Thingiverse',key:'tvToken',api:true,
    async search(q){if(!cfg.tvToken)return null;const L=await tvSearch(q);return L.map(h=>({id:String(h.id),src:'thingiverse',nome:h.name,autor:h.by,url:h.url,thumb:h.thumb,dl:true,fmt:['stl','3mf','obj']}));},
    async lic(h){try{const j=await tvApi('/things/'+h.id);return j&&j.license||'';}catch(e){return '';}},
    async get(h){const f=await tvOpen({id:h.id});return {name:f.name,buf:f.buf};},
    page:h=>h.url,searchUrl:q=>'https://www.thingiverse.com/search?q='+encodeURIComponent(q)+'&type=things'},
  sketchfab:{n:'Sketchfab',key:'sfToken',api:true,
    async search(q){const j=await kn27Fetch('https://api.sketchfab.com/v3/search?type=models&downloadable=true&count=12&q='+encodeURIComponent(q),{json:true});
      return (j.results||[]).filter(h=>h&&h.uid).map(h=>{const im=((h.thumbnails&&h.thumbnails.images)||[]).sort((a,b)=>Math.abs((a.width||0)-256)-Math.abs((b.width||0)-256))[0];
        return {id:h.uid,src:'sketchfab',nome:String(h.name||'modelo'),autor:(h.user&&(h.user.displayName||h.user.username))||'',url:h.viewerUrl||('https://sketchfab.com/3d-models/'+h.uid),thumb:im?im.url:'',dl:!!cfg.sfToken,fmt:['glb','gltf'],licRaw:h.license&&(h.license.label||h.license.slug)||'',faces:h.faceCount||0};});},
    async lic(h){if(h.licRaw)return h.licRaw;try{const j=await kn27Fetch('https://api.sketchfab.com/v3/models/'+h.id,{json:true});return j.license?(j.license.label||j.license.slug||''):'';}catch(e){return '';}},
    async get(h){if(!cfg.sfToken)throw new Error('chave');const j=await kn27Fetch('https://api.sketchfab.com/v3/models/'+h.id+'/download',{json:true,headers:{authorization:'Token '+cfg.sfToken}});
      const u=j&&j.gltf&&j.gltf.url;if(!u)throw new Error('sem arquivo');if(j.gltf.size>KN27_MAXB)throw new Error('grande');const buf=await kn27Fetch(u);return {name:fileSafe(h.nome)+'.zip',buf};},
    page:h=>h.url,searchUrl:q=>'https://sketchfab.com/search?features=downloadable&type=models&q='+encodeURIComponent(q)},
  smithsonian:{n:'Smithsonian 3D',api:true,
    async search(q){const j=await kn27Fetch('https://3d-api.si.edu/api/v1.0/content/file/search?rows=24&q='+encodeURIComponent(q),{json:true});
      const rows=j.rows||j.results||j.data||(Array.isArray(j)?j:[]);const out=[];const seen=new Set();
      for(const r of rows){const c=r.content||r;const uri=c.uri||c.url||r.uri||r.url||'';const ext=kn27Ext(uri);if(!uri||!/^(glb|gltf|obj|stl|ply|zip)$/.test(ext))continue;
        const title=String(r.title||c.title||r.name||'modelo do Smithsonian');const key=norm(title);if(seen.has(key))continue;seen.add(key);
        out.push({id:String(r.id||c.id||uri),src:'smithsonian',nome:title,autor:'Smithsonian Institution',url:r.voyagerUrl||r.edanUrl||'https://3d.si.edu/explore?q='+encodeURIComponent(q),thumb:r.thumbnail||c.thumbnail||'',dl:/^https:/.test(uri),file:uri,fmt:[ext],licRaw:(r.usage&&(r.usage.access||r.usage.text))||c.usage||'CC0',quality:c.quality||r.quality||''});}
      return out.slice(0,12);},
    async lic(h){return h.licRaw||'CC0';},
    async get(h){const buf=await kn27Fetch(h.file);return {name:h.file.split('/').pop().split('?')[0]||'modelo.glb',buf};},
    page:h=>h.url,searchUrl:q=>'https://3d.si.edu/explore?q='+encodeURIComponent(q)},
  nasa:{n:'NASA 3D Resources',api:true,
    async tree(){const c=kvGet('kn27:nasa',null);if(c&&Date.now()-c.t<30*86400000&&c.p&&c.p.length)return c.p;
      const j=await kn27Fetch('https://api.github.com/repos/nasa/NASA-3D-Resources/git/trees/master?recursive=1',{json:true,headers:{accept:'application/vnd.github+json'}});
      const p=(j.tree||[]).filter(x=>x.type==='blob'&&/\.(stl|obj|glb|gltf|3mf|ply)$/i.test(x.path)).map(x=>[x.path,x.size||0]);kvPut('kn27:nasa',{t:Date.now(),p});return p;},
    async search(q){const P=await this.tree();const W=norm(q).split(' ').filter(w=>w.length>2);if(!W.length)return [];const out=[];
      for(const [path,size] of P){const s=norm(path.replace(/[_\-/.]/g,' '));let sc=0;for(const w of W)if(s.includes(w))sc++;if(sc)out.push({path,size,sc});}
      out.sort((a,b)=>b.sc-a.sc||(/3d printing/i.test(b.path)-/3d printing/i.test(a.path))||a.size-b.size);
      return out.slice(0,10).map(x=>({id:x.path,src:'nasa',nome:x.path.split('/').slice(-2).join(' · ').replace(/\.[a-z0-9]+$/i,''),autor:'NASA',url:'https://github.com/nasa/NASA-3D-Resources/blob/master/'+x.path.split('/').map(encodeURIComponent).join('/'),thumb:'',dl:x.size<KN27_MAXB,size:x.size,fmt:[kn27Ext(x.path)]}));},
    async lic(){return '';},
    async get(h){const enc=h.id.split('/').map(encodeURIComponent).join('/');let buf=await kn27Fetch('https://raw.githubusercontent.com/nasa/NASA-3D-Resources/master/'+enc);
      const head=new TextDecoder().decode(new Uint8Array(buf,0,Math.min(200,buf.byteLength)));if(/^version https:\/\/git-lfs/.test(head))buf=await kn27Fetch('https://media.githubusercontent.com/media/nasa/NASA-3D-Resources/master/'+enc);
      return {name:h.id.split('/').pop(),buf};},
    page:h=>h.url,searchUrl:q=>'https://science.nasa.gov/3d-resources/?search='+encodeURIComponent(q)},
  myminifactory:{n:'MyMiniFactory',key:'mmfKey',api:true,
    async search(q){if(!cfg.mmfKey)return null;const j=await kn27Fetch('https://www.myminifactory.com/api/v2/search?per_page=12&q='+encodeURIComponent(q)+'&key='+encodeURIComponent(cfg.mmfKey),{json:true});
      return (j.items||[]).map(h=>({id:String(h.id),src:'myminifactory',nome:String(h.name||'modelo'),autor:(h.designer&&(h.designer.name||h.designer.username))||'',url:h.url||('https://www.myminifactory.com/object/'+h.id),
        thumb:(h.images&&h.images[0]&&((h.images[0].thumbnail&&h.images[0].thumbnail.url)||h.images[0].url))||'',dl:false,fmt:['stl'],licRaw:h.license||(h.licenses&&h.licenses.map(x=>x.type||x.name||x).join(', '))||''}));},
    async lic(h){return h.licRaw||'';},page:h=>h.url,searchUrl:q=>'https://www.myminifactory.com/search/?query='+encodeURIComponent(q)},
  printables:{n:'Printables',link:true,searchUrl:q=>'https://www.printables.com/search/models?q='+encodeURIComponent(q)},
  nih:{n:'NIH 3D',link:true,searchUrl:q=>'https://duckduckgo.com/?q='+encodeURIComponent('site:3d.nih.gov '+q)},
  makerworld:{n:'MakerWorld',link:true,searchUrl:q=>'https://makerworld.com/pt/search/models?keyword='+encodeURIComponent(q)},
  creality:{n:'Creality Cloud',link:true,searchUrl:q=>'https://www.crealitycloud.com/search?keyword='+encodeURIComponent(q)}};
const KN27_ORDER=['thingiverse','sketchfab','smithsonian','nasa','myminifactory'];
function kn27SrcOf(n){const M={thingiverse:/\bthing\s?i?verse\b/,sketchfab:/\bsketch\s?fab\b/,smithsonian:/\bsmithsonian\b/,nasa:/\bnasa\b/,myminifactory:/\bmy ?mini ?factory\b/,printables:/\bprintables?\b|\bprusa\b/,nih:/\bnih\b/};for(const k in M)if(M[k].test(n))return k;return '';}
/* ---------- descoberta: o pedido vira componentes e consultas ---------- */
const KN27_DISC_SYS=`Você ajuda o Gênesis a pesquisar modelos 3D imprimíveis. Divida o pedido do usuário nos componentes necessários (o produto e as peças que ele precisa) e escreva consultas curtas EM INGLÊS para bibliotecas de modelos 3D.
Formato: {"produto":"nome curto em português","componentes":[{"nome":"em português","funcao":"para que serve","consulta":"english keywords","tipo":"mecanico|organico|estrutura","dimensoes_mm":[x,y,z] ou null,"essencial":true}]}
Inclua parafusos, encaixes e peças complementares quando fizerem sentido. No máximo 7 componentes.`;
async function kn27Discover(raw){const v=j=>Array.isArray(j.componentes)&&j.componentes.length&&j.componentes.every(c=>c&&c.nome&&c.consulta)?true:'faltou "componentes" com "nome" e "consulta"';
  try{const j=await groqJSON(KN27_DISC_SYS,'Pedido: '+raw,{max:900,validate:v,temp:.2});j.componentes=j.componentes.slice(0,7);return j;}
  catch(e){/* sem o Groq: por palavras conhecidas */const n=norm(raw);const D={dobradic:'hinge',trav:'latch',encaix:'snap fit joint',parafus:'screw',porca:'nut',braco:'arm',articula:'articulated joint',base:'base',suporte:'mount bracket',roda:'wheel',eixo:'shaft',tampa:'lid',alca:'handle',gaveta:'drawer',engrenage:'gear',mola:'spring',presilha:'clip',ima:'magnet holder',caixa:'box',monitor:'monitor arm',cabo:'cable management'};
    const comps=[];for(const [k,en] of Object.entries(D))if(n.includes(k))comps.push({nome:k,consulta:en,tipo:/caixa|base|suporte|tampa/.test(k)?'estrutura':'mecanico',dimensoes_mm:null,essencial:true});
    return {produto:libTerm(raw)||'projeto',componentes:comps.slice(0,7),local:true};}}
/* ---------- repetidos e parecidos ---------- */
const kn27Tok=s=>new Set(norm(String(s||'')).replace(/\b(the|a|an|of|for|and|with|de|da|do|para|com|e|o|a|3d|model|modelo|print|printable|stl)\b/g,' ').split(/\s+/).filter(w=>w.length>1));
function kn27Jac(a,b){if(!a.size||!b.size)return 0;let i=0;for(const x of a)if(b.has(x))i++;return i/(a.size+b.size-i);}
function kn27Dedupe(L){const out=[];for(const h of L){h._t=kn27Tok(h.nome);const d=out.find(o=>(o.src===h.src&&o.id===h.id)||(h.thumb&&o.thumb===h.thumb)||(kn27Jac(o._t,h._t)>=0.85&&norm(o.autor||'')===norm(h.autor||'')));
    if(d){d.also=(d.also||[]).concat(KN27_SRC[h.src]?KN27_SRC[h.src].n:h.src);continue;}out.push(h);}return out;}
function kn27Score(h,en){const q=kn27Tok(en);const t=h._t||kn27Tok(h.nome);let s=kn27Jac(q,t)*3;for(const w of q)if(t.has(w))s+=0.5;if(h.dl)s+=0.6;if(h.lic&&h.lic.cls<=2)s+=0.4;if(h.lic&&h.lic.cls===5)s-=0.2;return s;}
/* ---------- busca ---------- */
function kn27Filters(n){const f={};if(/\b(uso comercial|comercializ\w*|vender|venda)\b/.test(n))f.comercial=true;if(/\bcc0|dominio publico\b/.test(n))f.cls1=true;const fm=n.match(/\b(?:em|formato|arquivo)\s+(stl|obj|glb|3mf|ply)\b/);if(fm)f.fmt=fm[1];
  const src=kn27SrcOf(n);if(src)f.src=src;if(/\batualiz\w*\b|\bde novo\b/.test(n))f.fresh=true;return f;}
async function kn27Run(en,f){const ck='kn27:busca:'+norm(en)+':'+(f.src||'');const c=kvGet(ck,null);if(c&&!f.fresh&&Date.now()-c.t<7*86400000)return {hits:c.hits,per:c.per,cached:true};
  const srcs=(f.src?[f.src]:KN27_ORDER).filter(k=>KN27_SRC[k]&&KN27_SRC[k].api);const per={};const all=[];
  await Promise.all(srcs.map(async k=>{const S=KN27_SRC[k];try{const L=await Promise.race([S.search(en),new Promise((_,no)=>setTimeout(()=>no(new Error('demorou')),18000))]);
      if(L===null){per[k]={skip:'sem chave'};return;}per[k]={n:L.length};for(const h of L)all.push(h);}catch(e){per[k]={err:String(e.message||e).slice(0,60)};}}));
  let hits=kn27Dedupe(all);
  /* licença: a da API (rápida) ou a padrão da fonte; as que faltam eu busco só para os primeiros */
  for(const h of hits)if(h.licRaw!==undefined||h.src==='smithsonian'||h.src==='nasa')h.lic=lic27(h.licRaw||'',h.src);
  hits.forEach(h=>h.sc=kn27Score(h,en));hits.sort((a,b)=>b.sc-a.sc);
  await Promise.all(hits.slice(0,8).filter(h=>!h.lic).map(async h=>{try{h.lic=lic27(await KN27_SRC[h.src].lic(h),h.src);}catch(e){h.lic=lic27('',h.src);}}));
  for(const h of hits){if(!h.lic)h.lic=lic27('',h.src);delete h._t;}
  try{kvPut(ck,{t:Date.now(),hits:hits.slice(0,30),per});}catch(e){}return {hits,per};}
async function kn27Search(raw,n){
  if(!navigator.onLine)return kn27Offline(raw,n);
  const f=kn27Filters(n);let term=libTerm(raw).replace(/\b(em|nas|de)?\s*(todas as fontes|varias bibliotecas|bibliotecas?( de modelos| 3d)?|na internet|no sketchfab|no smithsonian|na nasa|no nih|no printables|no myminifactory|gratis|gratuitos?|para uso comercial|com licenca \w+|em (stl|obj|glb|3mf|ply))\b/gi,' ').replace(/\s+/g,' ').trim();
  if(!term)return `Que modelo você quer que eu procure, ${U()}? Por exemplo: “pesquise modelos 3D de suporte de celular”.`;
  KN27.busy=true;showSub(`Pesquisando “${term}” em várias bibliotecas…`);longTask(90000);holoText&&holoText('PESQUISANDO MODELOS');
  try{
    const kinds=new Set((norm(raw).match(PARTS27_RE)||[]).map(w=>w.slice(0,5)));let disc=null,queries=[];
    if(kinds.size>=2||/\bcomponentes\b/.test(n)){disc=await kn27Discover(raw);queries=disc.componentes.map(c=>({q:c.consulta,c}));}
    const en=queries.length?queries[0].q:await libEn(term);KN27.q=term;KN27.en=en;KN27.disc=disc;
    let hits=[],per={},cached=false;
    if(queries.length){for(const Q of queries.slice(0,5)){const r=await kn27Run(Q.q,f);for(const h of r.hits.slice(0,4)){h.comp=Q.c.nome;hits.push(h);}for(const k in r.per)per[k]=per[k]||r.per[k];cached=cached||r.cached;}hits=kn27Dedupe(hits);}
    else{const r=await kn27Run(en,f);hits=r.hits;per=r.per;cached=r.cached;}
    if(f.comercial)hits=hits.filter(h=>h.lic&&h.lic.commercial===true);if(f.cls1)hits=hits.filter(h=>h.lic&&h.lic.cls===1);if(f.fmt)hits=hits.filter(h=>(h.fmt||[]).includes(f.fmt)||(f.fmt==='glb'&&(h.fmt||[]).includes('gltf')));
    hits.forEach((h,i)=>h.n=i+1);KN27.hits=hits;KN27.per=per;kn27Panel();
    const bySrc={};for(const h of hits){const s=KN27_SRC[h.src].n;bySrc[s]=(bySrc[s]||0)+1;}
    const noKey=Object.entries(per).filter(([,v])=>v.skip).map(([k])=>KN27_SRC[k].n),bad=Object.entries(per).filter(([,v])=>v.err).map(([k])=>KN27_SRC[k].n);
    if(!hits.length)return `Não achei modelos para “${term}” nas bibliotecas com API${bad.length?` (${bad.join(', ')} não responderam)`:''}, ${U()}. Diga “abra o Printables” para procurar lá, ou “crie” para eu modelar.`;
    const top=hits.slice(0,3).map(h=>`${h.n}, ${h.nome} (${KN27_SRC[h.src].n}, ${LIC27_CLS[h.lic.cls].toLowerCase()})`).join('; ');
    return `${disc?`Dividi em ${disc.componentes.length} componentes (${disc.componentes.map(c=>c.nome).join(', ')}). `:''}Achei ${hits.length} ${hits.length===1?'modelo':'modelos'}${cached?' (da pesquisa guardada)':''}: ${Object.entries(bySrc).map(([k,v])=>`${v} no ${k}`).join(', ')}. ${top}.${noKey.length?` Sem chave nas configurações do Gênesis: ${noKey.join(', ')}.`:''}${bad.length?` Sem resposta: ${bad.join(', ')}.`:''} Diga “importe o 1”, “analise o 2” ou “licença do 3”. Printables e NIH 3D não têm API pública: diga “abra o Printables”.`;
  }catch(e){if(e&&e.name==='AbortError')return `Cancelado, ${U()}.`;console.warn('kn27',e);return `A pesquisa falhou, ${U()}: ${String(e.message||e).slice(0,80)}.`;}
  finally{KN27.busy=false;}}
function kn27Offline(raw,n){const used=kn27Used();const q=embed(libTerm(raw));const L=used.map(u=>({u,s:embCos(q,embed(u.nome+' '+(u.cat||'')+' '+(u.comp||'')))})).filter(x=>x.s>0.2).sort((a,b)=>b.s-a.s).slice(0,5);
  if(!L.length)return `Estou sem internet, ${U()}, e não achei nada parecido nos modelos que já usamos.`;return `Sem internet, procurei nos modelos que já usamos: ${L.map((x,i)=>`${i+1}, ${x.u.nome} (${KN27_SRC[x.u.src]?KN27_SRC[x.u.src].n:x.u.src})`).join('; ')}.`;}
/* ---------- importar (com licença conferida antes) ---------- */
async function kn27Import(h,opt={}){
  const S=KN27_SRC[h.src];if(!h.lic)h.lic=lic27(await S.lic(h).catch(()=>''),h.src);
  if(!h.dl){const u=S.page?S.page(h):S.searchUrl(KN27.en);KN27.link={h,t:Date.now()};if(NATIVE&&typeof AurenNative.browse==='function')AurenNative.browse(u,S.n+' · '+h.nome);else openUrl(u);
    return `${h.nome} (${S.n}) ${h.src==='sketchfab'?'precisa da sua chave do Sketchfab nas configurações do Gênesis para baixar':h.src==='myminifactory'?'só baixa com o seu login no site':'não tem download pela API'}: abri a página. Ao tocar em baixar, eu trago e guardo a licença: ${lic27Text(h.lic)}.`;}
  showSub(`Baixando “${h.nome}” do ${S.n}…`);longTask(150000);holoText&&holoText('IMPORTANDO');
  let f;try{f=await S.get(h);}catch(e){const m=String(e.message||e);return m==='chave'?`A chave do ${S.n} não foi aceita para baixar, ${U()}. Confira nas configurações do Gênesis.`:m==='grande'?`Esse arquivo passa de 60 MB, ${U()}: grande demais para o celular.`:m==='sem arquivo'?`Esse modelo não tem arquivo 3D para baixar, ${U()}.`:`Não consegui baixar do ${S.n}, ${U()} (${m.slice(0,60)}).`;}
  const ext=kn27Ext(f.name);if(ext&&!KN27_OK_EXT.test(ext))return `O arquivo ${f.name} não é um formato 3D que eu abro (${ext}), ${U()}.`;
  const msg=await libImport(f.name,f.buf,h.src,S.page?S.page(h):h.url);
  /* v30: o modelo foi para o motor Gênesis: guarda a licença e o histórico de “modelos usados” */
  if(typeof G29!=='undefined'&&G29.imp&&Date.now()-G29.imp.t<20000){kn27Prov(h,f.buf,G29.imp.mesh);}
  return `${h.nome}, de ${h.autor||S.n}. ${msg} Licença: ${lic27Text(h.lic)}.`;}
function kn27Dims(m){if(!m||!m.v||!m.v.length)return null;const lo=[1e9,1e9,1e9],hi=[-1e9,-1e9,-1e9];for(const q of m.v)for(let k=0;k<3;k++){if(q[k]<lo[k])lo[k]=q[k];if(q[k]>hi[k])hi[k]=q[k];}return hi.map((x,k)=>+(x-lo[k]).toFixed(2));}
function kn27Prov(h,buf,mesh){mesh=mesh&&mesh.v&&mesh.f?mesh:null;const lm={mesh,src:h.src,url:h.url,lic27:h.lic,autor:h.autor||'',orig:h.nome,kid:h.src+':'+h.id};
  if(typeof G29!=='undefined')G29.lic={nome:h.nome,autor:h.autor||'',src:h.src,url:h.url,lic:h.lic,t:Date.now()};
  const used=kvGet('kn27:usado:'+lm.kid,null)||{};let sig=null;try{const P=mesh&&typeof p27==='function'?p27(mesh):null;sig=P&&typeof sig27==='function'?sig27(P):null;}catch(e){}
  const cat=kn27Cat(h.nome+' '+(h.comp||''));
  kvPut('kn27:usado:'+lm.kid,{...used,key:lm.kid,src:h.src,id:h.id,nome:h.nome,autor:h.autor||'',url:h.url,lic:h.lic,dims:mesh?(mesh.dims||kn27Dims(mesh)):null,tris:mesh?mesh.f.length:0,sig,cat,comp:h.comp||'',t:Date.now(),uses:(used.uses||0)+1,fav:!!used.fav,hist:(used.hist||[]).concat([{t:Date.now(),a:'importado'}]).slice(-30)});
  /* guarda o arquivo só dos modelos usados (até 5 MB cada, 40 MB no total) */
  try{if(buf&&buf.byteLength<5*1048576){let s='';const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));kvPut('kn27:arq:'+lm.kid,{t:Date.now(),name:h.nome,b:btoa(s),n:buf.byteLength});kn27Trim();}}catch(e){console.warn('cache arq',e);}}
function kn27Trim(){const L=kvList('kn27:arq:').map(k=>({k,v:kvGet(k,null)})).filter(x=>x.v).sort((a,b)=>b.v.t-a.v.t);let tot=0;for(const x of L){tot+=x.v.n||0;if(tot>40*1048576)kvPut(x.k,null);}
  for(const k of kvList('kn27:busca:')){const v=kvGet(k,null);if(v&&Date.now()-v.t>7*86400000)kvPut(k,null);}}
const KN27_CATS=[['dobradiça',/hinge|dobradic/],['trava',/latch|lock|trava|fecho/],['encaixe',/snap|joint|encaix|dovetail|clip|presilha/],['engrenagem',/gear|engrenag/],['parafuso',/screw|bolt|parafus|nut|porca/],['suporte',/mount|bracket|holder|stand|suporte/],['caixa',/box|case|enclosure|caixa/],['braço',/arm|braco/],['roda',/wheel|roda/],['figura',/figure|statue|bust|dragon|animal|creature|miniature|escultur/],['peça espacial',/nasa|rocket|satellite|rover|spacecraft/]];
function kn27Cat(s){const t=norm(s);for(const [c,re] of KN27_CATS)if(re.test(t))return c;return 'outro';}
function kn27Used(){return kvList('kn27:usado:').map(k=>kvGet(k,null)).filter(Boolean).sort((a,b)=>b.t-a.t);}
/* arquivo baixado pelo navegador do Gênesis depois de abrir a página de um modelo daqui */
if(typeof window.__libDownloaded==='function'){const _ld27=window.__libDownloaded;window.__libDownloaded=async function(name,url){const L=KN27.link;await _ld27.apply(this,arguments);
  if(L&&Date.now()-L.t<1800000&&typeof G29!=='undefined'&&G29.imp&&Date.now()-G29.imp.t<30000){kn27Prov(L.h,null,G29.imp.mesh);toast(`Licença guardada: ${LIC27_CLS[L.h.lic.cls]}.`,6000);KN27.link=null;}};}
/* ---------- comandos com a biblioteca aberta ---------- */
async function kn27Ctl(raw,n){
  if(/\bpecas?\b|\bmontagem\b|\bescultura\b/.test(n)&&!/\b(biblioteca|resultado)\b/.test(n))return null;
  const num=(()=>{const m=n.match(/\b(?:o|a|numero|resultado|modelo)?\s*(\d{1,2})\b/)||n.match(/\b(primeir|segund|terceir|quart|quint|sext|setim|oitav)\w*\b/);if(!m)return 0;if(/^\d/.test(m[1]))return +m[1];return ['primeir','segund','terceir','quart','quint','sext','setim','oitav'].indexOf(m[1])+1;})();
  const h=num?KN27.hits[num-1]:null;
  if(/\b(fech\w*|sai\w*|esconde\w*)\b.*\b(biblioteca|resultados|pesquisa|knowledge)\b/.test(n)){kn27Close();return `Biblioteca fechada, ${U()}.`;}
  if(/\babr\w*\b.*\b(printables|nih|makerworld|maker world|creality)\b/.test(n)){const k=/printables/.test(n)?'printables':/nih/.test(n)?'nih':/maker/.test(n)?'makerworld':'creality';const S=KN27_SRC[k];const u=S.searchUrl(KN27.en||libTerm(raw));KN27.link={h:{src:k,id:'busca',nome:KN27.q||'modelo',autor:'',url:u,lic:lic27('',k)},t:Date.now()};
    if(NATIVE&&typeof AurenNative.browse==='function')AurenNative.browse(u,S.n);else openUrl(u);return `Abri a busca no ${S.n}, ${U()}. Ele não tem API pública: confira a licença na página. Se baixar, eu trago o arquivo, mas a licença fica como “não verificada” até você me dizer qual é.`;}
  if(/\b(historico de modelos|modelos usados|biblioteca 3d|knowledge network|rede de modelos)\b/.test(n)&&!h){const U2=kn27Used();if(!U2.length)return `Ainda não usamos nenhum modelo de fora, ${U()}. Diga “pesquise modelos 3D de …”.`;
    KN27.hits=U2.map((u,i)=>({id:u.id,src:u.src,nome:u.nome,autor:u.autor,url:u.url,thumb:'',dl:!!(KN27_SRC[u.src]&&KN27_SRC[u.src].get),lic:u.lic,n:i+1,used:u}));KN27.q='modelos usados';kn27Panel();
    return `${U2.length} ${U2.length===1?'modelo usado':'modelos usados'}: ${U2.slice(0,5).map((u,i)=>`${i+1}, ${u.nome} (${LIC27_CLS[(u.lic||{}).cls||5].toLowerCase()})`).join('; ')}.`;}
  if(/\b(limp\w*|apag\w*)\b.*\bcache de modelos\b/.test(n)){let k=0;for(const x of kvList('kn27:busca:').concat(kvList('kn27:arq:'))){kvPut(x,null);k++;}return `Limpei ${k} itens do cache de modelos, ${U()}. O histórico e as licenças dos modelos usados ficam.`;}
  if(/\b(parecid\w*|semelhant\w*)\b/.test(n))return kn27Similar(h);
  if(!h){if(num)return `Só tenho ${KN27.hits.length} resultados, ${U()}.`;return null;}
  if(/\blicenc\w*\b/.test(n)){if(!h.lic||h.lic.cls===5)try{h.lic=lic27(await KN27_SRC[h.src].lic(h),h.src);}catch(e){}return `${h.n}, ${h.nome}: ${lic27Text(h.lic)}. Autor: ${h.autor||'não informado'}. Origem: ${KN27_SRC[h.src].n}.`;}
  if(/\bfavorit\w*\b/.test(n)){const k='kn27:usado:'+h.src+':'+h.id;const u=kvGet(k,null)||{key:h.src+':'+h.id,src:h.src,id:h.id,nome:h.nome,autor:h.autor,url:h.url,lic:h.lic,t:Date.now(),uses:0,cat:kn27Cat(h.nome)};u.fav=!/\b(desfavorit\w*|tir\w*)\b/.test(n);kvPut(k,u);return u.fav?`${h.nome} nos favoritos, ${U()}.`:`Tirei ${h.nome} dos favoritos.`;}
  if(/\bpagina\b|\bsite\b|\bnavegador\b/.test(n)){const u=KN27_SRC[h.src].page?KN27_SRC[h.src].page(h):h.url;if(NATIVE&&typeof AurenNative.browse==='function')AurenNative.browse(u,h.nome);else openUrl(u);return `Abri a página de ${h.nome}, ${U()}.`;}
  if(/\b(importe|importar|baixe|baixar|abr\w*|traga|use)\b/.test(n)){const r=await kn27Import(h);kn27Close();return r;}
  if(/\banalis\w*\b/.test(n)){const r=await kn27Import(h);kn27Close();return r;}
  return null;}
function kn27Similar(h){const base=h?{nome:h.nome,sig:(kvGet('kn27:usado:'+h.src+':'+h.id,null)||{}).sig}:(lastModel&&lastModel.mesh?{nome:lastModel.title||'',sig:(()=>{try{return sig27(p27(lastModel.mesh));}catch(e){return null;}})()}:null);
  if(!base)return `Parecido com qual modelo, ${U()}? Abra um modelo ou diga “parecidos com o 2”.`;const q=embed(base.nome);
  const L=kn27Used().filter(u=>!h||u.id!==h.id).map(u=>({u,s:embCos(q,embed(u.nome+' '+(u.cat||'')))*0.6+(base.sig&&u.sig?(1-sigDist27(base.sig,u.sig))*0.4:0)})).filter(x=>x.s>0.25).sort((a,b)=>b.s-a.s).slice(0,5);
  const R=(KN27.hits||[]).filter(x=>x!==h&&kn27Jac(kn27Tok(x.nome),kn27Tok(base.nome))>0.3).slice(0,3);
  if(!L.length&&!R.length)return `Não achei modelos parecidos com ${base.nome||'este'}, ${U()}.`;
  return `Parecidos com ${base.nome||'este'}: ${L.map(x=>`${x.u.nome} (já usado, ${KN27_SRC[x.u.src]?KN27_SRC[x.u.src].n:x.u.src})`).concat(R.map(x=>`${x.n}, ${x.nome}`)).join('; ')}.`;}
/* ---------- tela ---------- */
const kn27Img=u=>/^https:\/\/[^\s'"()<>]+$/.test(String(u||''))?String(u):'';
function kn27Css(){if(document.getElementById('kn27css'))return;const st=document.createElement('style');st.id='kn27css';st.textContent=`
#kn27{position:fixed;inset:0;z-index:70;background:rgba(2,6,14,.94);color:#cfe6ff;font:13px system-ui,sans-serif;display:flex;flex-direction:column;padding:calc(env(safe-area-inset-top) + 10px) 12px calc(env(safe-area-inset-bottom) + 10px)}
#kn27 .kh{display:flex;gap:8px;align-items:center;margin-bottom:8px}#kn27 .kh b{font-size:12px;letter-spacing:.18em;color:#7cc8ff;flex:1}
#kn27 .kh button,#kn27 .kc button,#kn27 .lk button,#kn27 form button{background:rgba(40,120,220,.16);border:1px solid rgba(110,180,255,.35);color:#cfe6ff;border-radius:10px;padding:6px 10px;font-size:12px}
#kn27 form{display:flex;gap:6px;margin-bottom:8px}#kn27 input{flex:1;min-width:0;background:rgba(10,30,60,.7);border:1px solid rgba(110,180,255,.35);border-radius:10px;color:#e6f3ff;padding:9px 10px;font-size:14px}
#kn27 .ks{font-size:11px;color:rgba(170,210,255,.7);margin-bottom:6px}#kn27 .kl{flex:1;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;align-content:start}
#kn27 .kc{background:linear-gradient(160deg,rgba(20,50,90,.55),rgba(8,18,36,.75));border:1px solid rgba(110,180,255,.22);border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:5px;min-width:0}
#kn27 .kc .im{height:96px;border-radius:8px;background:#06101f center/cover no-repeat;position:relative}#kn27 .kc .im i{position:absolute;left:6px;top:6px;background:rgba(0,0,0,.6);border-radius:6px;padding:1px 6px;font-style:normal;font-weight:700}
#kn27 .kc .t{font-weight:600;font-size:12.5px;line-height:1.25;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}#kn27 .kc .m{font-size:11px;color:rgba(170,210,255,.75);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#kn27 .lb{font-size:10.5px;border-radius:6px;padding:2px 6px;align-self:flex-start}#kn27 .l1{background:rgba(34,197,94,.2);color:#86efac}#kn27 .l2{background:rgba(56,189,248,.2);color:#7dd3fc}#kn27 .l3{background:rgba(251,146,60,.2);color:#fdba74}#kn27 .l4{background:rgba(250,204,21,.18);color:#fde68a}#kn27 .l5{background:rgba(248,113,113,.2);color:#fca5a5}
#kn27 .kb{display:flex;gap:4px;flex-wrap:wrap}#kn27 .kb button{padding:4px 7px;font-size:11px}#kn27 .lk{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}`;document.head.appendChild(st);}
function kn27Panel(){kn27Css();let el=document.getElementById('kn27');if(!el){el=document.createElement('div');el.id='kn27';document.body.appendChild(el);}
  KN27.open=true;KN27.el=el;el.hidden=false;const H=KN27.hits;const per=KN27.per||{};
  const stat=Object.entries(per).map(([k,v])=>`${KN27_SRC[k].n}: ${v.skip?'sem chave':v.err?'sem resposta':v.n}`).join(' · ');
  el.innerHTML=`<div class="kh"><b>Gênesis 3D KNOWLEDGE NETWORK</b><button data-a="hist">Histórico</button><button data-a="close">✕</button></div>
<form><input id="kn27q" value="${escAttr(KN27.q||'')}" placeholder="Pesquisar modelos 3D…" enterkeyhint="search"><button>Pesquisar</button></form>
<div class="ks">${H.length} ${H.length===1?'resultado':'resultados'}${KN27.disc?' · componentes: '+escAttr(KN27.disc.componentes.map(c=>c.nome).join(', ')):''}${stat?' · '+escAttr(stat):''}</div>
<div class="kl">${H.slice(0,40).map(h=>`<div class="kc"><div class="im" style="${kn27Img(h.thumb)?`background-image:url('${escAttr(kn27Img(h.thumb))}')`:''}"><i>${h.n}</i></div><div class="t">${escAttr(h.nome)}</div>
<div class="m">${escAttr(KN27_SRC[h.src]?KN27_SRC[h.src].n:h.src)}${h.autor?' · '+escAttr(h.autor):''}${h.comp?' · '+escAttr(h.comp):''}</div>
<div class="m">${escAttr((h.fmt||[]).join(', ').toUpperCase())}${h.faces?' · '+h.faces.toLocaleString('pt-BR')+' faces':''}${h.size?' · '+fmtSize(h.size):''}${h.used&&h.used.dims?' · '+h.used.dims.map(Math.round).join('×')+' mm':''}</div>
<span class="lb l${h.lic?h.lic.cls:5}">${escAttr(LIC27_CLS[h.lic?h.lic.cls:5])}</span>
<div class="kb"><button data-a="imp" data-i="${h.n}">${h.dl?'Importar':'Abrir'}</button><button data-a="ana" data-i="${h.n}">Analisar</button><button data-a="ada" data-i="${h.n}">Adaptar</button><button data-a="lic" data-i="${h.n}">Licença</button></div></div>`).join('')}</div>
<div class="lk">${['printables','nih','makerworld','creality'].map(k=>`<button data-a="link" data-k="${k}">${KN27_SRC[k].n} ↗</button>`).join('')}</div>`;
  el.querySelector('form').onsubmit=e=>{e.preventDefault();const q=el.querySelector('#kn27q').value.trim();if(q)handleUser('pesquise modelos 3D de '+q);};
  el.onclick=e=>{const b=e.target.closest('button[data-a]');if(!b)return;const a=b.dataset.a,i=b.dataset.i;
    if(a==='close')return kn27Close();if(a==='hist')return handleUser('histórico de modelos');if(a==='link')return handleUser('abra o '+KN27_SRC[b.dataset.k].n);
    handleUser({imp:'importe o ',ana:'analise o ',ada:'adapte o ',lic:'licença do '}[a]+i);};}
function kn27Close(){KN27.open=false;const el=document.getElementById('kn27');if(el){el.hidden=true;el.innerHTML='';}}
if(typeof SPA_DEF!=='undefined')SPA_DEF.modelos3d={t:'BIBLIOTECA 3D',items:()=>(KN27.hits||[]).slice(0,6).map(h=>({t:`${h.n}. ${h.nome}`,a:`importe o ${h.n}`}))};
AUREN.reg('kn27','3D Knowledge Network','Pesquisa modelos em várias bibliotecas, licenças e cache (v27)',()=>({s:'ok',d:`${kn27Used().length} modelos usados · ${KN27.hits.length} resultados abertos`}));
