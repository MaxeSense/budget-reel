// ---------- Récupération automatique (Qonto, Crédit Agricole) ----------
// Tout se passe dans la fonction « banques » de Supabase : aucune clé bancaire ne transite par l'app.
let BANKS={},bankInfo=null,banksAt=0;
const BANK_NAME={qonto:'Qonto',ca:'Crédit Agricole'};
const frDay=s=>s?new Date(s).toLocaleDateString('fr-FR',{day:'numeric',month:'long',year:'numeric'}):'';
const daysLeft=s=>Math.floor((new Date(s)-Date.now())/864e5);
async function loadBanks(){
  const {data,error}=await sync.client.from('bank_sync').select('bank,active,last_run,last_ok,last_error,last_added,valid_until').abortSignal(limit());
  if(error)throw error;banksAt=Date.now();BANKS=Object.fromEntries(data.map(b=>[b.bank,b]));
}
async function bankCall(body){
  const {data}=await sync.client.auth.getSession(),tok=data.session&&data.session.access_token;if(!tok)throw new Error('session');
  const r=await fetch(SB_URL+'/functions/v1/banques',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB_KEY,Authorization:'Bearer '+tok},body:JSON.stringify(body),signal:AbortSignal.timeout(120000)});
  const b=await r.json().catch(()=>null);if(!r.ok||!b)throw new Error((b&&b.error)||'erreur '+r.status);return b;
}
function bankAlerts(){// rappels affichés dans « À faire »
  const A=[];for(const k in BANKS){const b=BANKS[k];if(!b.active)continue;
    if(b.last_error)A.push({lvl:'neg',txt:`Récupération ${BANK_NAME[k]} en échec : ${b.last_error}`});
    else if(b.valid_until&&daysLeft(b.valid_until)<14)A.push({lvl:'warn',txt:`L'accès à ${BANK_NAME[k]} se termine le ${frDay(b.valid_until)} : renouvelle-le dans « Banques ».`});
    else if(b.last_ok&&-daysLeft(b.last_ok)>4)A.push({lvl:'warn',txt:`Aucune récupération ${BANK_NAME[k]} depuis le ${frDay(b.last_ok)}.`});}
  return A;
}
function bankCard(k){
  const b=BANKS[k]||{},key=bankInfo.keys[k],linked=k==='qonto'||bankInfo.linked;
  const st=!key?'<span class="mut">Clé à ajouter dans Supabase</span>':b.active?`<span class="pos">● Automatique, chaque nuit</span>`:!linked?'<span class="mut">Clé en place, compte à relier</span>':'<span class="mut">Prêt : vérifie puis importe une première fois</span>';
  const btn=[];if(key&&linked)btn.push(`<button class="${b.active?'':'primary'}" onclick="bankPreview('${k}',this)">${b.active?'Récupérer maintenant':'Vérifier les opérations'}</button>`);
  if(key&&k==='ca')btn.push(`<button class="${linked?'':'primary'}" onclick="bankLink(this)">${linked?'Reconnecter':'Relier'}</button>`);
  if(b.active||(k==='ca'&&linked))btn.push(`<button onclick="bankStop('${k}',this)">Arrêter</button>`);
  return `<h3>${BANK_NAME[k]}</h3><div>${st}</div>
   ${b.last_ok?`<div class="mut">Dernière récupération réussie : ${frDay(b.last_ok)}${b.last_added!=null?' · '+b.last_added+' nouvelle'+(b.last_added>1?'s':''):''}</div>`:''}
   ${b.valid_until?`<div class="mut">Accès accordé jusqu'au ${frDay(b.valid_until)}</div>`:''}${b.last_error?`<div class="neg">${esc(b.last_error)}</div>`:''}
   <div class="row" style="margin-top:8px">${btn.join('')}</div>`;
}
async function openBanks(msg){
  if(!sync.ready)return;openBox('<h2>Banques</h2><p class="mut">Lecture de l\'état des connexions…</p><button onclick="closeBox()">Fermer</button>');
  try{const [i]=await Promise.all([bankCall({action:'status'}),loadBanks()]);bankInfo=i;if(!document.getElementById('authBox'))return;
    openBox(`<h2>Banques</h2>${bankCard('qonto')}${bankCard('ca')}<div id="aMsg" class="neg" role="alert">${esc(msg||'')}</div>
     <p class="mut" style="font-size:12px;margin-top:14px">Lecture seule : l'app ne peut faire ni virement ni paiement. Les clés restent dans Supabase, jamais dans l'app. L'import de fichiers continue de marcher, sans créer de doublon.</p><button onclick="closeBox()">Fermer</button>`);render();
  }catch(e){bankFail(e);}
}
function bankFail(e){const m=explain(e),x=document.getElementById('aMsg');if(x)x.textContent=m;else openBox(`<h2>Banques</h2><p class="neg" role="alert">${esc(m)}</p><button onclick="closeBox()">Fermer</button>`);}
async function busy(b,txt,fn){const t=b&&b.textContent;if(b){b.disabled=true;b.textContent=txt;}const x=document.getElementById('aMsg');if(x)x.textContent='';try{await fn();}catch(e){bankFail(e);}if(b){b.disabled=false;b.textContent=t;}}
function bankPreview(k,b){return busy(b,'Lecture…',async()=>showPreview(k,await bankCall({action:'preview',bank:k})));}
function showPreview(k,r){
  const extra=[r.upd?r.upd+' mise'+(r.upd>1?'s':'')+' à jour':'',r.del?r.del+' paiement'+(r.del>1?'s':'')+' refusé'+(r.del>1?'s':'')+' à retirer':''].filter(Boolean).join(', ');
  openBox(`<h2>${BANK_NAME[k]} : vérification</h2><p><b>${r.n} nouvelle${r.n>1?'s':''} opération${r.n>1?'s':''}</b>${extra?' · '+extra:''}</p>
   ${r.seen?`<p class="mut">Contrôle : ${r.matched} opérations sur ${r.seen} déjà dans l'app ont été reconnues.</p>`:''}${r.blocked?`<p class="neg">${esc(r.blocked)}</p>`:''}${r.bal?`<p class="mut">Solde : ${eur(r.bal.bal,2)} au ${frDay(r.bal.date)}</p>`:''}
   ${r.add.length?`<div class="scroll" style="max-height:45vh"><table><tr><th>Date</th><th>Opération</th><th class="n">Montant</th></tr>${r.add.map(t=>`<tr><td>${frDate(t.date)}</td><td>${esc(t.label)}<div class="mut" style="font-size:12px">${esc(t.type)}${t.pending?' · en cours':''}</div></td><td class="n">${eur(t.amount,2)}</td></tr>`).join('')}</table></div>`:''}
   <div id="aMsg" class="neg" role="alert"></div><p class="mut" style="font-size:12px">Rien n'est encore enregistré.${(BANKS[k]||{}).active?'':' En validant, tu actives aussi la récupération automatique chaque nuit.'}</p>
   <div class="row">${r.blocked?'':`<button class="primary" onclick="bankImport('${k}',this)">${r.n?'Importer':(BANKS[k]||{}).active?'Mettre à jour':'Activer'}</button>`}<button onclick="openBanks()">Retour</button></div>`);
}
function bankImport(k,b){return busy(b,'Import…',async()=>{
  if(pendingCount()&&!(await push()))throw new Error('Enregistre d\'abord tes modifications en attente.');
  const r=await bankCall({action:'import',bank:k});await refresh(true);await openBanks();toast(`${BANK_NAME[k]} : ${r.add} opération${r.add>1?'s':''} ajoutée${r.add>1?'s':''}`);});}
function bankLink(b,name){return busy(b,'Ouverture…',async()=>{
  const r=await bankCall({action:'ca_start',aspsp:name});
  if(r.choices){openBox(`<h2>Quelle caisse ?</h2><p>Choisis ta caisse régionale :</p><div class="row">${r.choices.map((c,i)=>`<button data-c="${i}">${esc(c)}</button>`).join('')}</div><div id="aMsg" class="neg"></div><button onclick="openBanks()">Retour</button>`);
    document.querySelectorAll('[data-c]').forEach(x=>x.onclick=()=>bankLink(x,r.choices[x.dataset.c]));return;}
  const u=new URL(r.url);if(u.protocol!=='https:'||!/(^|\.)(enablebanking|tilisy)\.com$/.test(u.hostname))throw new Error('adresse d\'autorisation inattendue');
  if(pendingCount())await push();location.href=u.href;});}
function bankStop(k,b){if(!confirm(`Arrêter la récupération automatique ${BANK_NAME[k]} ? Les opérations déjà importées restent.`))return;return busy(b,'Arrêt…',async()=>{await bankCall({action:'stop',bank:k});await openBanks();});}
async function bankInit(){// après la connexion : état des banques, et retour de la page d'autorisation
  const q=new URLSearchParams(location.search),back=q.has('state')&&(q.has('code')||q.has('error'));
  if(back)history.replaceState(null,'',location.pathname);
  try{await loadBanks();render();}catch(e){/* simple information : ne bloque pas l'app */}
  if(!back)return;
  if(q.has('error')){openBanks('Autorisation annulée ou refusée par la banque.');return;}
  openBox('<h2>Crédit Agricole</h2><p>Connexion acceptée, lecture des opérations…</p><p class="mut">Cela peut prendre une minute.</p>');
  try{await bankCall({action:'ca_finish',code:q.get('code'),state:q.get('state')});showPreview('ca',await bankCall({action:'preview',bank:'ca'}));}catch(e){bankFail(e);}
}
