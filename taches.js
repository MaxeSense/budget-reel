// ---------- Tâches : à cocher chaque mois, tâches de fond, fiche société ----------
// Tout est rangé dans DB.meta : « tache|id », « fait|clé », « point|id|mois », « societe ».
const tMeta=()=>DB.meta=DB.meta||{};
const tSet=(k,v)=>{if(v==null||v===false)delete tMeta()[k];else tMeta()[k]=v;save();render();};
const tFait=cle=>!!tMeta()['fait|'+cle];
const tAuj=()=>curYm()+'-'+ecPad(new Date().getDate());
const TFREQ={une:'Une seule fois',mois:'Chaque mois',trim:'Chaque trimestre',an:'Chaque année'},TPAS={mois:1,trim:3,an:12};
const TAVIS={plus:['👍 Positif','st-ok'],neutre:['😐 Mitigé','st-warn'],moins:['👎 Négatif','st-bad']};
function taches(type){return Object.keys(tMeta()).filter(k=>k.startsWith('tache|')).map(k=>Object.assign({id:k.slice(6)},DB.meta[k])).filter(t=>t.type===type).sort((a,b)=>a.titre.localeCompare(b.titre,'fr'));}
function tacheLe(t,k){// date d'échéance de la tâche t pendant le mois k, ou null
  const n=ecartMois(t.date.slice(0,7),k);if(n<0||(t.fin&&k>t.fin))return null;
  if(t.freq==='une'?n!==0:n%TPAS[t.freq])return null;return ecJour(k,+t.date.slice(8));
}
const perso1=(t,k,date)=>({cle:t.id+'|'+k,date,titre:t.titre,texte:t.note||'',fait:tFait(t.id+'|'+k),perso:t});

// Échéances fixes (facture, URSSAF, JUMP, TVA, CFE) : cochées ici ou prouvées par la banque et les mails
function echeanceTache(e,c){
  const [q,k]=e.cle.split('|'),av=k.length===7?ymAdd(k,-1):'',r=Object.assign({},e,{fait:tFait(e.cle),preuve:'',tab:'rap'});
  if(q==='facture'){const m=c.FM.find(x=>x.k===k);if(m&&/payee|envoyee|off/.test(m.st)){r.fait=true;r.preuve=FST[m.st][0];}else r.fait=!!(DB.inv||{})[k];}
  if(q==='urssaf'){r.fait=!!(DB.urs||{})[av];if(c.U.rows.some(x=>x.k===av)){r.fait=true;r.preuve='Prélèvement trouvé en banque';}}
  if(q==='salaire'){const s=c.S.find(x=>x.k===k);r.fait=vu('sal|'+k);if(s&&s.st==='verse'){r.fait=true;r.preuve='Salaire versé';}}
  if(q==='frais'){const n=CL.filter(t=>t.group==='pro'&&t.amount<0&&t.date.startsWith(av)&&!(DB.sent&&DB.sent[t.id])).length;r.texte=n?`${n} dépense${n>1?'s':''} pro de ${ymLabel(av)} à envoyer. Liste dans l'onglet Rappels.`:`Aucune dépense pro de ${ymLabel(av)} en attente.`;if(!n&&av<curYm()&&maxDate()>=ecJour(av,28)){r.fait=true;r.preuve='Rien à envoyer';}}
  return r;
}
function cocherTache(cle,v){
  const [q,k]=cle.split('|');
  if(q==='facture')return setFlag('inv',k,v);if(q==='urssaf')return setFlag('urs',ymAdd(k,-1),v);
  if(q==='salaire')return v?ignoreErr('sal|'+k):unIgnore('sal|'+k);
  tSet('fait|'+cle,v?tAuj():null);
}
function tachesMois(k){
  const c={FM:factureMois(),U:urssafLignes(),S:salairesJump()};
  const l=echeances(params(),k,1).map(e=>echeanceTache(e,c));
  for(const t of taches('coche')){const d=tacheLe(t,k);if(d)l.push(perso1(t,k,d));}
  return l.sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
}
function tachesRetard(){// tâches personnelles non cochées des mois passés (12 mois au plus)
  const cur=curYm(),l=[];
  for(const t of taches('coche'))for(let i=12;i>=1;i--){const k=ymAdd(cur,-i),d=tacheLe(t,k);if(d&&!tFait(t.id+'|'+k))l.push(perso1(t,k,d));}
  return l.sort((a,b)=>a.date<b.date?-1:1);
}

