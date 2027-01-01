// ---------- Données : tout vit dans Supabase, rien n'est gardé sur l'appareil ----------
// Le reste de l'app modifie DB puis appelle save(). On compare DB à SNAP (dernier état confirmé par la base)
// et on n'envoie que les différences, en un seul lot : tout passe ou rien ne passe.
const KINDS=['ov','tvaOk','params','meta','inv','urs','sent','stmt','decl','errOk'];
const KIND_LABEL={tx:'Opérations bancaires',ov:'Catégories choisies',tvaOk:'Choix de TVA récupérable',params:'Hypothèses et réglages',meta:'Soldes, tâches et fiche société',inv:'Factures cochées',urs:'Déclarations URSSAF cochées',sent:'Frais envoyés à JUMP',stmt:'Mois validés',decl:'CA déclarés saisis',errOk:'Alertes ignorées',priv:'Règles personnelles'};
const emptyDB=()=>Object.assign({tx:[]},Object.fromEntries(KINDS.map(k=>[k,{}])));
const sync={client:null,user:null,ready:false,running:null,timer:null,err:'',loadErr:'',version:null,lastCheck:0,persist:true};
const SEP='\u0001';
let SNAP={tx:new Map(),en:new Map(),pr:new Map()};

function stable(v){// JSON à clés triées : la base ne garde pas l'ordre des clés
  if(Array.isArray(v))return '['+v.map(stable).join(',')+']';
  if(v&&typeof v==='object')return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}';
  return JSON.stringify(v===undefined?null:v);
}
function txRow(t){return {id:t.id,src:t.src,date:t.date,amount:t.amount,tva:t.tva||0,ht:t.ht==null?t.amount:t.ht,label:t.label||'',detail:t.detail||'',cpIban:t.cpIban||'',method:t.method||'',type:t.type==null?null:t.type,qcat:t.qcat||'',qsub:t.qsub||'',pending:!!t.pending,just:t.just==null?null:!!t.just};}
function flatten(db,priv){
  const tx=new Map(),en=new Map(),pr=new Map();
  for(const t of db.tx||[])tx.set(t.id,stable(txRow(t)));
  for(const k of KINDS)for(const key of Object.keys(db[k]||{})){if(k==='meta'&&key==='modTs')continue;const v=db[k][key];if(v!==undefined)en.set(k+SEP+key,stable(v));}
  for(const k of Object.keys(PRIV_KEYS)){const l=(priv||{})[k];if(l&&l.length)pr.set(k,stable(l));}
  return {tx,en,pr};
}
function diff(from,to){
  const up=(a,b)=>[...b].filter(([k,v])=>a.get(k)!==v),del=(a,b)=>[...a.keys()].filter(k=>!b.has(k));
  const ent=k=>{const i=k.indexOf(SEP);return {kind:k.slice(0,i),key:k.slice(i+1)};};
  const d={tx:up(from.tx,to.tx).map(x=>JSON.parse(x[1])),entries:up(from.en,to.en).map(([k,v])=>Object.assign(ent(k),{value:JSON.parse(v)})),priv:up(from.pr,to.pr).map(([k,v])=>({key:k,value:JSON.parse(v)})),
    txDel:del(from.tx,to.tx),entriesDel:del(from.en,to.en).map(ent),privDel:del(from.pr,to.pr)};
  d.n=d.tx.length+d.entries.length+d.priv.length+d.txDel.length+d.entriesDel.length+d.privDel.length;return d;
}
const pendingCount=()=>sync.ready?diff(SNAP,flatten(DB,PRIV)).n:0;

function explain(e){
  const m=String((e&&(e.message||e.error_description))||e||'erreur inconnue');
  if(navigator.onLine===false)return 'pas de connexion internet.';
  if(/abort|timeout|timed out/i.test(m))return 'la base ne répond pas.';
  if(/failed to fetch|networkerror|load failed|network/i.test(m))return 'base injoignable (connexion internet coupée, ou projet Supabase en pause).';
  if(/jwt|connexion requise|not authenticated|session/i.test(m))return 'ta session a expiré, reconnecte-toi.';
  return m;
}
const limit=()=>AbortSignal.timeout(25000);

