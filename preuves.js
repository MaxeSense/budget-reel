// ---------- Preuves : factures et mails (table « documents »), liens vers les relevés, déclarations comparées aux factures ----------
let DOCS=[],docsErr='',gLink=null;
async function loadDocs(){
  const [d,g]=await Promise.all([fetchTable('documents','id,kind,date,data,url',['date','id']),sync.client.from('google_link').select('created_at,last_sync,last_count,last_error').abortSignal(limit())]);
  if(g.error)throw g.error;DOCS=d;gLink=g.data[0]||null;docsErr='';
}
async function initDocs(){try{await loadDocs();}catch(e){docsErr=explain(e);}render();}
async function saveDoc(id,patch){// modifie quelques champs d'une facture
  const d=DOCS.find(x=>x.id===id);if(!d)return;const old=d.data;d.data=Object.assign({},old,patch);render();
  const {error}=await sync.client.from('documents').update({data:d.data,updated_at:new Date().toISOString()}).eq('id',id).abortSignal(limit());
  if(error){d.data=old;render();toast('Non enregistré : '+explain(error));}
}
const mails=()=>DOCS.filter(d=>d.kind==='mail');
const mailLink=(url,txt)=>/^https:\/\/mail\.google\.com\//.test(url||'')?`<a class="src" href="${esc(url)}" target="_blank" rel="noopener noreferrer">✉ ${esc(txt||'Mail')}</a>`:'';
const dm=d=>d.slice(8,10)+'/'+d.slice(5,7)+'/'+d.slice(2,4);