// ---------- Tâches de fond ----------
const pointDe=(t,k)=>tMeta()['point|'+t.id+'|'+k];
function pointDu(t){// mois dont le point est à faire : le mois écoulé, ou le mois en cours à partir du 25
  if(t.clos)return null;const cur=curYm(),fini=k=>k>=t.debut&&k<=t.fin&&!pointDe(t,k);
  if(new Date().getDate()>=25&&fini(cur))return cur;const p=ymAdd(cur,-1);return fini(p)?p:null;
}
const aConclure=t=>!t.clos&&curYm()>t.fin;
function tachesAlertes(add){
  const ouvre='<a href="#" onclick="setTab(\'tac\');return false">Ouvrir</a>',auj=tAuj();
  for(const r of tachesRetard())add('neg',`${r.titre} : à faire depuis le ${frDate(r.date)}.`,ouvre);
  for(const t of taches('coche')){const k=curYm(),d=tacheLe(t,k);if(d&&d<=auj&&!tFait(t.id+'|'+k))add(d<auj?'neg':'warn',`${t.titre} : à faire ${d<auj?'depuis le '+frDate(d):"aujourd'hui"}.`,ouvre);}
  for(const t of taches('fond')){const p=pointDu(t);
    if(aConclure(t))add('warn',`« ${t.titre} » est arrivé à son terme : note ta décision.`,ouvre);
    else if(p)add('warn',`« ${t.titre} » : fais le point de ${ymLabel(p)}.`,ouvre);}
}
function tachesNb(){const auj=tAuj();return tachesMois(curYm()).filter(r=>!r.fait&&r.date<=auj).length+tachesRetard().length+taches('fond').filter(t=>aConclure(t)||pointDu(t)).length;}