// ---------- Lecture ----------
async function fetchTable(table,cols,order){
  const out=[];let total=null;
  do{// la base renvoie 1000 lignes au plus par appel
    let q=sync.client.from(table).select(cols,{count:'exact'});for(const o of order)q=q.order(o);
    const {data,error,count}=await q.range(out.length,out.length+999).abortSignal(limit());
    if(error)throw error;
    total=count;out.push(...data);
    if(!data.length&&out.length<total)throw new Error('lecture incomplète de '+table+' ('+out.length+' sur '+total+')');
  }while(out.length<total);
  return out;
}
async function fetchAll(){
  const v=await sync.client.rpc('data_version').abortSignal(limit());if(v.error)throw v.error;
  const [tx,en,pr]=await Promise.all([
    fetchTable('transactions','id,src,date,amount,tva,ht,label,detail,cpIban,method,type,qcat,qsub,pending,just',['seq']),
    fetchTable('entries','kind,key,value',['kind','key']),fetchTable('private_rules','key,value',['key'])]);
  const db=emptyDB();db.tx=tx;for(const e of en)db[e.kind][e.key]=e.value;
  return {version:v.data,db,priv:Object.fromEntries(pr.map(r=>[r.key,r.value]))};
}
function adopt(r){DB=r.db;setPriv(r.priv);SNAP=flatten(DB,PRIV);sync.version=r.version;sync.ready=true;sync.loadErr='';}
async function firstLoad(){
  sync.ready=false;sync.loadErr='';render();
  try{adopt(await fetchAll());sync.lastCheck=Date.now();setStatus('À jour');render();if(!/[?&]state=/.test(location.search))maybeTour();bankInit();initDocs().then(hashOpen);}
  catch(e){sync.loadErr=explain(e);render();}
}
// Reprend les changements faits sur l'autre appareil. Jamais pendant une saisie ni s'il reste des changements à envoyer.
const typing=()=>{const a=document.activeElement;return !!(a&&/^(INPUT|SELECT|TEXTAREA)$/.test(a.tagName)&&a.type!=='checkbox');};
async function refresh(force){
  if(!sync.ready||sync.running)return;
  if(!force&&(Date.now()-sync.lastCheck<10000||typing()))return;
  sync.lastCheck=Date.now();
  if(pendingCount()){await push();if(pendingCount())return;}
  const gen=sync.gen;// une modification faite pendant la lecture rend celle-ci périmée
  try{
    const v=await sync.client.rpc('data_version').abortSignal(limit());if(v.error)throw v.error;
    if(v.data!==sync.version){
      const r=await fetchAll();if(!sync.ready||sync.running||gen!==sync.gen||pendingCount()||(!force&&typing()))return;
      adopt(r);render();
    }
    if(Date.now()-banksAt>36e5){loadBanks().then(render,()=>{});initDocs();}
    setStatus('À jour · '+hm());
  }catch(e){setStatus('Actualisation impossible : '+explain(e),true);}
}

// ---------- Écriture ----------
const hm=()=>new Date().toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});
function setStatus(m,bad){const e=document.getElementById('syncSt');if(e){e.textContent=m||'';e.classList.toggle('neg',!!bad);}}
function save(){if(!sync.ready)return;sync.gen=(sync.gen||0)+1;clearTimeout(sync.timer);if(!sync.err)setStatus('Enregistrement…');sync.timer=setTimeout(push,400);}
function push(){clearTimeout(sync.timer);if(!sync.ready)return Promise.resolve(false);if(!sync.running)sync.running=pushLoop().finally(()=>{sync.running=null;});return sync.running;}
async function send(d){const {error}=await sync.client.rpc('apply_changes',{p:{tx:d.tx,entries:d.entries,priv:d.priv,txDel:d.txDel,entriesDel:d.entriesDel,privDel:d.privDel}}).abortSignal(limit());if(error)throw error;}
async function pushLoop(){
  try{
    for(;;){
      const next=flatten(DB,PRIV),d=diff(SNAP,next);if(!d.n)break;
      while(d.tx.length>2000){const part=d.tx.splice(0,2000);await send({tx:part});for(const t of part)SNAP.tx.set(t.id,stable(t));}
      await send(d);SNAP=next;
    }
    sync.err='';showErr();setStatus('Enregistré à '+hm());return true;
  }catch(e){sync.err=explain(e);setStatus('Non enregistré',true);showErr();return false;}
}
function showErr(){
  let b=document.getElementById('errBar');
  if(!sync.err){if(b)b.remove();return;}
  if(!b){b=document.createElement('div');b.id='errBar';b.setAttribute('role','alert');document.body.appendChild(b);}
  const n=pendingCount();
  b.innerHTML=`<div><b>⚠️ ${n} modification${n>1?'s':''} non enregistrée${n>1?'s':''}</b> : ${esc(sync.err)}<br><span>Garde l'app ouverte : l'envoi est retenté automatiquement.</span></div><button onclick="retry(this)">Réessayer</button>`;
}
async function retry(b){b.disabled=true;b.textContent='Envoi…';if(await push())toast('Tout est enregistré');}
setInterval(()=>{if(document.hidden)return;if(sync.err)push();else if(Date.now()-sync.lastCheck>60000)refresh();},20000);
window.addEventListener('online',()=>{if(sync.err)push();else if(sync.user&&!sync.ready&&sync.loadErr)firstLoad();else refresh();});
window.addEventListener('focus',()=>refresh());
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(sync.timer&&pendingCount())push();}else refresh();});
window.addEventListener('beforeunload',e=>{if(pendingCount()){e.preventDefault();e.returnValue='';}});