// ---------- Lien vers la ligne du relevé ----------
const BANQUE={qonto:'Qonto',ca:'Crédit Agricole'};
function relLink(t,txt){return `<a class="src" href="#releve/${t.src}/${t.date.slice(0,7)}/${encodeURIComponent(t.id).replace(/'/g,'%27')}" title="Voir cette opération dans le relevé ${BANQUE[t.src]} de ${ymLabel(t.date)}">🏦 ${esc(txt||BANQUE[t.src]+' '+dm(t.date))}</a>`;}
function soldeFin(src,d){// solde du compte à la fin du jour d : solde connu, moins tout ce qui est venu après
  const b=(DB.meta||{})[src==='qonto'?'qBal':'caBal'];if(!b||d>b.date)return null;
  return b.bal-sum(CL.filter(t=>t.src===src&&t.date>d&&t.date<=b.date),t=>t.amount);
}
function openReleve(src,ym,id){
  const L=CL.filter(t=>t.src===src&&t.date.startsWith(ym)).sort((a,b)=>a.date<b.date?-1:a.date>b.date?1:0);
  const veille=new Date(Date.parse(ym+'-01T00:00:00Z')-864e5).toISOString().slice(0,10);
  const b=(DB.meta||{})[src==='qonto'?'qBal':'caBal'],fin=ecJour(ym,31),s0=soldeFin(src,veille),s1=soldeFin(src,b&&fin>b.date?b.date:fin);
  const cible=L.find(t=>t.id===id),go=n=>`location.hash='releve/${src}/${ymAdd(ym,n)}'`;
  openBox(`<div class="row" style="justify-content:space-between"><h2 style="margin:0">Relevé ${BANQUE[src]} · ${ymLabel(ym)}</h2><span><button onclick="${go(-1)}" aria-label="Mois précédent">◀</button> <button onclick="${go(1)}" aria-label="Mois suivant">▶</button></span></div>
   ${cible?`<div class="note"><b>${frDate(cible.date)} · ${esc(cible.label)} · ${eur(cible.amount,2)}</b><br><span class="mut">Libellé exact de la banque : ${esc((cible.detail||cible.label).trim().slice(0,260))}</span></div>`:''}
   <div class="scroll" id="relScroll" style="max-height:48vh"><table class="releve"><tr><th>Date</th><th>Libellé</th><th class="n">Débit</th><th class="n">Crédit</th><th class="n">Solde du jour</th></tr>
    <tr class="mut"><td>${frDate(veille)}</td><td>Ancien solde</td><td></td><td></td><td class="n">${s0==null?'–':eur(s0,2)}</td></tr>
    ${L.map((t,i)=>{const last=!L[i+1]||L[i+1].date!==t.date,s=last?soldeFin(src,t.date):null;return `<tr ${t.id===id?'id="relCible" class="cible"':''}><td>${dm(t.date)}</td><td>${esc(t.label)}${t.pending?' <span class="mut">(en cours)</span>':''}<div class="mut" style="font-size:11px">${esc(t.cat)}</div></td><td class="n">${t.amount<0?eur(-t.amount,2):''}</td><td class="n">${t.amount>0?eur(t.amount,2):''}</td><td class="n mut">${s==null?'':eur(s,2)}</td></tr>`;}).join('')||'<tr><td colspan="5" class="mut">Aucune opération ce mois-ci.</td></tr>'}
    <tr class="tot"><td></td><td>Total et nouveau solde</td><td class="n">${eur(-sum(L.filter(t=>t.amount<0),t=>t.amount),2)}</td><td class="n">${eur(sum(L.filter(t=>t.amount>0),t=>t.amount),2)}</td><td class="n">${s1==null?'–':eur(s1,2)}</td></tr></table></div>
   <p class="mut" style="font-size:12px">Opérations transmises par la banque, dans l'ordre du relevé. Compare le nouveau solde avec ton relevé officiel : il doit être identique.</p><div id="aMsg" class="neg" role="alert"></div>
   <div class="row">${src==='qonto'?`<button class="primary" onclick="relevePdf('${ym}',this)">Relevé officiel Qonto (PDF)</button><a class="btn" href="https://app.qonto.com/" target="_blank" rel="noopener noreferrer">Ouvrir Qonto</a>`:'<a class="btn" href="https://www.credit-agricole.fr/" target="_blank" rel="noopener noreferrer">Ouvrir le Crédit Agricole</a>'}<button onclick="closeReleve()">Fermer</button></div>`);
  const box=document.getElementById('relScroll'),c=document.getElementById('relCible');if(c)box.scrollTop=c.offsetTop-box.clientHeight/2;
}
function closeReleve(){closeBox();if(location.hash.startsWith('#releve/'))history.replaceState(null,'',location.pathname+location.search);}
function hashOpen(){
  if(!sync.ready||!DB.tx.length)return;const m=/^#releve\/(qonto|ca)\/(\d{4}-\d{2})(?:\/(.+))?$/.exec(location.hash);if(!m)return;
  let id='';try{id=decodeURIComponent(m[3]||'');}catch(e){}openReleve(m[1],m[2],id);
}
window.addEventListener('hashchange',hashOpen);
async function docCall(body){// fonction « documents » de Supabase
  const {data}=await sync.client.auth.getSession(),tok=data.session&&data.session.access_token;if(!tok)throw new Error('session');
  const r=await fetch(SB_URL+'/functions/v1/documents',{method:'POST',headers:{'Content-Type':'application/json',apikey:SB_KEY,Authorization:'Bearer '+tok},body:JSON.stringify(body),signal:AbortSignal.timeout(60000)});
  const b=await r.json().catch(()=>null);if(!r.ok||!b)throw new Error((b&&b.error)||'erreur '+r.status);return b;
}
async function relevePdf(ym,b){
  const w=window.open('','_blank');if(w)w.opener=null;// ouvert tout de suite, sinon le navigateur bloque la fenêtre
  await busy(b,'Recherche…',async()=>{try{const r=await docCall({action:'releve',mois:ym}),u=new URL(r.url);if(u.protocol!=='https:')throw new Error('adresse inattendue');if(w)w.location.replace(u.href);else location.href=u.href;}catch(e){if(w)w.close();throw e;}});
}