function chiffresJump(a,b){// ce que les factures et les fiches de paie disent de JUMP entre deux mois
  const ok=k=>k>=a&&k<=b,F=factures().filter(f=>f.emetteur==='jump'&&!f.remplacee&&f.payee&&ok(f.payee.slice(0,7))&&f.ttc),P=mails().filter(m=>m.data.k==='paie'&&ok(m.data.mois)),R=mails().filter(m=>m.data.k==='frais_refus'&&ok(m.date.slice(0,7)));
  const h=f=>f.ht!=null?f.ht:f.ttc/1.2;
  return {n:F.length,ht:sum(F,h),recu:sum(P,m=>m.data.total||0),frais:sum(P,m=>m.data.frais||0),refus:sum(R,m=>m.data.n||0),micro:sum(F,f=>h(f)*(1-tauxCotis(f.payee.slice(0,7))-CFP))};
}
function jumpBloc(t){
  const c=chiffresJump(t.debut,t.fin);if(!c.n&&!c.recu&&!c.refus)return '<p class="mut" style="margin:10px 0 0">Aucune facture payée à JUMP ni fiche de paie sur cette période pour le moment.</p>';
  return `<h3>JUMP en chiffres sur la période</h3><table><tr><td>Factures payées à JUMP (HT)</td><td class="n">${eur(c.ht,2)}</td></tr><tr><td>Versé par JUMP sur ton compte</td><td class="n">${eur(c.recu,2)}</td></tr><tr><td class="mut">dont frais pro remboursés</td><td class="n mut">${eur(c.frais,2)}</td></tr><tr><td>Frais refusés ou à modifier</td><td class="n">${c.refus}</td></tr><tr class="tot"><td>Même HT en micro, après URSSAF</td><td class="n">${eur(c.micro,2)}</td></tr></table>
   <p class="mut" style="font-size:12px;margin:6px 0 0">L'écart n'est pas une perte sèche : une partie peut rester sur ton solde JUMP, et le salariat ouvre des droits que la micro n'a pas. Le montant en micro est avant impôt sur le revenu ; le salaire JUMP est après impôt. Ajoute le solde JUMP dans ton point du mois.</p>`;
}
function fondCarte(t){
  const cur=curYm(),M=ymRange(t.debut,t.fin),n=M.filter(k=>k<=cur).length,du=pointDu(t),pts=Object.keys(tMeta()).filter(k=>k.startsWith('point|'+t.id+'|')).map(k=>k.slice(-7)).sort().reverse(),cible=du||(cur<t.debut?t.debut:cur>t.fin?t.fin:cur);
  const av={plus:0,neutre:0,moins:0};for(const k of pts)av[pointDe(t,k).a]++;
  const etat=t.clos?['Terminé','st-ok']:aConclure(t)?['À conclure','st-warn']:cur<t.debut?['Pas commencé','st-mut']:du?['Point à faire','st-warn']:['En cours','st-wait'];
  return `<div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between;margin-bottom:6px"><h3 style="margin:0">${esc(t.titre)} <span class="pill ${etat[1]}">${etat[0]}</span></h3><span><button data-id="${esc(t.id)}" onclick="formTache(this.dataset.id)">Modifier</button></span></div>
   ${t.note?`<p style="margin:0 0 8px;white-space:pre-line">${esc(t.note)}</p>`:''}
   <div class="mut" style="font-size:12px;margin-bottom:4px">De ${ymLabel(t.debut)} à ${ymLabel(t.fin)} · ${n?`mois ${n} sur ${M.length}`:M.length+' mois prévus'}${pts.length?` · 👍 ${av.plus} · 😐 ${av.neutre} · 👎 ${av.moins}`:''}</div>
   <div class="bar"><i style="width:${n/M.length*100}%;background:var(--acc)"></i></div>
   ${t.clos?`<div class="note" style="margin:12px 0 0;white-space:pre-line"><b>Décision du ${frDate(t.clos.d)}</b>\n${esc(t.clos.x)}</div>`:''}
   ${t.jump?jumpBloc(t):''}
   ${pts.length?`<h3>Mes points</h3>${pts.map(k=>{const p=pointDe(t,k);return `<div class="tpoint"><div><b>${ymLabel(k)}</b> <span class="pill ${TAVIS[p.a][1]}">${TAVIS[p.a][0]}</span>${p.x?`<div style="white-space:pre-line">${esc(p.x)}</div>`:''}</div><button data-id="${esc(t.id)}" data-k="${k}" onclick="formPoint(this.dataset.id,this.dataset.k)">Modifier</button></div>`;}).join('')}`:''}
   <div class="row" style="margin:12px 0 0">${t.clos?`<button data-id="${esc(t.id)}" onclick="rouvrir(this.dataset.id)">Reprendre</button>`:`<button class="${aConclure(t)?'':'primary'}" data-id="${esc(t.id)}" data-k="${cible}" onclick="formPoint(this.dataset.id,this.dataset.k)">${pointDe(t,cible)?'Modifier le point':'Faire le point'} de ${ymLabel(cible)}</button><button class="${aConclure(t)?'primary':''}" data-id="${esc(t.id)}" onclick="formClos(this.dataset.id)">Conclure</button><a class="btn" href="${esc(gcal('Faire le point : '+t.titre,'Dans Budget réel, onglet Tâches.',(cur>t.debut?cur:t.debut)+'-25','FREQ=MONTHLY;COUNT='+Math.max(1,ecartMois(cur>t.debut?cur:t.debut,t.fin)+1)))}" target="_blank" rel="noopener noreferrer">Ajouter à Google Agenda</a>`}</div></div>`;
}