// ---------- Connexion (un seul compte, aucune inscription possible depuis l'app) ----------
function makeClient(persist){return window.supabase.createClient(SB_URL,SB_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storage:persist?window.localStorage:window.sessionStorage,storageKey:'br-auth'}});}
function loginHtml(msg){
  return `<form class="card login" onsubmit="doLogin(event)"><h2>Connexion</h2>
   <label>E-mail<input id="aEmail" type="email" name="email" autocomplete="username" required autocapitalize="none"></label>
   <label>Mot de passe<input id="aPw" type="password" name="password" autocomplete="current-password" required></label>
   <label class="chk"><input id="aPersist" type="checkbox" ${sync.persist?'checked':''}> Rester connecté sur cet appareil</label>
   <div id="aMsg" class="neg" role="alert">${esc(msg||'')}</div>
   <button class="primary" type="submit">Se connecter</button></form>`;
}
function gateHtml(){// écran affiché tant que les données ne sont pas chargées
  if(!sync.user)return loginHtml(sync.loadErr);
  if(sync.loadErr)return `<div class="card login" style="border-left:5px solid var(--neg)"><h2>Chargement impossible</h2><p>Tes données n'ont pas pu être lues : ${esc(sync.loadErr)}</p><p class="mut">Elles ne sont pas perdues : elles restent dans la base.</p><div class="row"><button class="primary" onclick="firstLoad()">Réessayer</button><button onclick="doLogout()">Se déconnecter</button></div></div>`;
  return '<div class="card login mut">Chargement de tes données…</div>';
}
async function doLogin(ev){
  ev.preventDefault();const $=id=>document.getElementById(id),b=ev.target.querySelector('button');
  const email=$('aEmail').value.trim(),password=$('aPw').value;const keep=$('aPersist').checked;
  $('aMsg').textContent='';b.disabled=true;b.textContent='Connexion…';
  if(keep!==sync.persist){sync.persist=keep;localStorage.setItem('br_persist',keep?'1':'0');bindClient();}
  let msg='';
  try{
    const {data,error}=await sync.client.auth.signInWithPassword({email,password});
    if(error)msg=/invalid login|invalid_credentials/i.test(error.message+(error.code||''))?'E-mail ou mot de passe incorrect.':'Connexion impossible : '+explain(error);
    else{
      const same=sync.ready&&sync.owner===data.user.id;sync.user=data.user;sync.owner=data.user.id;closeBox();
      if(same&&pendingCount()){render();if(await push())refresh(true);}else await firstLoad();
      return;
    }
  }catch(e){msg='Connexion impossible : '+explain(e);}
  if($('aMsg'))$('aMsg').textContent=msg;b.disabled=false;b.textContent='Se connecter';
}
function forget(){DOCS=[];gLink=null;BANKS={};bankInfo=null;DB=emptyDB();setPriv({});SNAP=flatten(DB,PRIV);sync.user=null;sync.owner=null;sync.ready=false;sync.version=null;sync.err='';sync.loadErr='';clearTimeout(sync.timer);showErr();setStatus('');}
async function doLogout(){
  if(pendingCount()&&!(await push())&&!confirm('Des modifications ne sont pas enregistrées et seront perdues. Se déconnecter quand même ?'))return;
  try{await sync.client.auth.signOut({scope:'local'});}catch(e){}
  forget();closeBox();render();
}
function bindClient(){
  sync.client=makeClient(sync.persist);
  sync.client.auth.onAuthStateChange(ev=>{
    if(ev!=='SIGNED_OUT'||!sync.user)return;
    // session expirée : on garde à l'écran ce qui n'est pas encore enregistré
    if(pendingCount()){sync.user=null;sync.err='ta session a expiré, reconnecte-toi.';showErr();openBox(loginHtml('Session expirée : reconnecte-toi pour enregistrer tes dernières modifications.'));}
    else{forget();sync.loadErr='Session expirée, reconnecte-toi.';render();}
  });
}