// ---------- Factures : par mois de prestation ----------
const alnum=s=>norm(s).replace(/[^A-Z0-9]/g,'');
function factures(){// documents + encaissements qui n'ont pas encore de facture connue
  const rev=CL.filter(t=>t.cat==='Encaissements clients'),pris=new Set(),out=[];
  for(const d of DOCS){if(d.kind!=='facture')continue;const f=Object.assign({id:d.id,date:d.date,url:d.url},d.data),n=alnum(f.num);
    f.mois=Array.isArray(f.mois)?f.mois:[];f.tx=n.length>5?rev.find(t=>!pris.has(t.id)&&alnum(t.detail).includes(n)):null;if(f.tx)pris.add(f.tx.id);
    f.paye=f.tx?f.tx.date:f.payee||null;out.push(f);}
  for(const t of rev){if(pris.has(t.id))continue;const m=/F-?[A-Z]*-?\d{4}(?:-\d{2,3})?/.exec(norm(t.detail||''));
    out.push({id:null,num:m?m[0]:'',date:t.date,emetteur:'micro',client:t.label,ttc:t.amount,ht:Math.abs(t.tva)>.005?t.ht:null,mois:[ymAdd(t.date,-1)],estime:true,tx:t,paye:t.date,url:''});}
  return out;
}
const ACT0='2024-09';// premier mois d'activité affiché, ajusté au premier encaissement
function moisActivite(){const F=factures().flatMap(f=>f.mois).sort();return ymRange(F[0]||ACT0,curYm());}
function factureMois(){// un élément par mois : ses factures et son état
  const F=factures(),cur=curYm(),day=new Date().getDate(),p=params();
  return moisActivite().map(k=>{
    const l=F.filter(f=>f.mois.includes(k)),actives=l.filter(f=>!f.remplacee),flag=(DB.inv||{})[k];
    let st=actives.some(f=>f.paye)?'payee':actives.length?'envoyee':flag==='off'?'off':flag?'coche':k===cur&&day<p.invDay?'attente':'manque';
    return {k,l,st};
  });
}
const FST={payee:['Payée','st-ok'],envoyee:['Envoyée, pas encore payée','st-wait'],coche:['Envoyée (coché)','st-wait'],off:['Pas de mission','st-mut'],attente:['À faire ce mois-ci','st-mut'],manque:['Aucune facture trouvée','st-warn']};
function factureLigne(f){
  const qui=f.emetteur==='jump'?'JUMP':'Micro';
  return `<div class="fact ${f.remplacee?'mut':''}"><b>${esc(f.num||'Facture sans numéro lisible')}</b> <span class="tag2">${qui}</span> ${esc(f.client||'')}${f.jours?' · '+String(f.jours).replace('.',',')+' j':''}${f.ttc?' · '+eur(f.ttc,2)+' TTC':''}${f.ht?' ('+eur(f.ht,2)+' HT)':''}
   ${f.mois.length>1?`<span class="mut">· couvre ${f.mois.map(ymLabel).join(' + ')}</span>`:''}${f.remplacee?` <span class="mut">· remplacée par ${esc(f.remplacee)}</span>`:''}${f.note?`<div class="mut" style="font-size:12px">${esc(f.note)}</div>`:''}
   <div>${mailLink(f.url,'Envoyée le '+dm(f.date))} ${f.tx?relLink(f.tx,'Payée sur Qonto le '+dm(f.tx.date)):f.payee?(mailLink(f.urlPaye,'Payée à JUMP le '+dm(f.payee))||'<span class="pos">Payée le '+dm(f.payee)+'</span>'):f.remplacee?'':'<span class="mut">Paiement pas encore reçu</span>'}
   ${f.id&&!f.remplacee?`<details class="mut" style="font-size:12px"><summary>Changer le mois</summary><input type="month" value="${esc(f.mois[0]||'')}" data-id="${esc(f.id)}" onchange="if(this.value)saveDoc(this.dataset.id,{mois:[this.value]})" aria-label="Mois travaillé"></details>`:''}
   ${f.estime?'<span class="mut" style="font-size:12px">Mois estimé : celui d\'avant le paiement, faute de mail.</span>':''}</div></div>`;
}