// ---------- Onglet ----------
function ligneTache(r){
  const auj=tAuj(),late=!r.fait&&r.date<auj,t=r.perso,j=t?ecJour(r.date.slice(0,7),Math.min(28,+r.date.slice(8))):'';
  return `<div class="tache ${r.fait?'ok':''}"><label><input type="checkbox" data-k="${esc(r.cle)}" ${r.fait?'checked':''} ${r.preuve?'disabled':''} onchange="cocherTache(this.dataset.k,this.checked)"><span><b>${esc(r.titre)}</b>${r.texte?`<span class="mut td">${esc(r.texte)}</span>`:''}</span></label>
   <span class="tdr">${r.preuve?`<span class="pill st-ok">${esc(r.preuve)}</span>`:`<span class="pill ${r.fait?'st-ok':late?'st-bad':r.date===auj?'st-warn':'st-mut'}">${r.fait?'Fait':(late?'En retard, ':'')+dm(r.date)}</span>`}${t?` <a class="src" href="${esc(gcal(r.titre,r.texte,j,t.freq==='une'?'FREQ=DAILY;COUNT=1':t.freq==='an'?'FREQ=YEARLY':'FREQ=MONTHLY;INTERVAL='+TPAS[t.freq]))}" target="_blank" rel="noopener noreferrer">Agenda</a> <button data-id="${esc(t.id)}" onclick="formTache(this.dataset.id)">Modifier</button>`:''}</span></div>`;
}
function tabTac(){
  const cur=curYm(),k=view.tacM||cur,L=tachesMois(k),R=k===cur?tachesRetard():[],n=L.filter(r=>r.fait).length,F=taches('fond'),act=F.filter(t=>!t.clos),fin=F.filter(t=>t.clos),vis=new Set(L.map(r=>r.perso&&r.perso.id)),autres=taches('coche').filter(t=>!vis.has(t.id));
  const go=i=>`view.tacM='${ymAdd(k,i)}';render()`;
  return `<div class="card"><div class="row" style="justify-content:space-between"><h2 style="margin:0">À cocher : ${ymLabel(k)}</h2><span><button onclick="${go(-1)}" aria-label="Mois précédent">◀</button> ${k!==cur?'<button onclick="view.tacM=\'\';render()">Ce mois-ci</button> ':''}<button onclick="${go(1)}" aria-label="Mois suivant">▶</button></span></div>
   <div class="row"><b>${n} sur ${L.length} faites</b><div class="bar" style="flex:1"><i style="width:${L.length?n/L.length*100:0}%;background:var(--pos)"></i></div></div>
   ${R.length?`<h3 class="neg">En retard des mois précédents</h3>${R.map(ligneTache).join('')}<h3>${ymLabel(k)}</h3>`:''}${L.map(ligneTache).join('')}
   <div class="row" style="margin:12px 0 0"><button class="primary" onclick="formTache('','coche')">Ajouter une tâche à cocher</button></div>
   <p class="mut" style="font-size:12px;margin:8px 0 0">Facture, URSSAF, salaire et frais JUMP, TVA et CFE reviennent tout seuls, et se cochent seuls quand la banque ou un mail le prouve. Leurs jours se règlent en bas de l'onglet Rappels.</p>
   ${autres.length?`<details style="margin-top:8px"><summary>Mes autres tâches, sans échéance ce mois-ci (${autres.length})</summary>${autres.map(t=>`<div class="tache"><span><b>${esc(t.titre)}</b><span class="mut td">${TFREQ[t.freq]}, à partir du ${frDate(t.date)}</span></span><button data-id="${esc(t.id)}" onclick="formTache(this.dataset.id)">Modifier</button></div>`).join('')}</details>`:''}</div>
  <div class="row" style="justify-content:space-between;margin:22px 0 0"><h3 style="margin:0">Tâches de fond</h3><button onclick="formTache('','fond')">Ajouter une tâche de fond</button></div>
  ${act.map(fondCarte).join('')||'<div class="card mut" style="margin-top:14px">Rien en cours. Une tâche de fond dure plusieurs mois : tu notes un point par mois, puis ta décision à la fin. Exemple : tester JUMP pour savoir si ça vaut le coup.</div>'}
  ${fin.length?`<details style="margin-top:14px"><summary>Terminées (${fin.length})</summary>${fin.map(fondCarte).join('')}</details>`:''}`;
}

