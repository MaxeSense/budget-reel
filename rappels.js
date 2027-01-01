// ---------- Rappels : factures, URSSAF, JUMP (mails), frais pro, Google Agenda ----------
const MOIS=EC_MOIS,ymLabel=k=>MOIS[+k.slice(5,7)-1]+' '+k.slice(0,4),ymAdd=ecAdd,todayYM=()=>curYm();
function setFlag(map,k,v){DB[map]=DB[map]||{};if(v)DB[map][k]=v;else delete DB[map][k];save();render();}
const vu=k=>!!(DB.errOk&&DB.errOk[k]);
function expectedClients(){// clients ayant payé au moins 3 des 6 derniers mois écoulés
  const cur=todayYM(),rev=CL.filter(x=>x.cat==='Encaissements clients'),cnt={};
  for(let i=1;i<=6;i++){const k=ymAdd(cur,-i);for(const n of new Set(rev.filter(x=>x.date.startsWith(k)).map(x=>x.label)))cnt[n]=(cnt[n]||0)+1;}
  return Object.keys(cnt).filter(n=>cnt[n]>=3);
}
function jumpItems(){
  const lim=view.jump==='all'?'':ymAdd(todayYM(),-3)+'-01';
  return CL.filter(t=>t.group==='pro'&&t.amount<0&&t.date>=lim&&!(DB.sent&&DB.sent[t.id]));
}
// ---------- JUMP : ce que disent les mails ----------
const frJour=iso=>new Date(iso).toLocaleString('fr-FR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Paris'}).replace(',',' à');
function salairesJump(){// un élément par mois où JUMP a écrit
  const o={},g=k=>o[k]=o[k]||{k,rappels:[],paie:null,refus:[]};
  for(const m of mails()){const d=m.data;if(d.k==='salaire'&&d.mois)g(d.mois).rappels.push(m);else if(d.k==='paie'&&d.mois)g(d.mois).paie=m;else if(d.k==='frais_refus')g(m.date.slice(0,7)).refus.push(m);}
  const cur=todayYM(),paieTx=CL.filter(t=>t.cat==='Salaires'&&/JUMP/.test(norm(t.label)));
  return Object.values(o).filter(r=>r.rappels.length||r.paie).sort((a,b)=>a.k<b.k?1:-1).map(r=>{r.rappels.sort((a,b)=>(a.data.at||a.date)<(b.data.at||b.date)?-1:1);r.dernier=r.rappels[r.rappels.length-1];
    r.tx=r.paie?paieTx.find(t=>Math.abs(t.amount-r.paie.data.total)<.01):null;
    r.st=r.paie?'verse':vu('sal|'+r.k)?'coche':r.k>=cur?(r.dernier&&/24h|dernier/.test(r.dernier.data.etape)?'urgent':'afaire'):'zero';return r;});
}
const SST={verse:['Salaire versé','st-ok'],coche:['Saisi (coché par toi)','st-ok'],urgent:['Pas saisi, dernier jour','st-bad'],afaire:['À saisir','st-warn'],zero:['Aucun salaire versé','st-mut']};
function alerts(){
  const A=bankAlerts();if(!CL.length)return A;const p=params(),t=new Date(),cur=todayYM(),prev=ymAdd(cur,-1),day=t.getDate(),recent=n=>new Date(t-n*864e5).toISOString().slice(0,10);
  const add=(lvl,txt,x,cle)=>{if(!cle||!vu(cle))A.push({lvl,txt,x:x||'',cle});};
  const FM=factureMois(),f=k=>FM.find(r=>r.k===k);
  const S=salairesJump()[0];if(S&&S.k===cur&&(S.st==='urgent'||S.st==='afaire'))add(S.st==='urgent'?'neg':'warn',S.st==='urgent'?`Salaire JUMP de ${ymLabel(S.k)} pas saisi selon le mail du ${frJour(S.dernier.data.at||S.dernier.date)}. Date limite : ${frDate(ecJour(S.k,31))} à 23 h 59.`:`Salaire JUMP de ${ymLabel(S.k)} à saisir avant le ${frDate(ecJour(S.k,31))}.`,mailLink(S.dernier.url),'sal|'+S.k);
  for(const m of mails()){const d=m.data;if(m.date<recent(45))continue;
    if(d.k==='rejet')add('neg',`Prélèvement refusé : ${eur(d.montant,2)} pour ${/finances publiques/i.test(d.creancier||'')?'les impôts (DGFIP)':d.creancier||'un créancier'}, faute de fonds sur Qonto.`,mailLink(m.url),'mail|'+m.id);
    if(d.k==='frais_refus')add('warn',`${d.n} frais refusé${d.n>1?'s':''} ou à modifier chez JUMP, mail du ${dm(m.date)}${d.total?' ('+eur(d.total,2)+')':''} : à corriger dans ton espace.`,mailLink(m.url),'mail|'+m.id);
    if(d.k==='kenko'&&d.echeance&&d.echeance>=recent(0))add('warn',`Dispense de mutuelle JUMP (Kenko) à renouveler avant le ${frDate(d.echeance)}.`,mailLink(m.url),'mail|'+m.id);
    if(d.k==='urssaf_rappel'&&d.mois===prev&&DB.urs&&DB.urs[prev]&&m.date>=recent(10))add('warn',`Tu as coché la déclaration URSSAF de ${ymLabel(prev)}, mais l'URSSAF t'a envoyé un rappel le ${dm(m.date)} : vérifie qu'elle est bien enregistrée.`,mailLink(m.url),'mail|'+m.id);}
  const tva=tvaLignes().find(r=>!r.t);if(tva)add('neg','Acompte de TVA de décembre : '+tva.msg,'','tva|'+cur.slice(0,4));
  const c=f(cur),pr=f(prev);
  if(c&&c.st==='manque')add('neg',`Aucune facture trouvée pour ${ymLabel(cur)} (alerte à partir du ${p.invDay}).`);
  if(pr&&pr.st==='manque')add('neg',`Aucune facture trouvée pour ${ymLabel(prev)}.`);
  const due=daysIn(cur)-day;
  if(!(DB.urs&&DB.urs[prev])&&due<=7)add('neg',`Déclaration URSSAF du CA de ${ymLabel(prev)} à faire avant la fin du mois (${due?'encore '+due+' jour'+(due>1?'s':''):'dernier jour'}).`);
  const nj=jumpItems().filter(x=>x.date.startsWith(prev)).length;
  if(nj&&day>=p.jumpDay&&!tFait('frais|'+cur))add('warn',`${nj} frais pro de ${ymLabel(prev)} à envoyer à JUMP.`);
  const md=maxDate();if(md&&(t-new Date(md))/864e5>10)add('warn',`Données bancaires arrêtées au ${frDate(md)} : récupère tes dernières opérations (« Banques » ou import de fichiers) pour des alertes fiables.`);
  if(gLink&&gLink.last_sync&&(t-new Date(gLink.last_sync))/864e5>3)add('warn',`Gmail et Google Agenda n'ont pas été synchronisés depuis le ${frJour(gLink.last_sync)}.`);
  tachesAlertes(add);
  return A;
}
const alertList=A=>A.map(a=>`<div class="alerte"><span>${a.lvl==='neg'?'🔴':'🟠'} ${esc(a.txt)} ${a.x||''}</span>${a.cle?`<button data-k="${esc(a.cle)}" onclick="ignoreErr(this.dataset.k)">C'est fait</button>`:''}</div>`).join('');
function alertsHtml(){const A=alerts();if(!A.length)return '';
  return `<div class="card" style="margin-top:14px;border-left:5px solid var(--neg)"><h2>À faire</h2>${alertList(A)}<a href="#" onclick="setTab('rap');return false">Ouvrir les rappels</a></div>`;}

// ---------- Frais à transmettre ----------
function jumpText(items){const by={};for(const t of items)(by[t.date.slice(0,7)]=by[t.date.slice(0,7)]||[]).push(t);
  return Object.keys(by).sort().map(k=>ymLabel(k)+'\n'+by[k].sort((a,b)=>a.date<b.date?-1:1).map(t=>`- ${t.date} · ${t.label} · ${(-t.amount).toFixed(2).replace('.',',')} € TTC${t.tva?' (TVA '+Math.abs(t.tva).toFixed(2).replace('.',',')+' €)':''}`).join('\n')).join('\n\n');}
async function copie(s,ok){try{await navigator.clipboard.writeText(s);toast(ok);}catch(e){prompt('Copie ce texte :',s);}}
function copyJump(){const it=jumpItems();return copie('Frais professionnels à transmettre\n\n'+jumpText(it),'Liste copiée ('+it.length+' frais)');}
function jumpCSV(){const it=jumpItems().sort((a,b)=>a.date<b.date?-1:1);
  download('frais-pro-jump.csv','\uFEFFdate;fournisseur;categorie;ttc;tva;justificatif\n'+it.map(t=>[t.date,'"'+t.label.replace(/"/g,'""')+'"',t.cat,String(-t.amount).replace('.',','),String(Math.abs(t.tva)).replace('.',','),t.src==='qonto'?(t.just?'oui':'manquant'):'à fournir'].join(';')).join('\n'),'text/csv');}
function markAllSent(){for(const t of jumpItems())DB.sent[t.id]=true;save();render();}

// ---------- Google Agenda et Gmail ----------
function gcal(titre,texte,date,regle){// ouvre Google Agenda avec le rappel déjà rempli
  const j=date.replace(/-/g,''),n=new Date(Date.parse(date)+864e5).toISOString().slice(0,10).replace(/-/g,'');
  return 'https://calendar.google.com/calendar/render?'+new URLSearchParams({action:'TEMPLATE',text:titre,details:texte,dates:j+'/'+n,recur:'RRULE:'+regle});
}
function gcalListe(){
  const p=params(),auj=new Date().toISOString().slice(0,10),E=echeances(p,todayYM(),16),next=pre=>E.find(e=>e.cle.startsWith(pre+'|')&&e.date>=auj),M=d=>'FREQ=MONTHLY;BYMONTHDAY='+Math.min(28,d);
  const L=[['facture','Facturer le mois','Envoyer la facture du mois au client.',M(p.invDay),'chaque mois le '+p.invDay],['urssaf','URSSAF : déclarer le CA du mois précédent','Montant HT encaissé. Avant le dernier jour du mois, même si le CA est nul.',M(p.ursDay),'chaque mois le '+p.ursDay],['salaire','JUMP : saisir mon salaire','Avant le dernier jour du mois à 23 h 59, sinon JUMP valide 0 €.',M(p.salDay),'chaque mois le '+p.salDay],['frais','JUMP : envoyer les frais pro','Liste prête dans Budget réel, onglet Rappels.',M(p.jumpDay),'chaque mois le '+p.jumpDay]];
  if(p.tvaFreq)L.push(['tva','TVA : déclaration CA3','Date limite entre le 15 et le 24 : voir impots.gouv.fr.',(p.tvaFreq===3?'FREQ=MONTHLY;INTERVAL=3':'FREQ=MONTHLY')+';BYMONTHDAY='+Math.min(14,p.tvaDay),(p.tvaFreq===3?'chaque trimestre':'chaque mois')+' le '+Math.min(14,p.tvaDay)],['ca12','TVA : dernière déclaration annuelle (CA12) de 2026','Date limite : 4 mai 2027.','FREQ=DAILY;COUNT=1','le 27/04/2027']);
  L.push(['cfe','CFE : payer la cotisation foncière','Date limite habituelle : 15 décembre.','FREQ=YEARLY','chaque année le 10 décembre']);
  return L.map(([k,t,d,r,q])=>{const e=next(k);return e?`<tr><td><b>${t}</b><div class="mut" style="font-size:12px">${q}</div></td><td>${frDate(e.date)}</td><td><a class="btn" href="${esc(gcal(t,d,e.date,r))}" target="_blank" rel="noopener noreferrer">Ajouter</a></td></tr>`:'';}).join('');
}
async function googleCle(b){
  if(gLink&&!confirm('Créer une nouvelle clé ? L\'ancien script Google cessera de fonctionner : il faudra coller le nouveau.'))return;
  await busy(b,'Création…',async()=>{const [r,t]=await Promise.all([docCall({action:'cle'}),fetch('script-google.txt',{cache:'no-cache'}).then(x=>{if(!x.ok)throw new Error('script introuvable');return x.text();})]);
    const code=t.replace('__ADRESSE__',SB_URL+'/functions/v1/documents').replace('__CLE__',r.cle);await loadDocs();render();
    openBox(`<h2>Relier Gmail et Google Agenda</h2><ol style="padding-left:20px;line-height:1.8"><li><button class="primary" id="cpScript">Copier le script</button></li><li>Ouvre <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener noreferrer">un nouveau projet Google Apps Script</a> avec le compte Google de ta boîte Gmail.</li><li>Efface ce qui s'y trouve, colle le script, puis enregistre (Cmd + S).</li><li>Choisis la fonction <b>installer</b> en haut, clique sur <b>Exécuter</b>, puis accepte les autorisations. Google affiche « application non validée » car c'est ton propre script : Paramètres avancés → Accéder au projet.</li></ol>
     <p class="mut" style="font-size:12px">Google ne propose qu'une autorisation large pour Gmail. Le script ne fait que lire : il n'envoie, ne modifie et ne supprime aucun mail. Il ne transmet que les mails de JUMP, Kenko, URSSAF, impôts et Qonto, et ceux que tu envoies avec une facture. Leur texte n'est pas conservé, seulement les montants et les dates. La clé n'est affichée qu'une fois : ne partage pas ce script.</p>
     <textarea readonly rows="6" style="width:100%;font:12px ui-monospace,Menlo,monospace" aria-label="Script Google">${esc(code)}</textarea><p><button onclick="closeBox()">Fermer</button></p>`);
    document.getElementById('cpScript').onclick=()=>copie(code,'Script copié');});
}
async function googleStop(b){if(!confirm('Couper la liaison avec Google ? Les mails déjà lus restent dans l\'app.'))return;await busy(b,'Arrêt…',async()=>{await docCall({action:'cle_off'});await loadDocs();render();toast('Liaison coupée. Supprime aussi le script sur script.google.com.');});}

// ---------- Onglet ----------
function tabRap(){
  const p=params(),cur=todayYM(),FM=factureMois().reverse(),exp=expectedClients(),jl=jumpItems().sort((a,b)=>a.date<b.date?1:-1),A=alerts(),SJ=salairesJump();
  const yrs=[...new Set(FM.map(r=>r.k.slice(0,4)))],y=view.rapY&&(view.rapY==='all'||yrs.includes(view.rapY))?view.rapY:yrs[0],R=FM.filter(r=>y==='all'||r.k.startsWith(y)),U=urssafLignes(),uBy=Object.fromEntries(U.rows.map(r=>[r.k,r]));
  const nsel=(k,l,v,opts)=>`<label style="display:flex;flex-direction:column;font-size:12px;color:var(--mut);gap:3px">${l}<select onchange="setParam('${k}',this.value)">${opts.map(o=>`<option value="${o[0]}" ${+v===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></label>`;
  const nonEnv=k=>CL.filter(t=>t.group==='pro'&&t.amount<0&&t.date.startsWith(k)&&!(DB.sent&&DB.sent[t.id]));
  return `${docsErr?`<div class="note neg">Factures et mails non chargés : ${esc(docsErr)} <button onclick="initDocs()">Réessayer</button></div>`:''}${A.length?`<div class="card" style="border-left:5px solid var(--neg)"><h2>Alertes en cours</h2>${alertList(A)}</div>`:'<div class="card" style="border-left:5px solid var(--pos)">✅ Aucune alerte en cours.</div>'}
  <div class="card" style="margin-top:14px"><h2>JUMP : salaire et frais, d'après tes mails</h2>
   ${SJ.length?`<div class="scroll"><table class="preuve"><tr><th>Mois</th><th>Salaire</th><th>Preuve</th><th class="n">Versé en tout</th><th class="n">dont frais pro remboursés</th><th>Frais pro à vérifier</th></tr>${SJ.map(r=>{const d=r.paie&&r.paie.data,ne=nonEnv(r.k);return `<tr><td><b>${ymLabel(r.k)}</b></td><td><span class="pill ${SST[r.st][1]}">${SST[r.st][0]}</span>${r.k===cur&&(r.st==='urgent'||r.st==='afaire')?` <button data-k="sal|${r.k}" onclick="ignoreErr(this.dataset.k)">C'est saisi</button>`:r.st==='coche'?` <button data-k="sal|${r.k}" onclick="unIgnore(this.dataset.k)">Annuler</button>`:''}</td><td>${r.paie?mailLink(r.paie.url,'Fiche de paie'):r.dernier?mailLink(r.dernier.url,'Rappel du '+dm(r.dernier.date)):''} ${r.tx?relLink(r.tx):''}</td><td class="n">${d?eur(d.total,2):r.st==='zero'?eur(0,2):'–'}</td><td class="n">${d?eur(d.frais,2):'–'}</td><td>${r.refus.map(m=>`<div>${m.data.n} refusé${m.data.n>1?'s':''} ou à modifier${m.data.total?' ('+eur(m.data.total,2)+')':''} ${mailLink(m.url,dm(m.date))}${(m.data.l||[]).length?`<details><summary class="mut">Voir lesquels</summary>${m.data.l.map(x=>`<div class="mut">${esc(x.l)} · ${eur(x.v,2)} · ${x.st==='refuse'?'refusé':'à modifier'}</div>`).join('')}</details>`:''}</div>`).join('')}${ne.length?`<div>${ne.length} dépense${ne.length>1?'s':''} pro en banque pas cochée${ne.length>1?'s':''} « envoyée${ne.length>1?'s':''} » (${eur(sum(ne,t=>-t.amount),2)})</div>`:'<div class="mut">Tout est coché</div>'}</td></tr>`;}).join('')}</table></div>
   <p class="mut" style="font-size:12px;margin:8px 0 0">JUMP n'envoie pas de mail quand tu saisis ton salaire : la preuve arrive avec la fiche de paie. JUMP n'indique pas non plus la liste des frais acceptés : l'app signale les refus et les dépenses pro de ta banque que tu n'as pas encore cochées comme envoyées.</p>`:'<p class="mut" style="margin:0">Aucun mail JUMP lu pour le moment. Relie Gmail en bas de cette page.</p>'}</div>
  <div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Facturation et URSSAF, mois par mois</h2><select onchange="view.rapY=this.value;render()" aria-label="Exercice">${yrs.map(v=>`<option ${v===y?'selected':''}>${v}</option>`).join('')}<option value="all" ${y==='all'?'selected':''}>Tous les exercices</option></select></div>
   <p class="mut" style="font-size:12px;margin:0 0 8px">Une facture est rangée dans le mois <b>travaillé</b>, pas dans le mois où elle est payée. Une même facture peut couvrir plusieurs mois.</p>
   <div class="scroll"><table class="preuve"><tr><th>Mois travaillé</th><th>Statut</th><th>Facture et preuves</th><th>Déclaration URSSAF de ce mois</th></tr>${R.map(r=>{const u=uBy[r.k],done=!!(DB.urs&&DB.urs[r.k]),l=ymAdd(r.k,1),late=!u&&!done&&l<cur&&r.k>U.dernier;return `<tr><td><b>${ymLabel(r.k)}</b></td><td><span class="pill ${FST[r.st][1]}">${FST[r.st][0]}</span>${r.st==='manque'||r.st==='attente'?`<div style="margin-top:4px"><button data-k="${r.k}" onclick="setFlag('inv',this.dataset.k,true)">Facture envoyée</button> <button data-k="${r.k}" onclick="setFlag('inv',this.dataset.k,'off')">Pas de mission</button></div>`:r.st==='off'||r.st==='coche'?`<div style="margin-top:4px"><button data-k="${r.k}" onclick="setFlag('inv',this.dataset.k,false)">Annuler</button></div>`:''}</td><td>${r.l.map(factureLigne).join('')||'<span class="mut">–</span>'}</td>
     <td>${u?`${eur(u.paye,2)} ${u.tx.map(t=>relLink(t)).join(' ')}`:r.k===cur?'<span class="mut">À faire en '+ymLabel(l)+'</span>':`<label><input type="checkbox" data-k="${r.k}" ${done?'checked':''} onchange="setFlag('urs',this.dataset.k,this.checked)"> Déclaré</label> <span class="${late?'neg':'mut'}" style="font-size:12px">${late?'aucun prélèvement trouvé':'avant le '+frDate(ecJour(l,31))}</span>`}</td></tr>`;}).join('')}</table></div>
   ${exp.length?`<p class="mut" style="font-size:12px;margin:8px 0 0">Clients réguliers : ${exp.map(esc).join(', ')}.</p>`:''}</div>
  <div class="card" style="margin-top:14px"><h2>Frais pro à envoyer à JUMP</h2>
   <div class="row"><select onchange="view.jump=this.value;render()"><option value="3m" ${view.jump!=='all'?'selected':''}>3 derniers mois</option><option value="all" ${view.jump==='all'?'selected':''}>Tout l'historique</option></select>
   <button onclick="copyJump()">Copier la liste</button><button onclick="jumpCSV()">Télécharger (CSV)</button><button onclick="markAllSent()">Tout marquer comme envoyé</button><span class="mut">${jl.length} frais · ${eur(sum(jl,t=>-t.amount))} TTC</span></div>
   <div class="scroll"><table><tr><th>Envoyé</th><th>Date</th><th>Fournisseur</th><th>Catégorie</th><th class="n">TTC</th><th class="n">TVA</th><th>Justificatif</th></tr>`+
   jl.slice(0,300).map(t=>`<tr><td><input type="checkbox" data-k="${esc(t.id)}" onchange="setFlag('sent',this.dataset.k,this.checked)"></td><td>${t.date}</td><td>${esc(t.label)}</td><td class="mut">${esc(t.cat)}</td><td class="n">${eur(-t.amount,2)}</td><td class="n mut">${t.tva?eur(Math.abs(t.tva),2):''}</td><td>${t.src==='qonto'?(t.just?'📎':'<span class="neg">manquant</span>'):'<span class="mut">à fournir</span>'}</td></tr>`).join('')+`</table></div>
   <p class="mut" style="font-size:12px;margin:8px 0 0">Liste = achats classés « pro » non cochés. Un achat perso classé pro par erreur se corrige dans Transactions.</p></div>
  <div class="card" style="margin-top:14px" id="google"><h2>Google Agenda et Gmail</h2>
   <div class="row" style="gap:16px">${inp('invDay','Facturer le (jour du mois)',p.invDay)}${inp('ursDay','Déclarer URSSAF le',p.ursDay)}${inp('salDay','Saisir le salaire JUMP le',p.salDay)}${inp('jumpDay','Frais JUMP le',p.jumpDay)}${nsel('tvaFreq','Déclaration TVA',p.tvaFreq,[[0,'Aucun rappel'],[1,'Mensuelle'],[3,'Trimestrielle']])}${p.tvaFreq?inp('tvaDay','TVA le',p.tvaDay,p.tvaDay>14?'rappel avancé au 14 : la date limite tombe entre le 15 et le 24':''):''}</div>
   <div class="grid k2"><div><h3>Automatique : tout se met à jour seul</h3><p>${gLink?(gLink.last_sync?`<span class="pos">● Relié.</span> Dernière synchronisation : ${frJour(gLink.last_sync)} · ${gLink.last_count||0} mails lus.`:'<span class="mut">Clé créée, en attente de la première synchronisation du script.</span>')+(gLink.last_error?` <span class="neg">${esc(gLink.last_error)}</span>`:''):'Un petit script dans ton compte Google lit chaque jour tes mails JUMP, URSSAF, impôts et Qonto, et tient à jour un agenda « Budget réel ». À installer une fois, environ 3 minutes.'}</p>
     <div class="row"><button class="primary" onclick="googleCle(this)">${gLink?'Recréer le script':'Relier Gmail et Google Agenda'}</button>${gLink?'<button onclick="googleStop(this)">Couper la liaison</button>':''}</div></div>
    <div><h3>À la main : un clic par rappel</h3><table><tr><th>Rappel</th><th>Prochaine date</th><th></th></tr>${gcalListe()}</table><p class="mut" style="font-size:12px">Chaque bouton ouvre Google Agenda avec le rappel déjà rempli et répété : il reste à cliquer sur « Enregistrer ». Inutile si tu utilises l'automatique.</p></div></div></div>`;
}