// ---------- Taux officiels et montants réellement déclarés ----------
// Cotisations des professions libérales non réglementées (BNC), hors formation (0,2 %). L'ACRE divise les cotisations par deux.
function tauxCotis(k){const b=k<'2024-07'?.211:k<'2025-01'?.231:k<'2026-01'?.246:.256;const fin=String((DB.params||{}).acreFin||202506);return k.replace('-','')<=fin?Math.round(b*500)/1000:b;}
const CFP=.002;
const prelevement=(base,tx)=>Math.round(base*tx)+Math.round(base*CFP);
const MOIS3={JAN:1,FEV:2,MAR:3,AVR:4,MAI:5,JUI:0,AOU:8,SEP:9,OCT:10,NOV:11,DEC:12};
function periodeUrssaf(t){// la banque transmet le mois déclaré : « SEPT26… » = septembre 2026
  const m=/\b(JANV?|FEVR?|MARS?|AVRI?L?|MAI|JUIN|JUIL|AOUT?|SEPT?|OCTO?|NOVE?|DECE?)\s?(\d{2})\d{6,}/.exec(norm(t.detail||''));if(!m)return null;
  const n=m[1]==='JUIN'?6:m[1]==='JUIL'?7:MOIS3[m[1].slice(0,3)];return '20'+m[2]+'-'+ecPad(n);
}
function candidats(){// montants HT et TTC de chaque facture, pour retrouver ce qui a été déclaré
  return factures().filter(f=>f.ttc).map(f=>{const sur=f.ht!=null,ht=sur?f.ht:Math.round(f.ttc/1.2*100)/100;return {f,ttc:f.ttc,ht,htSur:sur,mois:f.mois[f.mois.length-1]||f.date.slice(0,7)};});
}
const ecartMois=(a,b)=>(+b.slice(0,4)-+a.slice(0,4))*12+(+b.slice(5,7)-+a.slice(5,7));
function origine(paye,k,C){// quelle(s) facture(s) donnent exactement ce prélèvement ?
  const tx=tauxCotis(k),ok=v=>Math.abs(prelevement(v,tx)-paye)<=1,près=C.filter(c=>Math.abs(ecartMois(k,c.mois))<=2||(c.f.paye&&Math.abs(ecartMois(k,c.f.paye))<=1)).sort((a,b)=>Math.abs(ecartMois(k,a.mois))-Math.abs(ecartMois(k,b.mois)));
  for(const c of près){if(ok(c.ttc))return {mode:'ttc',l:[c],base:c.ttc,ht:c.ht};if(ok(c.ht))return {mode:'ht',l:[c],base:c.ht,ht:c.ht};}
  for(const mode of ['ht','ttc'])for(let i=0;i<près.length;i++)for(let j=i+1;j<près.length;j++){const a=près[i],b=près[j];if(a.f.remplacee||b.f.remplacee||!a.f.paye||!b.f.paye||a.f.paye.slice(0,7)!==b.f.paye.slice(0,7))continue;if(ok(a[mode]+b[mode]))return {mode,l:[a,b],base:a[mode]+b[mode],ht:a.ht+b.ht};}
  return {mode:null,l:[],base:Math.round(paye/(tx+CFP)),ht:null};
}
const cleF=c=>c.f.id||(c.f.tx?c.f.tx.id:c.f.num);
function urssafLignes(){
  const C=candidats(),by={},autres=[];
  for(const t of CL){if(t.cat!=='URSSAF')continue;const k=t.amount<0?periodeUrssaf(t):null;if(k)(by[k]=by[k]||[]).push(t);else autres.push(t);}
  const deja=new Map(),rows=[];
  for(const k of Object.keys(by).sort()){const paye=-sum(by[k],t=>t.amount),tx=tauxCotis(k),o=origine(paye,k,C),r={k,tx:by[k],paye,taux:tx+CFP,o,tropPaye:0};
    r.double=o.l.map(c=>deja.has(cleF(c))?(c.f.num||'La facture')+' semble déjà déclarée en '+ymLabel(deja.get(cleF(c))):'').filter(Boolean);
    for(const c of o.l)if(!deja.has(cleF(c)))deja.set(cleF(c),k);
    if(o.mode==='ttc'){r.st='bad';r.tropPaye=paye-prelevement(o.ht,tx);r.msg=`Déclaré en TTC (${eur(o.base,2)}) au lieu du HT (${eur(o.ht,2)}${o.l.every(c=>c.htSur)?'':', estimé'}). Trop payé ≈ ${eur(r.tropPaye)}.`;}
    else if(o.mode==='ht'){const rem=o.l.find(c=>c.f.remplacee);r.st=rem||r.double.length?'warn':'ok';r.msg=rem?`Correspond au HT de ${rem.f.num}, remplacée ensuite par ${rem.f.remplacee}.`:'Déclaré en HT.';}
    else{r.st='warn';r.msg=`Aucune facture ne donne ce montant : il correspond à un CA déclaré d'environ ${eur(o.base)}.`;}
    if(r.double.length){r.st=r.st==='ok'?'warn':r.st;r.msg+=' '+r.double.join(' ')+' : à vérifier.';}
    rows.push(r);}
  return {rows,autres,deja,dernier:rows.length?rows[rows.length-1].k:''};
}
function factLien(c){const f=c.f;return `<div>${esc(f.num||f.client||'Encaissement')} <span class="mut">${eur(c.ttc,2)} TTC, ${eur(c.ht,2)} HT${c.htSur?'':' (estimé)'}</span><br>${f.tx?relLink(f.tx,'Encaissée le '+dm(f.tx.date)):''} ${mailLink(f.url,'Facture du '+dm(f.date))}</div>`;}