// ---------- Fenêtre « Mon compte » ----------
function closeBox(){const d=document.getElementById('authBox');if(d)d.remove();}
function openBox(html){closeBox();const d=document.createElement('div');d.id='authBox';d.innerHTML=/^<form/.test(html)?html:`<div class="card">${html}</div>`;document.body.appendChild(d);}
function openAuth(){
  if(!sync.ready)return;
  openBox(`<h2>Mon compte</h2><p>${esc(sync.user&&sync.user.email||'')}</p>
   <p class="mut">${DB.tx.length} opérations en base. Les mêmes données s'affichent sur ton Mac et ton téléphone.</p>
   <h3>Sauvegarde</h3><div class="row"><button onclick="exportBackup()">Tout sauvegarder (JSON)</button><button onclick="document.getElementById('rulesFile').click()">Importer mes données (JSON)</button></div>
   <h3>Règles personnelles</h3><p class="mut">Elles servent au classement automatique. Une par ligne. Elles sont dans ta base, jamais dans le code publié.</p>
   ${Object.entries(PRIV_KEYS).map(([k,l])=>`<label class="fld">${esc(l)}<textarea data-priv="${k}" rows="${Math.min(6,Math.max(2,(PRIV[k]||[]).length))}" spellcheck="false">${esc((PRIV[k]||[]).join('\n'))}</textarea></label>`).join('')}
   <div id="aMsg" class="neg"></div>
   <div class="row"><button class="primary" onclick="savePriv()">Enregistrer les règles</button><button onclick="closeBox();refresh(true)">Actualiser</button><button onclick="doLogout()">Se déconnecter</button><button onclick="closeBox()">Fermer</button></div>`);
}
async function savePriv(){
  const p={};document.querySelectorAll('[data-priv]').forEach(a=>{p[a.dataset.priv]=a.value.split('\n').map(s=>s.trim()).filter(Boolean);});
  const bad=(p.marchands||[]).filter(l=>!CATS[l.slice(l.lastIndexOf('=')+1).trim()]||l.lastIndexOf('=')<1);
  if(bad.length){document.getElementById('aMsg').textContent='Catégorie inconnue ou « = » manquant : '+bad.join(' · ');return;}
  setPriv(p);render();if(await push()){closeBox();toast('Règles enregistrées');}
}