// ---------- Fenêtres de saisie ----------
const champ=(id,l,v,type,plus)=>`<label class="fld">${l}<input id="${id}" type="${type||'text'}" value="${esc(v==null?'':v)}" ${plus||''}></label>`;
const zone=(id,l,v,plus)=>`<label class="fld">${l}<textarea id="${id}" rows="4" style="font-family:inherit" ${plus||''}>${esc(v||'')}</textarea></label>`;
const val=id=>document.getElementById(id).value.trim();
const tErr=m=>{document.getElementById('aMsg').textContent=m;};
const tPied=(ok,x)=>`<div id="aMsg" class="neg" role="alert"></div><div class="row"><button class="primary" type="submit">${ok}</button><button type="button" onclick="closeBox()">Annuler</button>${x||''}</div></form>`;
function formTache(id,type){
  const t=id?tMeta()['tache|'+id]:{type,date:tAuj(),freq:'mois',debut:curYm(),fin:type==='fond'?ymAdd(curYm(),5):''};if(!t)return;const fond=t.type==='fond';
  openBox(`<form class="card" data-id="${esc(id||'')}" data-type="${t.type}" onsubmit="saveTache(event)"><h2>${id?'Modifier':'Ajouter'} une tâche ${fond?'de fond':'à cocher'}</h2>
   ${champ('tTitre','Titre',t.titre,'text','required maxlength="120"')}${zone('tNote',fond?'Ce que je veux savoir à la fin':'Note (optionnel)',t.note)}
   ${fond?`<div class="grid k2b">${champ('tDebut','Premier mois',t.debut,'month','required')}${champ('tFin','Dernier mois',t.fin,'month','required')}</div><label class="row"><input type="checkbox" id="tJump" ${t.jump?'checked':''}> Afficher mes chiffres JUMP sur cette période</label>`
   :`<div class="grid k2b">${champ('tDate','Première échéance',t.date,'date','required')}<label class="fld">Répétition<select id="tFreq">${Object.keys(TFREQ).map(f=>`<option value="${f}" ${f===t.freq?'selected':''}>${TFREQ[f]}</option>`).join('')}</select></label></div>${champ('tFin','Dernier mois (optionnel)',t.fin,'month')}`}
   ${tPied('Enregistrer',id?`<button type="button" class="neg" data-id="${esc(id)}" onclick="supprTache(this.dataset.id)">Supprimer</button>`:'')}`);
  document.getElementById('tTitre').focus();
}
function saveTache(ev){
  ev.preventDefault();const f=ev.target,id=f.dataset.id||Date.now().toString(36)+Math.random().toString(36).slice(2,5),type=f.dataset.type,t=Object.assign({},tMeta()['tache|'+id],{type,titre:val('tTitre'),note:val('tNote'),fin:val('tFin')});
  const mois=s=>/^\d{4}-(0[1-9]|1[0-2])$/.test(s);if(!t.titre)return tErr('Donne un titre à la tâche.');
  if(type==='fond'){t.debut=val('tDebut');t.jump=document.getElementById('tJump').checked;if(!mois(t.debut)||!mois(t.fin))return tErr('Écris les mois sous la forme AAAA-MM.');if(t.fin<t.debut)return tErr('Le dernier mois doit être après le premier.');}
  else{t.date=val('tDate');t.freq=val('tFreq');if(!/^\d{4}-\d{2}-\d{2}$/.test(t.date))return tErr('Choisis une date.');if(t.fin&&(!mois(t.fin)||t.fin<t.date.slice(0,7)))return tErr('Le dernier mois doit être après la première échéance, sous la forme AAAA-MM.');}
  closeBox();tSet('tache|'+id,t);
}
function supprTache(id){
  const t=tMeta()['tache|'+id];if(!t||!confirm(`Supprimer « ${t.titre} » et tout son historique ?`))return;
  for(const k of Object.keys(DB.meta))if(k==='tache|'+id||k.startsWith('fait|'+id+'|')||k.startsWith('point|'+id+'|'))delete DB.meta[k];
  closeBox();save();render();
}
function formPoint(id,k){
  const t=tMeta()['tache|'+id];if(!t)return;const p=pointDe({id},k)||{a:'neutre',x:''};
  openBox(`<form class="card" data-id="${esc(id)}" data-k="${esc(k)}" onsubmit="savePoint(event)"><h2>${esc(t.titre)} : point de ${ymLabel(k)}</h2>
   <div class="row" role="radiogroup" aria-label="Avis">${Object.keys(TAVIS).map(a=>`<label><input type="radio" name="tAvis" value="${a}" ${p.a===a?'checked':''}> ${TAVIS[a][0]}</label>`).join('')}</div>
   ${zone('pTxt',t.jump?'Ce que je retiens (solde JUMP, temps passé, frais acceptés, problèmes…)':'Ce que je retiens',p.x)}${tPied('Enregistrer')}`);
  document.getElementById('pTxt').focus();
}
function savePoint(ev){ev.preventDefault();const f=ev.target,p={a:f.querySelector('[name=tAvis]:checked').value,x:val('pTxt'),d:tAuj()};closeBox();tSet('point|'+f.dataset.id+'|'+f.dataset.k,p);}
function formClos(id){const t=tMeta()['tache|'+id];if(!t)return;openBox(`<form class="card" data-id="${esc(id)}" onsubmit="saveClos(event)"><h2>Conclure : ${esc(t.titre)}</h2>${zone('cTxt','Ma décision et pourquoi','','required')}${tPied('Conclure')}`);document.getElementById('cTxt').focus();}
function saveClos(ev){ev.preventDefault();const k='tache|'+ev.target.dataset.id,x=val('cTxt');if(!x)return tErr('Note ta décision.');closeBox();tSet(k,Object.assign({},DB.meta[k],{clos:{d:tAuj(),x}}));}
function rouvrir(id){const t=Object.assign({},tMeta()['tache|'+id]);delete t.clos;tSet('tache|'+id,t);}