// ---------- TVA et CFE ----------
function tvaLignes(){
  const col=y=>sum(CL.filter(t=>t.cat==='Encaissements clients'&&t.date.startsWith(y)),t=>t.tva),rows=[];
  const P=CL.filter(t=>t.src==='qonto'&&(t.cat==='TVA & impôts pro (SIE/DGFIP)'||t.cat==='CFE & autres impôts pro')).sort((a,b)=>a.date<b.date?-1:1);
  let annuel=null;
  for(const t of P){const y=t.date.slice(0,4),y1=String(y-1),y2=String(y-2),v=-t.amount,d=t.detail||'';
    if(t.cat==='CFE & autres impôts pro'){rows.push({t,titre:'CFE',per:y1,v,cmp:'Impôt fixe, sans lien avec tes factures',st:'ok',msg:'Cotisation foncière payée.'});continue;}
    const ac=/TVA-(\d{2})(\d{4})-3514/.exec(d);
    if(ac){const part=ac[1]==='07'?.55:.4,att=annuel?annuel.v*part:null;
      rows.push({t,titre:'Acompte de TVA',per:ac[1]+'/'+ac[2],v,acompte:ac[2]+'-'+ac[1],cmp:att?`${Math.round(part*100)} % de ${eur(annuel.v,2)} = ${eur(att,2)} ${relLink(annuel.t,'TVA annuelle')}`:'TVA annuelle précédente introuvable',st:att&&Math.abs(att-v)<2?'ok':'warn',msg:att&&Math.abs(att-v)<2?'Conforme à la règle des acomptes.':'Montant différent de la règle : acompte modulé ?'});continue;}
    const a=col(y1),b=a+col(y2),best=Math.abs(b-v)<Math.abs(a-v)?[y2+' + '+y1,b]:[y1,a],ec=v-best[1];annuel={t,v};
    rows.push({t,titre:'TVA annuelle (CA12)',per:best[0],v,ex:best[0].split(' + '),cmp:`TVA de tes factures encaissées en ${best[0]} : ${eur(best[1],2)}`,st:Math.abs(ec)<Math.max(100,v*.02)?'ok':'warn',msg:Math.abs(ec)<1?'Identique.':`Écart ${eur(ec,2)}${ec<0?' : cohérent avec un peu de TVA déduite sur tes achats':''}.`});}
  const Y=curYm().slice(0,4),jul=rows.find(r=>r.acompte===Y+'-07'),dec=rows.find(r=>r.acompte===Y+'-12');
  if(jul&&!dec&&annuel&&Y<'2027'&&new Date().toISOString().slice(5,10)>='12-15'){const m=mails().find(d=>d.data.k==='tva_acompte'&&d.data.mois===Y+'-12'),reste=col(Y)-jul.v;
    rows.push({titre:'Acompte de TVA',per:'12/'+Y,v:null,cmp:`40 % de ${eur(annuel.v,2)} = ${eur(annuel.v*.4,2)} ${m?mailLink(m.url,'Mail des impôts'):''}`,st:'bad',msg:`Aucun paiement trouvé. TVA de ${Y} encaissée et pas encore versée : ${eur(reste,2)}. L'acompte peut être ajusté à la baisse sur impots.gouv.fr.`});}
  return rows;
}
const VST={ok:['OK','st-ok'],bad:['Erreur probable','st-bad'],warn:['À vérifier','st-warn'],ign:['Ignoré','st-mut'],wait:['À venir','st-wait'],none:['–','st-mut']};
const vPill=st=>`<span class="pill ${VST[st][1]}">${VST[st][0]}</span>`;
function declTableau(){// onglet Pro : chaque déclaration, une ligne, avec sa preuve
  const U=urssafLignes(),T=tvaLignes(),yr=[...new Set([...U.rows.map(r=>r.k.slice(0,4)),...T.map(r=>r.t?r.t.date.slice(0,4):curYm().slice(0,4))])].sort().reverse(),y=view.decY||'all',ok=k=>y==='all'||k.startsWith(y);
  const trop=sum(U.rows,r=>r.tropPaye),oub=declAnalysis().oublis.length,rb=sum(U.autres.filter(t=>t.amount>0),t=>t.amount),ur=U.rows.filter(r=>ok(r.k)).reverse(),tv=T.filter(r=>ok(r.t?r.t.date:curYm())).reverse();
  return `<div class="card" style="margin-top:14px"><div class="row" style="justify-content:space-between"><h2 style="margin:0">Déclarations URSSAF et TVA comparées à tes factures</h2><select onchange="view.decY=this.value;render()" aria-label="Exercice"><option value="all">Tous les exercices</option>${yr.map(v=>`<option ${v===y?'selected':''}>${v}</option>`).join('')}</select></div>
   ${trop>1?`<div class="note"><b>Environ ${eur(trop)} de cotisations payées en trop</b> sur ${U.rows.filter(r=>r.tropPaye>0).length} déclarations faites en TTC au lieu du HT.${rb?` L'URSSAF t'a déjà remboursé ${eur(rb)} ${U.autres.filter(t=>t.amount>0).map(t=>relLink(t)).join(' ')} : il resterait à vérifier environ ${eur(Math.max(0,trop-rb))}.`:''}${oub?` Dans l'autre sens, ${oub} encaissement${oub>1?'s n\'ont':' n\'a'} pas de déclaration correspondante (onglet Contrôles), ce qui peut réduire ce montant.`:''} À confirmer dans ton espace autoentrepreneur.urssaf.fr, où une déclaration peut être corrigée.</div>`:''}
   <div class="scroll"><table class="preuve"><tr><th>Déclaration</th><th class="n">Payé</th><th>Preuve du paiement</th><th>Ce qui a servi de base</th><th>Facture d'où vient la valeur</th><th>Verdict</th></tr>
   ${ur.map(r=>`<tr><td><b>URSSAF</b><br>${ymLabel(r.k)}</td><td class="n">${eur(r.paye,2)}</td><td>${r.tx.map(t=>relLink(t)).join('<br>')}</td><td>${eur(r.o.base,2)} ${r.o.mode?`<b>${r.o.mode.toUpperCase()}</b>`:'(estimé)'}<div class="mut" style="font-size:12px">× ${pct(r.taux)}</div></td><td>${r.o.l.map(factLien).join('')||'<span class="mut">Aucune facture ne correspond</span>'}</td><td>${vPill(r.st)}<div class="mut" style="font-size:12px">${esc(r.msg)}</div></td></tr>`).join('')}
   ${tv.map(r=>`<tr><td><b>${r.titre}</b><br>${esc(r.per)}</td><td class="n">${r.v==null?'–':eur(r.v,2)}</td><td>${r.t?relLink(r.t):'<span class="neg">Aucun</span>'}</td><td colspan="2">${r.cmp}${r.ex?`<details><summary>Voir les factures</summary>${CL.filter(t=>t.cat==='Encaissements clients'&&r.ex.includes(t.date.slice(0,4))).map(t=>`<div>${eur(t.tva,2)} de TVA sur ${eur(t.amount,2)} ${relLink(t)}</div>`).join('')}</details>`:''}</td><td>${vPill(r.st)}<div class="mut" style="font-size:12px">${esc(r.msg)}</div></td></tr>`).join('')}
   ${y==='all'&&U.autres.length?U.autres.map(t=>`<tr class="mut"><td>URSSAF<br>${t.amount>0?'Remboursement':'Sans période'}</td><td class="n">${eur(-t.amount,2)}</td><td>${relLink(t)}</td><td colspan="2">Le libellé n'indique pas de mois.</td><td></td></tr>`).join(''):''}</table></div>
   <p class="mut" style="font-size:12px;margin:8px 0 0">Le mois vient du libellé du prélèvement (« SEPT26 » = septembre 2026). La base est retrouvée en cherchant la facture qui, multipliée par le taux officiel (25,6 % en 2026, 24,6 % en 2025, 23,1 % fin 2024, moitié moins pendant l'ACRE, plus 0,2 % de formation), donne exactement le montant prélevé, à 1 € près.</p></div>`;
}