// ---------- Sauvegarde et reprise des données (JSON) ----------
function exportBackup(){download('budget-reel-'+new Date().toISOString().slice(0,10)+'.json',JSON.stringify({format:'budget-reel',version:1,exportedAt:new Date().toISOString(),data:DB,priv:PRIV},null,1),'application/json');}
function readBackup(text){// accepte : export de l'ancienne page, sauvegarde complète, fichier de règles
  const o=JSON.parse(text.replace(/^\uFEFF/,''));if(!o||typeof o!=='object'||Array.isArray(o))throw new Error('format inconnu');
  let d=o.format==='budget-reel'?(o.data||{}):o;if(typeof d==='string')d=JSON.parse(d);
  if(o.format!=='budget-reel'&&!d.tx&&!d.ov){if(Object.keys(d).length&&Object.values(d).every(v=>CATS[v]))d={ov:d};else throw new Error('format inconnu');}
  const db=emptyDB();db.tx=[...new Map((d.tx||[]).map(t=>[t.id,t])).values()];
  for(const k of KINDS)Object.assign(db[k],d[k]||{});delete db.meta.modTs;
  const priv={};for(const k in PRIV_KEYS)if(o.priv&&Array.isArray(o.priv[k])&&o.priv[k].length)priv[k]=o.priv[k];
  return {db,priv,dup:(d.tx||[]).length-db.tx.length};
}
function countBy(f){const c={tx:f.tx.size,priv:f.pr.size};for(const k of KINDS)c[k]=0;for(const k of f.en.keys())c[k.slice(0,k.indexOf(SEP))]++;return c;}
let incoming=null;
function importBackup(text){
  if(!sync.ready)return;
  try{incoming=readBackup(text);}catch(e){toast('Fichier JSON non reconnu');return;}
  const c=countBy(flatten(incoming.db,incoming.priv)),now=countBy(flatten(DB,PRIV));
  openBox(`<h2>Importer ces données ?</h2><table><tr><th>Type</th><th class="n">Dans le fichier</th><th class="n">Déjà en base</th></tr>${Object.keys(KIND_LABEL).filter(k=>c[k]||now[k]).map(k=>`<tr><td>${KIND_LABEL[k]}</td><td class="n">${c[k]}</td><td class="n">${now[k]}</td></tr>`).join('')}</table>
   <p class="mut">Les données s'ajoutent à celles de la base. Une opération déjà présente n'est pas dupliquée ; pour un même réglage, c'est le fichier qui l'emporte.${incoming.dup?' '+incoming.dup+' doublon(s) dans le fichier, ignoré(s).':''}</p>
   <div class="row"><button class="primary" onclick="runImport(this)">Importer</button><button onclick="closeBox()">Annuler</button></div>`);
}
async function runImport(b){
  b.disabled=true;b.textContent='Import en cours…';const inc=incoming,f=flatten(inc.db,inc.priv);
  const known=new Set(DB.tx.map(t=>t.id));for(const t of inc.db.tx)if(!known.has(t.id))DB.tx.push(t);
  for(const k of KINDS)DB[k]=Object.assign({},DB[k],inc.db[k]);
  if(Object.keys(inc.priv).length)setPriv(Object.assign({},PRIV,inc.priv));
  render();
  if(!(await push())){openBox(`<h2>Import non terminé</h2><p class="neg">L'enregistrement a échoué : ${esc(sync.err)}</p><p>Corrige la cause puis clique sur « Réessayer » dans le bandeau rouge, ou recommence l'import : rien ne sera dupliqué.</p><button onclick="closeBox()">Fermer</button>`);return;}
  try{// contrôle : on relit tout depuis la base et on compare au fichier, élément par élément
    const r=await fetchAll(),s=flatten(r.db,r.priv),want=countBy(f),total=countBy(s),got=Object.fromEntries(Object.keys(want).map(k=>[k,0]));
    const core=j=>{const t=JSON.parse(j);return [t.src,t.date,t.amount,t.label].join('|');};
    for(const [k,v] of f.tx)if(s.tx.has(k)&&core(s.tx.get(k))===core(v))got.tx++;
    for(const [k,v] of f.en)if(s.en.get(k)===v)got[k.slice(0,k.indexOf(SEP))]++;
    for(const [k,v] of f.pr)if(s.pr.get(k)===v)got.priv++;
    const ok=Object.keys(want).every(k=>want[k]===got[k]);const amt=l=>sum(l,t=>t.amount);
    const base=new Map(r.db.tx.map(t=>[t.id,t]));
    openBox(`<h2>Contrôle de l'import</h2><p class="${ok?'pos':'neg'}"><b>${ok?'✅ Tout le contenu du fichier est dans la base.':'⚠️ Des éléments manquent ou diffèrent : ne supprime pas l\'ancienne page.'}</b></p>
     <table><tr><th>Type</th><th class="n">Fichier</th><th class="n">Retrouvés</th><th class="n">Total en base</th><th></th></tr>${Object.keys(KIND_LABEL).filter(k=>want[k]||total[k]).map(k=>`<tr><td>${KIND_LABEL[k]}</td><td class="n">${want[k]}</td><td class="n">${got[k]}</td><td class="n">${total[k]}</td><td>${want[k]===got[k]?'✅':'⚠️'}</td></tr>`).join('')}
     ${want.tx?`<tr><td>Somme des opérations du fichier</td><td class="n">${eur(amt(inc.db.tx),2)}</td><td class="n">${eur(amt(inc.db.tx.map(t=>base.get(t.id)).filter(Boolean)),2)}</td><td></td><td></td></tr>`:''}</table><p></p><button class="primary" onclick="closeBox()">Fermer</button>`);
  }catch(e){openBox(`<h2>Contrôle impossible</h2><p class="neg">Les données ont été envoyées, mais la relecture a échoué : ${esc(explain(e))}</p><p>Relance l'import du même fichier pour refaire le contrôle : rien ne sera dupliqué.</p><button onclick="closeBox()">Fermer</button>`);}
}

// ---------- Démarrage ----------
function maybeTour(){try{if(!localStorage.getItem('br_tour'))setTimeout(()=>{if(sync.ready&&!document.getElementById('authBox'))startTour(0);},700);}catch(e){}}
async function start(){
  sync.persist=localStorage.getItem('br_persist')!=='0';render();
  if(!window.supabase){sync.loadErr='Bibliothèque de connexion non chargée : recharge la page.';render();return;}
  bindClient();
  const {data}=await sync.client.auth.getSession().catch(()=>({data:null}));
  if(data&&data.session){sync.user=data.session.user;sync.owner=sync.user.id;await firstLoad();}
}
start();
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))navigator.serviceWorker.register('sw.js').catch(()=>{});