// ---------- Ma société ----------
const SOC=[['nom','Nom'],['forme','Forme juridique'],['siren','SIREN'],['siret','SIRET du siège'],['ape','Activité exercée (APE)'],['type','Type d\'activité'],['adresse','Adresse'],['immat','Date d\'immatriculation'],['tva','N° TVA']];
const chif=s=>String(s||'').replace(/\D/g,'');
const luhn=s=>[...s].reverse().reduce((a,c,i)=>{let d=+c;if(i%2){d*=2;if(d>9)d-=9;}return a+d;},0)%10===0;
const grp=(s,...n)=>{let i=0;return n.map(x=>s.slice(i,i+=x)).join(' ').trim();};
const socVal=(k,v)=>!v?'':k==='siren'?grp(v,3,3,3):k==='siret'?grp(v,3,3,3,5):k==='immat'?frDate(v):v;
function socErreurs(s){
  const e=[];if(s.siren&&(s.siren.length!==9||!luhn(s.siren)))e.push('SIREN invalide : 9 chiffres attendus, ou une faute de frappe.');
  if(s.siret&&(s.siret.length!==14||!luhn(s.siret)))e.push('SIRET invalide : 14 chiffres attendus, ou une faute de frappe.');
  else if(s.siret&&s.siren&&!s.siret.startsWith(s.siren))e.push('Le SIRET doit commencer par le SIREN.');
  if(s.tva&&s.siren&&/^FR\d{11}$/.test(s.tva)&&s.tva!=='FR'+ecPad((12+3*(+s.siren%97))%97)+s.siren)e.push('Le n° de TVA ne correspond pas au SIREN.');
  else if(s.tva&&!/^FR[0-9A-Z]{2}\d{9}$/.test(s.tva))e.push('N° de TVA invalide : FR suivi de 11 caractères.');
  return e;
}
const socTexte=s=>[[s.nom,s.forme].filter(Boolean).join(', '),s.adresse,s.siren&&'SIREN : '+socVal('siren',s.siren),s.siret&&'SIRET : '+socVal('siret',s.siret),s.ape&&'Code APE : '+s.ape,s.tva&&'N° TVA : '+s.tva].filter(Boolean).join('\n');
function socCarte(){
  const s=tMeta().societe;
  return `<div class="card" style="margin-bottom:14px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Ma société</h2><span>${s?'<button onclick="copie(socTexte(DB.meta.societe),\'Mentions copiées\')">Copier les mentions</button> ':''}<button class="${s?'':'primary'}" onclick="formSoc()">${s?'Modifier':'Renseigner'}</button></span></div>
   ${s?`<dl class="soc">${SOC.filter(([k])=>s[k]).map(([k,l])=>`<div><dt>${l}</dt><dd>${esc(socVal(k,s[k]))}</dd></div>`).join('')}</dl>`:'<p class="mut" style="margin:0">Renseigne ton SIRET, ton adresse et ton n° de TVA pour les retrouver et les copier en un clic.</p>'}</div>`;
}
function formSoc(){const s=tMeta().societe||{};openBox(`<form class="card" onsubmit="saveSoc(event)"><h2>Ma société</h2>${SOC.map(([k,l])=>champ('s_'+k,l,k==='immat'?s[k]:socVal(k,s[k]),k==='immat'?'date':'text',k==='nom'?'required':'')).join('')}${tPied('Enregistrer')}`);}
function saveSoc(ev){
  ev.preventDefault();const s={};for(const [k] of SOC){let v=val('s_'+k);if(k==='siren'||k==='siret')v=chif(v);if(k==='tva')v=v.replace(/[\s.]/g,'').toUpperCase();if(v)s[k]=v;}
  const e=socErreurs(s);if(e.length)return tErr(e.join(' '));closeBox();tSet('societe',s);toast('Fiche société enregistrée');
}
