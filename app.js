
// ---------- État & persistance ----------
let DB={tx:[],ov:{},tvaOk:{},params:{},meta:{},inv:{},urs:{},sent:{},stmt:{},decl:{},errOk:{}};// rempli depuis la base (store.js)
let view={tab:'syn',period:'all',acct:'all',q:'',g:'',cat:'',limit:250,detail:false,tvaDed:false,jump:'3m'};
function toast(m){const d=document.createElement('div');d.className='toast';d.textContent=m;document.body.appendChild(d);setTimeout(()=>d.remove(),4500);}

// ---------- Utilitaires ----------
const COL={rev:'var(--g-rev)',fisc:'var(--g-fisc)',pro:'var(--g-pro)',perso:'var(--g-perso)',inv:'var(--g-inv)',int:'var(--g-int)',in:'var(--g-in)',todo:'var(--g-todo)'};
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const eur=(n,d)=>new Intl.NumberFormat('fr-FR',{style:'currency',currency:'EUR',maximumFractionDigits:d==null?0:d,minimumFractionDigits:d==null?0:d}).format(n||0);
const pct=n=>isFinite(n)?(n*100).toFixed(1).replace('.',',')+' %':'–';
const sum=(a,f)=>a.reduce((s,x)=>s+f(x),0);
const sgn=n=>`<span class="${n<0?'neg':n>0?'pos':''}">${eur(n,2)}</span>`;
let CL=[];// transactions classées (toutes périodes)
function recompute(){CL=DB.tx.map(t=>Object.assign({},t,classify(t,DB.ov))).sort((a,b)=>a.date<b.date?1:a.date>b.date?-1:0);}
function maxDate(){return CL.length?CL[0].date:'';}
function inPeriod(d){const p=view.period;if(p==='all')return true;if(p==='ttm'){const m=maxDate();if(!m)return true;const x=new Date(m);x.setFullYear(x.getFullYear()-1);return d>x.toISOString().slice(0,10);}return d.startsWith(p);}
function sel(){return CL.filter(t=>inPeriod(t.date)&&(view.acct==='all'||t.src===view.acct));}
function catOptions(cur){return Object.keys(GROUPS).map(g=>`<optgroup label="${esc(GROUPS[g])}">`+Object.keys(CATS).filter(c=>CATS[c]===g).map(c=>`<option ${c===cur?'selected':''}>${esc(c)}</option>`).join('')+'</optgroup>').join('');}
function tagG(g){return `<span class="tag" style="background:${COL[g]}">${esc(GROUPS[g])}</span>`;}

// ---------- TVA déductible : détection des achats pro ----------
const FOREIGN=/ANTHROPIC|OPENAI|PERPLEXITY|OBSIDIAN|HIGGSFIELD|ARTLIST|TRADINGVIEW|OPUS|MOBBIN|GITHUB|NOTION|FIGMA|CANVA|ADOBE|GOOGLE|ITUNES|APPLE|CLEVERBRIDGE|MICROSOFT|ZAPIER|ELEVENLABS|MIDJOURNEY|CURSOR|BRAIN\.FM|PAYPAL/;
function tvaCand(t){// achat pro sans TVA enregistrée : TVA récupérable estimée selon le type de dépense (20 % par défaut)
  if(t.group!=='pro'||t.amount>=0||Math.abs(t.tva)>0.005||t.cat==='Frais bancaires pro')return null;
  const txt=norm(t.label+' '+(t.detail||''));
  const fr=!(FOREIGN.test(txt)||FOREIGN_X.test(txt));
  const h=hintFor(t);const rate=fr?(h?h.rate:0.2):0;
  return {fr,rate,est:Math.round(-t.amount*rate/(1+rate)*100)/100};
}
function incl(t){const c=tvaCand(t);if(!c)return false;const v=DB.tvaOk&&DB.tvaOk[t.id];return v===undefined?(c.fr&&c.est>0):v;}
function setTvaOk(id,v){DB.tvaOk=DB.tvaOk||{};DB.tvaOk[id]=v;save();render();}

// ---------- Calculs ----------
function stats(L){
  const by=(c)=>L.filter(t=>t.cat===c);
  const rev=by('Encaissements clients'),urs=by('URSSAF'),tvaP=by('TVA & impôts pro (SIE/DGFIP)');
  const o={};
  o.caTTC=sum(rev,t=>t.amount);o.caHT=sum(rev,t=>t.ht);o.tvaColl=sum(rev,t=>t.tva);
  o.urssaf=-sum(urs,t=>t.amount);o.tvaPayee=-sum(tvaP,t=>t.amount);
  o.tvaDed=sum(L.filter(t=>t.src==='qonto'&&t.amount<0&&t.group==='pro'),t=>Math.abs(t.tva));
  o.tvaDedEst=sum(L.filter(t=>tvaCand(t)&&incl(t)),t=>tvaCand(t).est);
  o.tvaDue=o.tvaColl-(view.tvaDed?o.tvaDed+o.tvaDedEst:0)-o.tvaPayee;
  o.achatsPro=-sum(L.filter(t=>t.group==='pro'),t=>t.amount);
  o.ir=-sum(by('Impôt sur le revenu'),t=>t.amount)+sum(by("Crédit d'impôt & remb. fiscaux"),t=>t.amount);
  const trQ=L.filter(t=>t.cat==='Virement Qonto ⇄ CA'&&t.src==='qonto'),trC=L.filter(t=>t.cat==='Virement Qonto ⇄ CA'&&t.src==='ca');
  o.prelev=trQ.length?-sum(trQ,t=>t.amount):sum(trC,t=>t.amount);// net envoyé du pro vers le perso
  o.perso=-sum(L.filter(t=>t.group==='perso'),t=>t.amount);
  o.persoQ=-sum(L.filter(t=>t.group==='perso'&&t.src==='qonto'),t=>t.amount);
  o.proCA=-sum(L.filter(t=>t.group==='pro'&&t.src==='ca'),t=>t.amount);
  o.autresIn=sum(L.filter(t=>t.group==='in'),t=>t.amount);
  o.invOut=-sum(L.filter(t=>t.cat==='Investissement'&&t.amount<0),t=>t.amount);
  o.invIn=sum(L.filter(t=>t.cat==='Investissement'&&t.amount>0),t=>t.amount);
  o.todo=L.filter(t=>t.review).length;
  const ds=L.map(t=>t.date).sort();o.months=monthsSpan((ds[0]||'').slice(0,7),(ds[ds.length-1]||'').slice(0,7));
  o.taux=o.caHT?o.urssaf/o.caHT:NaN;
  return o;
}
function monthly(L){
  const m={};for(const t of L){const k=t.date.slice(0,7);(m[k]=m[k]||[]).push(t);}
  return Object.keys(m).sort().map(k=>{const l=m[k];const s=stats(l);return Object.assign({k},s,{
    fisc:s.urssaf+s.tvaPayee,inv:s.invOut});});
}

// ---------- Rendu ----------
function kpi(t,v,s,c){return `<div class="card kpi"><h2>${t}</h2><div class="v ${c||''}">${v}</div><div class="s">${s||''}</div></div>`;}
function catTable(L,group,months){
  const cats={};for(const t of L.filter(t=>t.group===group)){const c=cats[t.cat]=cats[t.cat]||{n:0,s:0};c.n++;c.s+=t.amount;}
  const rows=Object.entries(cats).sort((a,b)=>a[1].s-b[1].s);const tot=sum(rows,r=>Math.abs(r[1].s))||1;
  return `<table><tr><th>Catégorie</th><th class="n">Total</th><th class="n">/ mois</th><th class="n">Opér.</th><th></th></tr>`+rows.map(([c,v])=>
    `<tr><td><a href="#" onclick="goCat('${esc(c).replace(/'/g,"\\'")}');return false">${esc(c)}</a></td><td class="n">${sgn(v.s)}</td><td class="n">${eur(v.s/months)}</td><td class="n">${v.n}</td>
    <td><div class="bar"><i style="width:${Math.abs(v.s)/tot*100}%;background:${COL[group]}"></i></div></td></tr>`).join('')+'</table>';
}
function chart(M){
  if(!M.length)return '';const n=M.length,mob=innerWidth<760,W=mob?Math.max(330,n*26+44):900,H=250,pl=44,pb=26,pt=10;const bw=Math.min(34,(W-pl)/n*0.7);
  const stacks=M.map(m=>[m.fisc,m.achatsPro,m.perso,m.inv]);const keys=['fisc','pro','perso','inv'];
  const mx=Math.max(1,...M.map((m,i)=>Math.max(m.caTTC,sum(stacks[i],x=>Math.max(0,x)))));
  const y=v=>pt+(H-pt-pb)*(1-v/mx);const x=i=>pl+(i+.5)*(W-pl)/n;
  let s=`<div class="chart"><svg viewBox="0 0 ${W} ${H}" width="${mob?W:'100%'}" role="img">`;
  for(let g=0;g<=4;g++){const v=mx*g/4;s+=`<line x1="${pl}" x2="${W}" y1="${y(v)}" y2="${y(v)}" stroke="#e4e7ee"/><text x="${pl-6}" y="${y(v)+4}" font-size="10" fill="#6b7385" text-anchor="end">${Math.round(v/1000)}k</text>`;}
  M.forEach((m,i)=>{let acc=0;s+=`<g onclick="chartInfo('${[m.k,m.caTTC,...stacks[i]].join('|')}')"><rect x="${pl+i*(W-pl)/n}" y="0" width="${(W-pl)/n}" height="${H}" fill="transparent"/>`;stacks[i].forEach((v,j)=>{v=Math.max(0,v);if(!v)return;const h=(H-pt-pb)*v/mx;s+=`<rect x="${x(i)-bw/2}" y="${y(acc+v)}" width="${bw}" height="${h}" fill="${COL[keys[j]]}"><title>${m.k} · ${['URSSAF+TVA','Achats pro','Perso','Investissement'][j]} : ${eur(v)}</title></rect>`;acc+=v;});
    if(m.caTTC>0)s+=`<line x1="${x(i)-bw/2-3}" x2="${x(i)+bw/2+3}" y1="${y(m.caTTC)}" y2="${y(m.caTTC)}" stroke="#17803d" stroke-width="3"><title>${m.k} · CA TTC encaissé : ${eur(m.caTTC)}</title></line>`;
    s+='</g>';if(mob?i%2===0:(n<=18||i%Math.ceil(n/18)===0))s+=`<text x="${x(i)}" y="${H-8}" font-size="10" fill="#6b7385" text-anchor="middle">${m.k.slice(2)}</text>`;});
  return s+'</svg></div><div id="chartInfo" class="mut">Touche ou clique un mois pour voir ses montants.</div><div class="legend"><span><i style="background:var(--g-fisc)"></i>URSSAF + TVA</span><span><i style="background:var(--g-pro)"></i>Achats pro</span><span><i style="background:var(--g-perso)"></i>Perso</span><span><i style="background:var(--g-inv)"></i>Investissement</span><span><i style="background:#17803d"></i>Trait vert = CA TTC encaissé</span></div>';
}
function chartInfo(x){const [k,ca,f,p,d,v]=x.split('|');const e=document.getElementById('chartInfo');if(e)e.innerHTML=`<b>${ymLabel(k)}</b> · CA TTC ${eur(+ca)} · URSSAF + TVA ${eur(+f)} · Achats pro ${eur(+p)} · Perso ${eur(+d)} · Investissement ${eur(+v)}`;}
function tabSyn(L){
  const s=stats(L),M=monthly(L);const leak=s.persoQ,leak2=s.proCA;
  const revPerso=s.prelev+s.autresIn;
  return `<div class="grid k4">
  ${kpi("CA encaissé (TTC)",eur(s.caTTC),`HT ${eur(s.caHT)} · TVA collectée ${eur(s.tvaColl)}`)}
  ${kpi('URSSAF (cotis. + versement libératoire)',eur(s.urssaf),`Soit ${pct(s.taux)} du CA HT encaissé`,'neg')}
  ${kpi('TVA à provisionner',eur(s.tvaDue),`Collectée ${eur(s.tvaColl)} ${view.tvaDed?'− déductible '+eur(s.tvaDed+s.tvaDedEst)+' ':''}− payée ${eur(s.tvaPayee)}`,s.tvaDue>0?'neg':'pos')}
  ${capKpi()}
  ${kpi('Achats pro',eur(s.achatsPro),'Logiciels, matériel, formation, frais Qonto')}
  ${kpi('Versé du pro vers le perso',eur(s.prelev),`Virements Qonto → CA, ~${eur(s.prelev/s.months)} / mois`)}
  ${kpi('Dépenses perso',eur(s.perso),`~${eur(s.perso/s.months)} / mois · dont ${eur(s.persoQ)} payés avec Qonto`)}
  ${kpi('Investissements nets',eur(s.invOut-s.invIn),`Versés ${eur(s.invOut)} · retours ${eur(s.invIn)}`)}
  ${kpi('Impôt sur le revenu',eur(s.ir),'Soldes DGFIP payés depuis le CA')}</div>
  ${alertsHtml()}${s.todo?`<div class="note" style="margin-top:14px"><b>${s.todo} opérations à valider.</b> <a href="#" onclick="setTab('todo');return false">Ouvrir la file de validation</a> : chaque choix s'applique à tous les achats du même marchand et sera mémorisé.</div>`:''}
  <div class="grid k2" style="margin-top:14px">
   <div class="card"><h2>Où va chaque euro encaissé (par mois)</h2>${chart(M)}</div>
   <div class="card"><h2>Budget réel mensuel (moyenne sur ${s.months} mois)</h2><table>
    <tr><td>Revenu perso disponible (virements Qonto → CA + autres entrées)</td><td class="n">${eur(revPerso/s.months)}</td></tr>
    <tr><td>Dépenses perso</td><td class="n neg">−${eur(s.perso/s.months)}</td></tr>
    <tr class="tot"><td>Reste mensuel moyen</td><td class="n">${sgn((revPerso-s.perso)/s.months)}</td></tr>
    <tr><td class="mut">Impôt sur le revenu lissé</td><td class="n mut">−${eur(s.ir/s.months)}</td></tr>
    <tr><td class="mut">Investissement net lissé</td><td class="n mut">−${eur((s.invOut-s.invIn)/s.months)}</td></tr></table>
    <h3>Mélange pro / perso</h3><p class="mut" style="margin:0">Dépenses perso payées avec Qonto : <b>${eur(leak)}</b> · achats pro payés avec le CA : <b>${eur(leak2)}</b>. Ces montants faussent le suivi : le premier devrait être un prélèvement dirigeant, le second un remboursement.</p></div></div>
  <div class="card" style="margin-top:14px"><h2>Flux par grande famille</h2><table><tr><th>Famille</th><th class="n">Entrées</th><th class="n">Sorties</th><th class="n">Net</th><th class="n">Opér.</th></tr>`+
  Object.keys(GROUPS).map(g=>{const l=L.filter(t=>t.group===g);if(!l.length)return '';const i=sum(l.filter(t=>t.amount>0),t=>t.amount),o=sum(l.filter(t=>t.amount<0),t=>t.amount);
   return `<tr><td>${tagG(g)}</td><td class="n">${eur(i)}</td><td class="n">${eur(o)}</td><td class="n">${sgn(i+o)}</td><td class="n">${l.length}</td></tr>`;}).join('')+`</table></div>`;
}
function tvaSection(L){
  const wd=!!view.tvaDed;const s=stats(L);
  const cands=L.filter(t=>tvaCand(t)).sort((a,b)=>tvaCand(b).est-tvaCand(a).est||(a.date<b.date?1:-1));
  const solde=s.tvaColl-(wd?s.tvaDed+s.tvaDedEst:0)-s.tvaPayee;
  let cum=0;const rows=monthly(L).map(m=>{const d=wd?m.tvaDed+m.tvaDedEst:0;const net=m.tvaColl-d-m.tvaPayee;cum+=net;return {k:m.k,coll:m.tvaColl,ded:d,paid:m.tvaPayee,net,cum};}).reverse();
  const inv=L.filter(t=>t.cat==='Encaissements clients').sort((a,b)=>a.date<b.date?1:-1);
  const sans=inv.filter(t=>Math.abs(t.tva)<0.005);
  const du=solde>=0;
  return `<div class="card" style="margin-top:14px;border-left:5px solid ${du?'var(--neg)':'var(--pos)'}"><h2>TVA à rembourser : TVA retenue sur factures − TVA versée à l'État</h2>
  <div style="display:flex;gap:28px;flex-wrap:wrap;align-items:flex-end">
   <div><div class="mut">${du?'Reste à reverser à l\'État':'Crédit de TVA (versé en trop)'}</div><div style="font-size:32px;font-weight:700" class="${du?'neg':'pos'}">${eur(Math.abs(solde))}</div></div>
   <div class="mut">TVA retenue via facturation <b>${eur(s.tvaColl)}</b>${wd?` − TVA déductible sur achats <b>${eur(s.tvaDed+s.tvaDedEst)}</b> (${eur(s.tvaDed)} enregistrée + ${eur(s.tvaDedEst)} estimée)`:''} − TVA versée (SIE / DGFIP) <b>${eur(s.tvaPayee)}</b></div></div>
  <label class="row" style="margin:10px 0 0;cursor:pointer"><input type="checkbox" ${wd?'checked':''} onchange="view.tvaDed=this.checked;render()"> Déduire aussi la TVA récupérable sur mes achats pro (enregistrée par Qonto + estimée ci-dessous)</label>
  <div class="scroll" style="margin-top:8px;max-height:340px"><table><tr><th>Mois</th><th class="n">TVA retenue (factures)</th>${wd?'<th class="n">TVA déductible</th>':''}<th class="n">TVA versée</th><th class="n">Solde du mois</th><th class="n">Solde cumulé</th></tr>`+
  rows.map(r=>`<tr><td>${r.k}</td><td class="n">${eur(r.coll)}</td>${wd?`<td class="n">${eur(r.ded)}</td>`:''}<td class="n">${eur(r.paid)}</td><td class="n">${sgn(r.net)}</td><td class="n"><b>${eur(r.cum)}</b></td></tr>`).join('')+`</table></div>
  <details style="margin-top:10px"><summary style="cursor:pointer"><b>Détail des ${inv.length} factures encaissées</b>${sans.length?` <span class="neg">· ${sans.length} sans TVA détectée</span>`:''}</summary>
  <div class="scroll"><table><tr><th>Date</th><th>Client</th><th>Réf.</th><th class="n">TTC</th><th class="n">HT</th><th class="n">TVA</th><th class="n">Taux</th></tr>`+
  inv.map(t=>`<tr><td>${t.date}</td><td>${esc(t.label)}</td><td class="mut">${esc((t.detail||'').slice(0,40))}</td><td class="n">${eur(t.amount,2)}</td><td class="n">${eur(t.ht,2)}</td><td class="n ${Math.abs(t.tva)<0.005?'neg':''}">${eur(t.tva,2)}</td><td class="n mut">${t.ht?pct(t.tva/t.ht):'–'}</td></tr>`).join('')+`</table></div></details>
  <details style="margin-top:10px"><summary style="cursor:pointer"><b>Achats pro dont la TVA est peut-être récupérable</b> <span class="mut">· ${cands.filter(incl).length} retenus sur ${cands.length}, ${eur(s.tvaDedEst)} estimés (TVA déjà enregistrée par Qonto : ${eur(s.tvaDed)})</span></summary>
  <div class="scroll"><table><tr><th>Retenu</th><th>Date</th><th>Fournisseur</th><th class="n">TTC</th><th class="n">TVA estimée</th><th>Analyse</th></tr>`+
  cands.slice(0,200).map(t=>{const c=tvaCand(t);return `<tr><td><input type="checkbox" ${incl(t)?'checked':''} data-id="${esc(t.id)}" onchange="setTvaOk(this.dataset.id,this.checked)"></td><td>${t.date}</td><td>${esc(t.label)}</td><td class="n">${eur(-t.amount,2)}</td><td class="n">${c.fr?eur(c.est,2):'–'}</td><td class="mut">${c.fr?(c.rate?'Fournisseur français probable : '+Math.round(c.rate*100)+' % récupérable avec une facture au nom de ton entreprise':'TVA non récupérable pour ce type de dépense'):'Service en ligne étranger : pas de TVA française sur la facture'}</td></tr>`;}).join('')+`</table></div></details>
  <p class="mut" style="margin:8px 0 0;font-size:12px">La TVA sur prestations de services est due à l'encaissement : seules les factures effectivement payées sur Qonto sont comptées. « TVA versée » regroupe les débits SIE / DGFIP classés TVA ; reclasse ceux qui n'en sont pas dans Transactions.</p></div>`;
}
function tabPro(L){
  const s=stats(L),M=monthly(L).slice().reverse();
  const cl={};for(const t of L.filter(t=>t.cat==='Encaissements clients')){const k=t.key.replace(/\|.*/,'');const c=cl[k]=cl[k]||{n:0,ttc:0,ht:0,name:t.label};c.n++;c.ttc+=t.amount;c.ht+=t.ht;}
  const taxes=L.filter(t=>t.cat==='URSSAF'||t.cat==='TVA & impôts pro (SIE/DGFIP)');
  return `<div class="grid k4">${kpi('CA HT encaissé',eur(s.caHT),`${eur(s.caHT/s.months)} / mois`)}${kpi('Cotisations URSSAF',eur(s.urssaf),`Taux effectif ${pct(s.taux)} du CA HT`,'neg')}${kpi('TVA payée à l\'État',eur(s.tvaPayee),'Débits SIE / DGFIP sur Qonto (à confirmer)')}${kpi('TVA encore due (estim.)',eur(s.tvaDue),'À garder de côté sur Qonto',s.tvaDue>0?'neg':'pos')}</div>
  ${capitalCard()}
  ${tvaSection(L)}
  ${proSection()}
  <div class="note" style="margin-top:14px">Les paiements SIE / DGFIP du compte Qonto sont classés <b>TVA &amp; impôts pro</b> par défaut. Si l'un d'eux est autre chose (CFE, par exemple), corrige-le dans « Transactions ».</div>
  <div class="grid k2"><div class="card"><h2>Mois par mois</h2><div class="scroll"><table><tr><th>Mois</th><th class="n">CA TTC</th><th class="n">CA HT</th><th class="n">URSSAF</th><th class="n">TVA payée</th><th class="n">Achats pro</th></tr>`+
  M.map(m=>`<tr><td>${m.k}</td><td class="n">${eur(m.caTTC)}</td><td class="n">${eur(m.caHT)}</td><td class="n">${eur(m.urssaf)}</td><td class="n">${eur(m.tvaPayee)}</td><td class="n">${eur(m.achatsPro)}</td></tr>`).join('')+
  `<tr class="tot"><td>Total</td><td class="n">${eur(s.caTTC)}</td><td class="n">${eur(s.caHT)}</td><td class="n">${eur(s.urssaf)}</td><td class="n">${eur(s.tvaPayee)}</td><td class="n">${eur(s.achatsPro)}</td></tr></table></div></div>
  <div class="card"><h2>CA par client</h2><table><tr><th>Client</th><th class="n">TTC</th><th class="n">HT</th><th class="n">Factures</th></tr>`+
  Object.values(cl).sort((a,b)=>b.ttc-a.ttc).map(c=>`<tr><td>${esc(c.name)}</td><td class="n">${eur(c.ttc)}</td><td class="n">${eur(c.ht)}</td><td class="n">${c.n}</td></tr>`).join('')+`</table>
  <h3>Détail des achats pro</h3>${catTable(L,'pro',s.months)}</div></div>
  <div class="card" style="margin-top:14px"><h2>Paiements URSSAF et TVA / impôts pro</h2><div class="scroll"><table><tr><th>Date</th><th>Libellé</th><th>Catégorie</th><th class="n">Montant</th></tr>`+
  taxes.map(t=>`<tr><td>${t.date}</td><td>${esc(t.label)}</td><td>${esc(t.cat)}</td><td class="n">${sgn(t.amount)}</td></tr>`).join('')+`</table></div></div>`;
}
function tabPerso(L){
  const s=stats(L);const P=L.filter(t=>t.group==='perso');const mer={};
  for(const t of P){const c=mer[t.key.replace(/\|.*/,'')]=mer[t.key.replace(/\|.*/,'')]||{n:0,s:0,name:t.label,cat:t.cat};c.n++;c.s+=t.amount;}
  return `<div class="grid k4">${kpi('Dépenses perso totales',eur(s.perso),`${eur(s.perso/s.months)} / mois`)}${kpi('Payées avec le CA',eur(s.perso-s.persoQ),'')}${kpi('Payées avec Qonto',eur(s.persoQ),'À traiter comme prélèvements dirigeant','neg')}${kpi('Revenu perso moyen / mois',eur((s.prelev+s.autresIn)/s.months),'Virements reçus du pro + autres entrées')}</div>
  <div class="grid k2" style="margin-top:14px"><div class="card"><h2>Par catégorie</h2>${catTable(L,'perso',s.months)}</div>
  <div class="card"><h2>Top marchands</h2><div class="scroll"><table><tr><th>Marchand</th><th>Catégorie</th><th class="n">Total</th><th class="n">Opér.</th></tr>`+
  Object.values(mer).sort((a,b)=>a.s-b.s).slice(0,40).map(m=>`<tr><td>${esc(m.name)}</td><td class="mut">${esc(m.cat)}</td><td class="n">${sgn(m.s)}</td><td class="n">${m.n}</td></tr>`).join('')+`</table></div></div></div>`;
}
function tabInv(L){
  const I=L.filter(t=>t.group==='inv');const pf={};
  for(const t of I){const k=t.label||'?';const c=pf[k]=pf[k]||{out:0,inn:0,n:0};if(t.amount<0)c.out-=t.amount;else c.inn+=t.amount;c.n++;}
  const s=stats(L);
  return `<div class="grid k4">${kpi('Versé',eur(s.invOut),'Finary, courtiers, crowdfunding…')}${kpi('Retours / retraits',eur(s.invIn),'Entrées depuis ces plateformes')}${kpi('Net investi',eur(s.invOut-s.invIn),'')}</div>
  <div class="note" style="margin-top:14px">Les retours d'investissement ne sont <b>pas</b> comptés dans le chiffre d'affaires. Qonto en classe certains en « Chiffre d'affaires » : vérifie ceux marqués à valider.</div>
  <div class="grid k2"><div class="card"><h2>Par plateforme</h2><table><tr><th>Contrepartie</th><th class="n">Versé</th><th class="n">Retour</th><th class="n">Net</th></tr>`+
  Object.entries(pf).sort((a,b)=>b[1].out-a[1].out).map(([k,v])=>`<tr><td>${esc(k)}</td><td class="n">${eur(v.out)}</td><td class="n">${eur(v.inn)}</td><td class="n">${eur(v.out-v.inn)}</td></tr>`).join('')+`</table></div>
  <div class="card"><h2>Mouvements</h2><div class="scroll"><table>`+I.map(t=>`<tr><td>${t.date}</td><td>${esc(t.label)}${t.review?' <span class="neg">?</span>':''}</td><td class="n">${sgn(t.amount)}</td></tr>`).join('')+`</table></div></div></div>`;
}
function tabTodo(L){
  const g={};for(const t of L.filter(t=>t.review)){const k=t.key;const c=g[k]=g[k]||{k,n:0,s:0,name:t.label,cat:t.cat,why:t.why,src:t.src,d:t.date,txs:[]};c.n++;c.s+=t.amount;c.txs.push(t);}
  const rows=Object.values(g).sort((a,b)=>Math.abs(b.s)-Math.abs(a.s));
  if(!rows.length)return '<div class="card">Tout est validé. 🎉 Les nouvelles opérations importées apparaîtront ici si elles sont ambiguës.</div>';
  return `<div class="note">Choisis la bonne catégorie pour chaque marchand : le choix s'applique à toutes ses opérations (même sens débit/crédit) et est mémorisé dans ta base. « Valider » garde la suggestion.</div>
  <label class="row" style="cursor:pointer"><input type="checkbox" ${view.detail?'checked':''} onchange="view.detail=this.checked;render()"> <b>Afficher le détail de toutes les transactions</b> <span class="mut">(sinon, clique sur un marchand pour déplier ses opérations)</span></label>
  <div class="card"><table class="stack todo"><tr><th>Marchand</th><th>Compte</th><th class="n">Total</th><th class="n">Opér.</th><th>Pourquoi</th><th>Catégorie</th><th></th></tr>`+
  rows.slice(0,80).map(r=>`<tr><td><details ${view.detail?'open':''}><summary style="cursor:pointer">${esc(r.name)} <span class="mut">(${r.n} opér.)</span></summary><table style="margin:6px 0 2px"><tr><th>Date</th><th>Cpt</th><th>Libellé</th><th class="n">Montant</th></tr>${r.txs.map(t=>`<tr><td>${t.date}</td><td>${t.src==='qonto'?'Q':'CA'}</td><td>${esc(t.label)}${t.src==='qonto'&&t.detail&&t.detail.trim()?' <span class="mut">'+esc(t.detail.slice(0,60))+'</span>':''}</td><td class="n">${sgn(t.amount)}</td></tr>`).join('')}</table></details></td><td>${r.src==='qonto'?'Qonto':'CA'}</td><td class="n">${sgn(r.s)}</td><td class="n">${r.n}</td><td class="mut">${esc(r.why)}</td>
  <td><select data-key="${esc(r.k)}" onchange="setOv(this.dataset.key,this.value)">${catOptions(r.cat)}</select></td><td><button data-key="${esc(r.k)}" data-cat="${esc(r.cat)}" onclick="setOv(this.dataset.key,this.dataset.cat)">Valider</button></td></tr>`).join('')+`</table></div>${rows.length>80?`<p class="mut">${rows.length-80} autres marchands après ceux-ci.</p>`:''}`;
}
function tabTx(L){
  let l=L;const q=norm(view.q);
  if(view.g)l=l.filter(t=>t.group===view.g);if(view.cat)l=l.filter(t=>t.cat===view.cat);
  if(q)l=l.filter(t=>norm(t.label+' '+t.cat).includes(q));
  return `<div class="row"><input type="search" placeholder="Rechercher un marchand…" value="${esc(view.q)}" oninput="view.q=this.value;view.limit=250;render(true)">
   <select onchange="view.g=this.value;view.cat='';render()"><option value="">Toutes les familles</option>${Object.keys(GROUPS).map(g=>`<option value="${g}" ${view.g===g?'selected':''}>${GROUPS[g]}</option>`).join('')}</select>
   <select onchange="view.cat=this.value;render()"><option value="">Toutes les catégories</option>${Object.keys(CATS).map(c=>`<option ${view.cat===c?'selected':''}>${esc(c)}</option>`).join('')}</select>
   <span class="mut">${l.length} opérations · total ${sgn(sum(l,t=>t.amount))}</span></div>
   <div class="card"><table class="stack tx"><tr><th>Date</th><th>Cpt</th><th>Libellé</th><th class="n">Montant</th><th class="n">TVA</th><th>Catégorie</th></tr>`+
   l.slice(0,view.limit).map(t=>`<tr><td>${t.date}</td><td>${t.src==='qonto'?'Q':'CA'}</td><td>${esc(t.label)}${t.review?' <span class="neg" title="'+esc(t.why)+'">?</span>':''}</td><td class="n">${sgn(t.amount)}</td><td class="n mut">${t.tva?eur(t.tva,2):''}</td>
   <td><select data-id="${esc(t.id)}" onchange="setOvTx(this.dataset.id,this.value)">${catOptions(t.cat)}</select></td></tr>`).join('')+`</table>${l.length>view.limit?`<p><button onclick="view.limit+=500;render()">Afficher plus</button></p>`:''}</div>`;
}
// ---------- Prévisions, provisions, seuils ----------
const DEF_P={tva:20,plafond:83600,franchise:37500,cotis:25.6,vl:2.2,declFreq:1,refTaux:0,invDay:25,ursDay:25,jumpDay:5,tvaFreq:0,tvaDay:20};
function baseline(){
  const ms=monthly(CL);const md=maxDate();
  if(ms.length&&md.slice(8)<'25')ms.pop();
  const l6=ms.slice(-6),l12=ms.slice(-12);const avg=(a,f)=>a.length?sum(a,f)/a.length:0;
  const u12=sum(l12,m=>m.urssaf),h12=sum(l12,m=>m.caHT);
  return {caHT:avg(l6,m=>m.caHT),achats:avg(l6,m=>m.achatsPro),prelev:avg(l6,m=>m.prelev),taux:h12>0?u12/h12:0.278};
}
function params(){
  const b=baseline();const s=stats(CL);
  const d={caHT:Math.round(b.caHT),achats:Math.round(b.achats),prelev:Math.round(b.prelev),taux:Math.round(b.taux*1000)/10,
    solde:(DB.meta&&DB.meta.qBal)?DB.meta.qBal.bal:0,tvaNow:Math.round(s.tvaColl-(view.tvaDed?s.tvaDed+s.tvaDedEst:0)-s.tvaPayee)};
  return Object.assign({},DEF_P,d,DB.params||{});
}
function setParam(k,v){DB.params=DB.params||{};const n=parseFloat(v);if(isNaN(n))delete DB.params[k];else DB.params[k]=n;save();render();}
function resetParams(){DB.params={};save();render();}
function inp(k,l,v,hint){return `<label style="display:flex;flex-direction:column;font-size:12px;color:var(--mut);gap:3px">${l}<input type="number" step="any" value="${Math.round(v*100)/100}" onchange="setParam('${k}',this.value)" style="width:140px">${hint?`<span style="font-size:11px">${hint}</span>`:''}</label>`;}
function gauge(label,v,max,note){const r=max?v/max:0;const c=r>=1?'var(--neg)':r>=.8?'var(--g-perso)':'var(--pos)';
  return `<div style="margin:10px 0"><div style="display:flex;justify-content:space-between;gap:10px"><span>${label}</span><b>${eur(v)} <span class="mut">/ ${eur(max)} · ${pct(r)}</span></b></div><div class="bar" style="height:12px"><i style="width:${Math.min(100,r*100)}%;background:${c}"></i></div>${note?`<div class="mut" style="font-size:12px">${note}</div>`:''}</div>`;}
function tabPrev(){
  const p=params();const md=maxDate();
  if(!md)return '<div class="card">Importe tes fichiers pour obtenir des prévisions.</div>';
  const yr=+md.slice(0,4),mo=+md.slice(5,7);const done=md.slice(8)<'25'?mo-1:mo;
  const caY=y=>stats(CL.filter(t=>t.date.startsWith(String(y)))).caHT;
  const ytd=caY(yr),proj=ytd+p.caHT*(12-done);
  const tx=p.taux/100,tvr=p.tva/100;
  const ttc=p.caHT*(1+tvr),urs=p.caHT*tx,tvaM=p.caHT*tvr;
  let cash=p.solde,prov=p.tvaNow;const rows=[];
  for(let i=1;i<=6;i++){const mm=(mo-1+i)%12+1,yy=yr+Math.floor((mo-1+i)/12);
    cash+=ttc-urs-p.achats-p.prelev;prov+=tvaM;rows.push({k:yy+'-'+String(mm).padStart(2,'0'),cash,prov,dispo:cash-prov});}
  const sim=p.simCA!=null?p.simCA:p.caHT,target=p.target!=null?p.target:p.prelev;
  const netSim=sim*(1-tx)-p.achats,needCA=(target+p.achats)/(1-tx);
  return `<div class="note">Ces prévisions partent de tes 6 derniers mois complets. Tous les champs bleus sont modifiables : ils sont mémorisés. <button onclick="resetParams()">Revenir aux valeurs calculées</button></div>
  <div class="card"><h2>Hypothèses</h2><div class="row" style="gap:16px">
   ${inp('caHT','CA HT mensuel prévu (€)',p.caHT,'moyenne des 6 derniers mois')}${inp('taux','Taux URSSAF effectif (%)',p.taux,'payé ÷ CA HT sur 12 mois')}${inp('tva','Taux de TVA (%)',p.tva)}
   ${inp('achats','Achats pro / mois (€)',p.achats)}${inp('prelev','Versement perso / mois (€)',p.prelev,'Qonto → CA')}${inp('solde','Solde Qonto actuel (€)',p.solde,DB.meta&&DB.meta.qBal?'relevé au '+DB.meta.qBal.date:'à saisir')}${inp('tvaNow','TVA déjà due à ce jour (€)',p.tvaNow,'retenue − versée')}</div>
   <p class="mut" style="font-size:12px;margin:8px 0 0">Barème 2026 indicatif : cotisations micro-BNC ${String(p.cotis).replace('.',',')} % + versement libératoire ${String(p.vl).replace('.',',')} % = ${String((p.cotis+p.vl).toFixed(1)).replace('.',',')} %, hors réduction ACRE. Ton taux effectif observé est ${String(p.taux).replace('.',',')} %.</p></div>
  <div class="grid k4" style="margin-top:14px">
   ${kpi('À mettre de côté chaque mois',eur(urs+tvaM),`URSSAF ${eur(urs)} + TVA ${eur(tvaM)}`,'neg')}
   ${kpi('Reste mensuel après provisions',eur(ttc-urs-tvaM),`CA HT ${eur(p.caHT)} − URSSAF ${eur(urs)}`)}
   ${kpi('Net mensuel après achats pro',eur(p.caHT*(1-tx)-p.achats),'CA HT − URSSAF − achats pro')}
   ${kpi('CA HT prévu sur l\'année',eur(proj),`${eur(ytd)} déjà encaissé en ${yr}`)}</div>
  <div class="grid k2" style="margin-top:14px">
   <div class="card"><h2>Trésorerie Qonto sur 6 mois</h2><table><tr><th>Mois</th><th class="n">Solde projeté</th><th class="n">TVA à reverser (cumul)</th><th class="n">Disponible réel</th></tr>
    <tr class="mut"><td>Aujourd'hui</td><td class="n">${eur(p.solde)}</td><td class="n">${eur(p.tvaNow)}</td><td class="n">${eur(p.solde-p.tvaNow)}</td></tr>`+
    rows.map(r=>`<tr><td>${r.k}</td><td class="n">${eur(r.cash)}</td><td class="n">${eur(r.prov)}</td><td class="n"><b class="${r.dispo<0?'neg':''}">${eur(r.dispo)}</b></td></tr>`).join('')+`</table>
    <p class="mut" style="font-size:12px;margin:8px 0 0">Chaque mois : + CA TTC, − URSSAF, − achats pro, − versement perso. La TVA collectée reste dans le solde mais est mise en réserve dans « TVA à reverser ». « Disponible réel » = solde − TVA à reverser.</p></div>
   <div class="card"><h2>Seuils de la micro-entreprise (prestations BNC)</h2>
    ${gauge(`CA HT encaissé ${yr}`,ytd,p.plafond,'Plafond du régime micro, services (2026-2028). Un dépassement une seule année n\'entraîne pas de sortie.')}
    ${gauge(`Projection fin ${yr}`,proj,p.plafond,`Encaissé + ${eur(p.caHT)} × ${12-done} mois restants`)}
    ${gauge(`CA HT ${yr}, seuil de franchise de TVA`,ytd,p.franchise,'Information : tu factures déjà la TVA.')}
    <div class="mut" style="margin-top:8px">CA HT encaissé : ${yr-2} ${eur(caY(yr-2))} · ${yr-1} ${eur(caY(yr-1))} · ${yr} ${eur(ytd)}</div>
    <div class="row" style="margin-top:10px;gap:16px">${inp('plafond','Plafond micro (€)',p.plafond)}${inp('franchise','Seuil franchise TVA (€)',p.franchise)}</div></div></div>
  <div class="card" style="margin-top:14px"><h2>Simulateur de revenu micro-entrepreneur</h2><div class="grid k2">
   <div><div class="row" style="gap:16px">${inp('simCA','Si je facture (CA HT / mois)',sim)}</div>
    <table><tr><td>CA HT facturé / mois</td><td class="n">${eur(sim)}</td><td class="n mut">${eur(sim*12)} / an</td></tr>
     <tr><td>− URSSAF (${String(p.taux).replace('.',',')} %)</td><td class="n neg">−${eur(sim*tx)}</td><td class="n mut">${eur(sim*tx*12)}</td></tr>
     <tr><td>− Achats pro</td><td class="n neg">−${eur(p.achats)}</td><td class="n mut">${eur(p.achats*12)}</td></tr>
     <tr class="tot"><td>Net avant dépenses perso</td><td class="n">${sgn(netSim)}</td><td class="n mut">${eur(netSim*12)}</td></tr>
     <tr class="mut"><td>TVA collectée à reverser (hors revenu)</td><td class="n">${eur(sim*tvr)}</td><td class="n">${eur(sim*tvr*12)}</td></tr></table>
    <p class="mut" style="font-size:12px;margin:6px 0 0">L'impôt sur le revenu est inclus dans l'URSSAF tant que tu es au versement libératoire.</p></div>
   <div><div class="row" style="gap:16px">${inp('target','Net mensuel visé (€)',target)}</div>
    <table><tr><td>CA HT mensuel nécessaire</td><td class="n"><b>${eur(needCA)}</b></td></tr>
     <tr><td>Soit par an</td><td class="n">${eur(needCA*12)}</td></tr>
     <tr><td>Part du plafond micro</td><td class="n ${needCA*12>p.plafond?'neg':''}">${pct(needCA*12/p.plafond)}</td></tr></table>
    <p class="mut" style="font-size:12px;margin:6px 0 0">Net visé + achats pro, divisé par (1 − taux URSSAF).</p></div></div></div>
  <p class="mut" style="font-size:12px">Barèmes (plafond 83 600 €, franchise TVA 37 500 €, cotisations 25,6 %, versement libératoire 2,2 %) relevés sur des sites tiers pour 2026 : vérifie-les sur urssaf.fr et impots.gouv.fr. Estimations indicatives, pas un conseil fiscal.</p>`;
}
// ---------- Contrôles : relevés, déclarations URSSAF, incohérences de factures ----------
const ACCTS=[['qonto','Qonto (pro)'],['ca','Crédit Agricole (perso)']];
const ymOf=d=>d.slice(0,7);
function addM(k,n){let [y,m]=k.split('-').map(Number);m+=n;while(m>12){m-=12;y++;}while(m<1){m+=12;y--;}return y+'-'+String(m).padStart(2,'0');}
function ymRange(a,b){const r=[];for(let k=a;k<=b&&r.length<240;k=addM(k,1))r.push(k);return r;}
function curYm(){const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');}
function daysIn(k){const [y,m]=k.split('-').map(Number);return new Date(y,m,0).getDate();}
function median(a){if(!a.length)return 0;const s=a.slice().sort((x,y)=>x-y);const h=s.length>>1;return s.length%2?s[h]:(s[h-1]+s[h])/2;}
const STS={ok:['Validé','st-ok'],attente:['Présent · à valider','st-wait'],verif:['À vérifier','st-warn'],modif:['Modifié depuis la validation','st-warn'],manque:['Relevé manquant','st-bad'],cours:['Mois en cours','st-mut']};

function stmtList(){
  const cur=curYm(),out={};
  for(const [a] of ACCTS){
    const tx=DB.tx.filter(t=>t.src===a);if(!tx.length){out[a]=[];continue;}
    const ds=tx.map(t=>t.date).sort();const first=ymOf(ds[0]),lastTx=ymOf(ds[ds.length-1]);
    const last=cur>lastTx?cur:lastTx;
    const by={};for(const t of tx)(by[ymOf(t.date)]=by[ymOf(t.date)]||[]).push(t);
    out[a]=ymRange(first,last).map(k=>{
      const l=by[k]||[];const sig={n:l.length,s:Math.round(sum(l,t=>t.amount)*100)};
      const v=(DB.stmt||{})[a+'|'+k];let st,why='';
      if(k===cur&&!v){st='cours';why='Le mois n\'est pas terminé.';}
      else if(v){if(v.n===sig.n&&v.s===sig.s)st='ok';else{st='modif';why=v.n+' opération(s) validée(s), '+sig.n+' aujourd\'hui : un import a changé ce mois.';}}
      else if(!l.length){st='manque';why='Aucune opération ce mois-ci : relevé non importé ?';}
      else{
        const days=l.map(t=>+t.date.slice(8)).sort((x,y)=>x-y);let gap=0;
        for(let i=1;i<days.length;i++)gap=Math.max(gap,days[i]-days[i-1]);
        const endGap=daysIn(k)-days[days.length-1];const hasNext=!!by[addM(k,1)];
        if(l.some(t=>t.pending)){st='verif';why='Des opérations sont encore « en cours ».';}
        else if(gap>14){st='verif';why='Aucune opération pendant '+gap+' jours : relevé partiel ?';}
        else if(hasNext&&endGap>20){st='verif';why='Rien après le '+days[days.length-1]+' du mois : relevé coupé ?';}
        else st='attente';
      }
      return {a,k,st,why,n:l.length};
    });
  }
  return out;
}
function stmtSummary(){
  const L=stmtList();const c={ok:0,attente:0,verif:0,modif:0,manque:0,cours:0};
  for(const a in L)for(const r of L[a])c[r.st]++;
  const total=c.ok+c.attente+c.verif+c.modif+c.manque,todo=c.attente+c.verif+c.modif;
  return {L,c,total,todo,lvl:!total?'none':c.manque?'bad':todo?'warn':'ok'};
}
function stmtSet(a,k){const l=DB.tx.filter(t=>t.src===a&&t.date.startsWith(k));DB.stmt=DB.stmt||{};DB.stmt[a+'|'+k]={n:l.length,s:Math.round(sum(l,t=>t.amount)*100),ts:Date.now()};}
function setStmt(a,k,on){DB.stmt=DB.stmt||{};if(on)stmtSet(a,k);else delete DB.stmt[a+'|'+k];save();render();}
function validateAll(){const S=stmtSummary();let n=0;for(const a in S.L)for(const r of S.L[a])if(r.st==='attente'){stmtSet(a,r.k);n++;}save();render();toast(n+' mois validés');}
function updatePill(){
  const e=document.getElementById('ctlPill');if(!e)return;const S=stmtSummary();
  const m={none:['Relevés : importe tes CSV','st-mut'],ok:['● Relevés complets et validés','st-ok'],
    warn:['● '+S.todo+' mois à valider','st-warn'],bad:['● '+S.c.manque+' relevé'+(S.c.manque>1?'s':'')+' manquant'+(S.c.manque>1?'s':''),'st-bad']}[S.lvl];
  e.textContent=m[0];e.className='pill '+m[1];
}

// Déclarations URSSAF : le CA déclaré doit être HT. On compare ce qui a été payé au CA HT / TTC encaissé.
function perKey(k,f){if(f===3){const [y,m]=k.split('-').map(Number);return y+'-T'+Math.ceil(m/3);}return k;}
function perEnd(k){const m=/^(\d{4})-T(\d)$/.exec(k);return m?m[1]+'-'+String(m[2]*3).padStart(2,'0'):k;}
function declAnalysis(){
  const p=params();const f=p.declFreq===3?3:1;const P={};const get=k=>P[k]=P[k]||{k,ht:0,ttc:0,paid:0};
  for(const t of CL){
    if(t.cat==='Encaissements clients'){const o=get(perKey(ymOf(t.date),f));o.ht+=t.ht;o.ttc+=t.amount;}
    else if(t.cat==='URSSAF'){const o=get(perKey(addM(ymOf(t.date),-1),f));o.paid-=t.amount;}
  }
  const rows=Object.values(P).sort((a,b)=>a.k<b.k?1:-1);
  const dataYm=CL.length?ymOf(maxDate()):curYm();
  const auto=median(rows.filter(r=>r.paid>1&&r.ht>1).map(r=>r.paid/r.ht));
  const ref=p.refTaux>0?p.refTaux/100:auto;let provision=0;
  for(const r of rows){
    r.due=addM(perEnd(r.k),1);const d=DB.decl&&DB.decl[r.k];r.decl=d;r.exp=ref*r.ht;
    if(d!=null&&d!==''){
      if(Math.abs(d-r.ht)<=1){r.st='ok';r.msg='Déclaration conforme (HT).';}
      else if(Math.abs(d-r.ttc)<=1&&r.ttc-r.ht>1){r.st='bad';r.msg='Déclaré en TTC ('+eur(d,2)+') au lieu du HT ('+eur(r.ht,2)+'). Cotisations en trop ≈ '+eur(ref*(d-r.ht),2)+'.';}
      else{r.st='warn';r.msg='Déclaré '+eur(d,2)+' ≠ CA HT encaissé '+eur(r.ht,2)+'.';}
    }else if(r.paid>1&&r.ht>1&&ref>0){
      const dH=Math.abs(r.paid-ref*r.ht)/r.paid,dT=Math.abs(r.paid-ref*r.ttc)/r.paid;
      if(dH<=0.05){r.st='ok';r.msg='Cohérent avec le CA HT.';}
      else if(dT<0.05&&r.ttc-r.ht>0.03*r.ht){r.st='bad';r.msg='Payé '+eur(r.paid,2)+' ≈ taux × TTC (attendu '+eur(r.exp,2)+' sur le HT) : déclaré en TTC ? Trop payé ≈ '+eur(r.paid-r.exp,2)+'.';}
      else{r.st='warn';r.msg='Payé '+eur(r.paid,2)+' pour ≈ '+eur(r.exp,2)+' attendus ('+pct(r.paid/r.ht)+' du HT).';}
    }else if(r.paid>1&&r.ht<=1){r.st='warn';r.msg='URSSAF payée alors qu\'aucun CA n\'est encaissé sur cette période.';}
    else if(r.ht>1&&r.paid<=1){
      if(r.due>=dataYm){r.st='wait';r.msg='À payer d\'ici fin '+r.due+' : ≈ '+eur(r.exp,2)+'.';}
      else{r.st='bad';r.msg='Aucun paiement URSSAF trouvé : ≈ '+eur(r.exp,2)+' attendus.';}
      provision+=r.exp;
    }else{r.st='none';r.msg='Rien à déclarer.';}
    if((r.st==='bad'||r.st==='warn')&&DB.errOk&&DB.errOk['decl|'+r.k])r.st='ign';
  }
  return {rows,ref,auto,f,provision,dataYm};
}
function setDecl(k,v){DB.decl=DB.decl||{};const n=parseFloat(String(v).replace(',','.'));if(isNaN(n))delete DB.decl[k];else DB.decl[k]=n;save();render();}
function ignoreErr(k){DB.errOk=DB.errOk||{};DB.errOk[k]=1;save();render();}
function unIgnore(k){delete DB.errOk[k];save();render();}

const RATES=[0.2,0.1,0.055,0.021];
function invoiceChecks(){
  const inv=CL.filter(t=>t.cat==='Encaissements clients'&&t.src==='qonto');
  const byC={};for(const t of inv){const c=t.key.replace(/\|.*/,'');(byC[c]=byC[c]||[]).push(t);}
  const out=[];
  for(const t of inv){
    if(DB.errOk&&DB.errOk['inv|'+t.id])continue;
    const peers=byC[t.key.replace(/\|.*/,'')];const withTva=peers.filter(x=>Math.abs(x.tva)>0.005).length;const msgs=[];
    if(Math.abs(t.tva)<0.005&&peers.length>1&&withTva/peers.length>=0.5)msgs.push('Aucune TVA sur cette facture alors que '+withTva+' des '+peers.length+' factures de ce client en ont : facture sans TVA, ou montant saisi en HT ?');
    if(t.tva>0.005){
      if(Math.abs(t.ht-t.amount)<0.01)msgs.push('Une TVA de '+eur(t.tva,2)+' est indiquée mais HT = TTC : HT non renseigné, ou TTC saisi dans la colonne HT.');
      else{
        const r=t.tva/t.ht;if(!RATES.some(x=>Math.abs(r-x)<0.004))msgs.push('Taux de TVA inhabituel ('+pct(r)+').');
        if(Math.abs(t.ht+t.tva-t.amount)>0.05)msgs.push('HT + TVA ('+eur(t.ht+t.tva,2)+') ≠ montant encaissé ('+eur(t.amount,2)+').');
      }
    }
    if(msgs.length)out.push({t,msgs});
  }
  return out;
}
function ctlIssues(){
  const S=stmtSummary(),D=declAnalysis(),I=invoiceChecks();
  const dBad=D.rows.filter(r=>r.st==='bad'||r.st==='warn').length;
  return {S,D,I,n:S.c.manque+S.c.verif+S.c.modif+dBad+I.length};
}

// ---------- Frais pro potentiels (TVA récupérable) ----------
const FOREIGN_X=/SUPABASE|VERCEL|DIGITALOCEAN|AMAZON WEB|\bAWS\b|STRIPE|LINKEDIN|FACEBOOK|META ADS/;
const PRO_HINTS=[ // [regex, catégorie pro, taux de TVA récupérable, motif]
 [/ANTHROPIC|CLAUDE|OPENAI|PERPLEXITY|OBSIDIAN|HIGGSFIELD|ARTLIST|TRADINGVIEW|OPUS ?CLIP|MOBBIN|AGILOTEXT|CLEVERBRIDGE|MICROSOFT|GITHUB|RENDER\.COM|NOTION|CANVA|ADOBE|FIGMA|ZAPIER|ELEVENLABS|MIDJOURNEY|CURSOR|OVH|GANDI|SCALEWAY|NAMECHEAP|IONOS|HOSTINGER|SUPABASE|VERCEL|GOOGLE (WORKSPACE|CLOUD|ONE)/,'Logiciels & abonnements pro',0.2,'Logiciel ou service en ligne'],
 [/LENOVO|LDLC|BOULANGER|DARTY|FNAC|APPLE STORE|MATERIEL\.NET|BUREAU VALLEE|CULTURA|AMAZON|AMZN|PHILIPS|NORD PRODUCTS|CDISCOUNT/,'Matériel & équipement',0.2,'Matériel : à garder seulement s\'il sert à ton activité'],
 [/COWORKING|WEWORK|REGUS|DOMICILIATION|IMPRIMERIE|VISTAPRINT|MOO\.COM/,'Autres achats pro',0.2,'Bureau, coworking ou impression'],
 [/LA POSTE|COLISSIMO|CHRONOPOST|MONDIAL RELAY|\bUPS\b|\bDHL\b/,'Autres achats pro',0.2,'Envois et courrier'],
 [/ORANGE|SFR\b|FREE MOBILE|BOUYGUES/,'Autres achats pro',0.2,'Forfait téléphone / internet : seule la part pro est récupérable'],
 [/PEAGE|AUTOROUTE|COFIROUTE|SANEF|APRR|\bAREA\b|A\.R\.E\.A|PARKING|INDIGO|TELPARK/,'Autres achats pro',0.2,'Péage ou parking en déplacement pro'],
 [/HOTEL|IBIS|MERCURE|AIRBNB|BOOKING|HOSTEL|AUBERGE/,'Autres achats pro',0.1,'Hébergement en déplacement pro'],
 [/RESTO|RESTAURANT|BISTRO|BRASSERIE|CAFE|SUSHI|PIZZ|UBER ?EAT|DELIVEROO/,'Autres achats pro',0.1,'Repas d\'affaires (client ou déplacement)'],
 [/SNCF|TRAINLINE|OUIGO|RATP|BLABLACAR|AIR FRANCE|RYANAIR|EASYJET|TRANSAVIA|UBER(?! ?EAT)|BOLT|TAXI/,'Autres achats pro',0,'Transport de personnes : frais pro, mais TVA non récupérable']
];
function hintFor(t){
  const text=norm(t.label+' '+(t.detail||''));
  for(const h of PRO_HINTS)if(h[0].test(text)){const foreign=FOREIGN.test(text)||FOREIGN_X.test(text);return {cat:h[1],rate:foreign?0:h[2],why:h[3],foreign};}
  return null;
}
function proCand(t){
  if(t.amount>-2||(t.group!=='perso'&&t.group!=='todo'))return null;
  if(DB.errOk&&DB.errOk['pc|'+t.id])return null;
  const h=hintFor(t);if(!h)return null;
  return Object.assign({est:Math.round(-t.amount*h.rate/(1+h.rate)*100)/100},h);
}
function reclassPro(id,cat){setOvTx(id,cat);toast('Passé en achat pro : retrouve-le dans Pro › TVA récupérable.');}
function proSection(){
  const c=CL.map(t=>({t,c:proCand(t)})).filter(x=>x.c).sort((a,b)=>b.c.est-a.c.est||(a.t.date<b.t.date?1:-1));
  const tot=sum(c,x=>x.c.est);
  return `<div class="card" style="margin-top:14px"><h2>Frais pro potentiels : dépenses classées perso qui ressemblent à des achats pro</h2>
  <p style="margin:0 0 8px">${c.length?`<b>${c.length} opérations</b> pourraient être des achats pro, pour <b>${eur(tot)}</b> de TVA potentiellement récupérable.`:'Aucune dépense perso ne ressemble à un achat pro pour le moment.'}</p>
  <div class="note">Seule la <b>TVA</b> est récupérable, et seulement si tu as une <b>facture à ton nom d'entreprise</b> qui mentionne la TVA (un ticket de carte ne suffit pas). En micro-entreprise, ces achats ne réduisent <b>pas</b> tes cotisations URSSAF (abattement forfaitaire). Ne passe en achat pro que ce qui sert vraiment à ton activité.</div>
  ${c.length?`<div class="scroll"><table><tr><th>Date</th><th>Cpt</th><th>Fournisseur</th><th class="n">Montant</th><th>Pourquoi</th><th class="n">TVA récupérable</th><th></th></tr>`+
  c.slice(0,150).map(({t,c})=>`<tr><td>${t.date}</td><td>${t.src==='qonto'?'Q':'CA'}</td><td>${esc(t.label)}</td><td class="n">${sgn(t.amount)}</td><td class="mut">${esc(c.why)}${c.foreign?' · fournisseur étranger : pas de TVA française':''}</td><td class="n">${c.est?eur(c.est,2):'–'}</td>
  <td style="white-space:nowrap"><button data-id="${esc(t.id)}" data-cat="${esc(c.cat)}" onclick="reclassPro(this.dataset.id,this.dataset.cat)">Passer en achat pro</button> <button data-k="pc|${esc(t.id)}" onclick="ignoreErr(this.dataset.k)" title="Ne plus proposer">✕</button></td></tr>`).join('')+`</table></div>${c.length>150?`<p class="mut">${c.length-150} autres après celles-ci.</p>`:''}`:''}</div>`;
}
function capitalCard(){
  const s=stats(CL),p=params(),D=declAnalysis();
  const hasBal=(DB.params&&DB.params.solde!=null)||!!(DB.meta&&DB.meta.qBal);
  const tva=Math.max(0,s.tvaDue),urs=D.provision,net=p.solde-tva,net2=net-urs;
  return `<div class="card" style="margin-top:14px;border-left:5px solid var(--acc)"><h2>Capital net : ce qui t'appartient vraiment sur Qonto</h2>
  ${hasBal?'':'<div class="note">Solde Qonto inconnu : importe l\'export Qonto (il contient le solde) ou saisis-le ci-dessous.</div>'}
  <div style="display:flex;gap:28px;flex-wrap:wrap;align-items:flex-end">
   <div><div class="mut">Capital net après TVA</div><div style="font-size:32px;font-weight:700" class="${net<0?'neg':'pos'}">${eur(net)}</div></div>
   <div class="mut">Solde Qonto <b>${eur(p.solde)}</b>${DB.meta&&DB.meta.qBal?' (au '+DB.meta.qBal.date+')':''} − TVA à reverser <b>${eur(tva)}</b></div></div>
  <table style="margin-top:10px"><tr><td>Solde Qonto</td><td class="n">${eur(p.solde)}</td></tr>
   <tr><td>− TVA à reverser à l'État <span class="mut">(${view.tvaDed?'TVA déductible incluse':'sans la TVA déductible : coche la case plus bas'})</span></td><td class="n neg">−${eur(tva)}</td></tr>
   <tr class="tot"><td>= Capital net après TVA</td><td class="n">${sgn(net)}</td></tr>
   <tr class="mut"><td>− URSSAF à provisionner (estimation : taux habituel ${pct(D.ref)} × CA HT non encore payé)</td><td class="n">−${eur(urs)}</td></tr>
   <tr class="tot"><td>= Net après TVA et URSSAF</td><td class="n">${sgn(net2)}</td></tr></table>
  <div class="row" style="margin-top:10px">${inp('solde','Solde Qonto à utiliser (€)',p.solde,hasBal&&DB.meta&&DB.meta.qBal?'lu à la banque, modifiable':'à saisir')}</div></div>`;
}

// ---------- Onglet Contrôles ----------
function stPill(st){const m=STS[st];return `<span class="pill ${m[1]}">${m[0]}</span>`;}
function cellStmt(r){
  if(!r)return '<td class="mut">–</td>';
  const btn=r.st==='ok'?`<button data-a="${r.a}" data-k="${r.k}" onclick="setStmt(this.dataset.a,this.dataset.k,false)">Annuler</button>`
   :r.st==='cours'?'':`<button class="${r.st==='attente'?'primary':''}" data-a="${r.a}" data-k="${r.k}" onclick="setStmt(this.dataset.a,this.dataset.k,true)">${r.n?'Valider':'Valider : mois sans opération'}</button>`;
  return `<td>${stPill(r.st)} <span class="mut">${r.n} opér.</span>${r.why?`<div class="mut" style="font-size:12px">${esc(r.why)}</div>`:''}<div style="margin-top:4px">${btn}</div></td>`;
}
function tabCtl(){
  const {S,D,I}=ctlIssues();
  if(!S.total&&!D.rows.length)return '<div class="card">Importe tes exports Qonto et Crédit Agricole pour lancer les contrôles.</div>';
  const months=[...new Set([].concat(...ACCTS.map(([a])=>S.L[a].map(r=>r.k))))].sort().reverse();
  const get=(a,k)=>S.L[a].find(r=>r.k===k);
  const big={ok:['Tout est bouclé','pos','Tous les mois sont présents et validés.'],warn:[S.todo+' mois à valider','',''],bad:[S.c.manque+' relevé(s) manquant(s)','neg','Importe les exports manquants puis valide chaque mois.'],none:['–','','']}[S.lvl];
  const attente=S.c.attente;
  const dRows=D.rows;const dAlerts=dRows.filter(r=>r.st==='bad'||r.st==='warn').length;
  return `<div class="card" style="border-left:5px solid ${S.lvl==='ok'?'var(--pos)':S.lvl==='bad'?'var(--neg)':'var(--g-perso)'}"><h2>1. Clôture des relevés bancaires</h2>
   <div style="display:flex;gap:28px;flex-wrap:wrap;align-items:flex-end"><div><div style="font-size:26px;font-weight:700" class="${big[1]}">${S.lvl==='ok'?'● ':''}${big[0]}</div><div class="mut">${big[2]}</div></div>
    <div class="mut">${S.c.ok} validés · ${S.c.attente} à valider · ${S.c.verif+S.c.modif} à vérifier · ${S.c.manque} manquants${S.c.cours?' · '+S.c.cours+' en cours':''}</div>
    ${attente?`<button class="primary" onclick="validateAll()">Valider les ${attente} mois présents sans alerte</button>`:''}</div>
   <p class="mut" style="font-size:12px;margin:8px 0">Un mois est <b>manquant</b> s'il n'a aucune opération entre le premier et le dernier mois importés. Il passe au <b>vert</b> quand tu le valides. Si tu importes ensuite de nouvelles opérations pour ce mois, il repasse en « modifié » pour que tu le revérifies.</p>
   <div class="scroll"><table><tr><th>Mois</th><th>Qonto (pro)</th><th>Crédit Agricole (perso)</th></tr>`+
   months.map(k=>`<tr><td><b>${k}</b></td>${cellStmt(get('qonto',k))}${cellStmt(get('ca',k))}</tr>`).join('')+`</table></div></div>

  <div class="card" style="margin-top:14px;border-left:5px solid ${D.rows.some(r=>r.st==='bad')?'var(--neg)':dAlerts?'var(--g-perso)':'var(--pos)'}"><h2>2. Déclarations URSSAF : HT ou TTC ?</h2>
   <p style="margin:0 0 8px">Le chiffre d'affaires à déclarer est le <b>HT</b>. On compare ce que tu as <b>payé</b> à l'URSSAF avec le taux habituel appliqué au CA HT, puis au CA TTC. Pour une vérification exacte, saisis le montant que tu as réellement déclaré.</p>
   <div class="row" style="gap:16px"><label style="display:flex;flex-direction:column;font-size:12px;color:var(--mut);gap:3px">Fréquence de déclaration<select onchange="setParam('declFreq',this.value)"><option value="1" ${D.f===1?'selected':''}>Mensuelle</option><option value="3" ${D.f===3?'selected':''}>Trimestrielle</option></select></label>
    ${inp('refTaux','Taux de référence (%)',D.ref*100,D.auto&&!(DB.params&&DB.params.refTaux>0)?'calculé : médiane de tes paiements':'saisi à la main')}
    ${DB.params&&DB.params.refTaux>0?'<button onclick="setParam(\'refTaux\',\'\')">Revenir au calcul auto</button>':''}</div>
   <div class="scroll" style="margin-top:8px"><table><tr><th>Période</th><th class="n">CA HT encaissé</th><th class="n">CA TTC</th><th class="n">URSSAF payée</th><th class="n">Attendu (HT)</th><th class="n">CA déclaré (optionnel)</th><th>Verdict</th></tr>`+
   dRows.map(r=>{const cls={ok:'st-ok',bad:'st-bad',warn:'st-warn',wait:'st-wait',none:'st-mut',ign:'st-mut'}[r.st];const lab={ok:'OK',bad:'Erreur probable',warn:'À vérifier',wait:'À venir',none:'–',ign:'Ignoré'}[r.st];
    return `<tr><td><b>${r.k}</b></td><td class="n">${eur(r.ht,2)}</td><td class="n mut">${eur(r.ttc,2)}</td><td class="n">${eur(r.paid,2)}</td><td class="n">${r.ht>0?eur(r.exp,2):'–'}</td>
    <td class="n"><input type="number" step="any" value="${r.decl!=null?r.decl:''}" placeholder="–" style="width:110px" data-k="${r.k}" onchange="setDecl(this.dataset.k,this.value)"></td>
    <td><span class="pill ${cls}">${lab}</span> <span class="mut" style="font-size:12px">${esc(r.msg)}</span>${r.st==='bad'||r.st==='warn'?` <button data-k="decl|${r.k}" onclick="ignoreErr(this.dataset.k)">Ignorer</button>`:r.st==='ign'?` <button data-k="decl|${r.k}" onclick="unIgnore(this.dataset.k)">Rétablir</button>`:''}</td></tr>`;}).join('')+`</table></div>
   <p class="mut" style="font-size:12px;margin:8px 0 0">Hypothèse : le paiement du mois M concerne le CA du mois M−1 (ou du trimestre précédent). Si tu paies autrement, un « À vérifier » peut être un faux positif : ignore-le. Un trop-payé en TTC se régularise dans ton espace URSSAF en corrigeant la déclaration.</p></div>

  <div class="card" style="margin-top:14px;border-left:5px solid ${I.length?'var(--g-perso)':'var(--pos)'}"><h2>3. Incohérences sur les factures encaissées (TVA / HT / TTC)</h2>
   ${I.length?`<div class="scroll"><table><tr><th>Date</th><th>Client</th><th class="n">TTC</th><th class="n">HT</th><th class="n">TVA</th><th>Problème</th><th></th></tr>`+
   I.map(({t,msgs})=>`<tr><td>${t.date}</td><td>${esc(t.label)}</td><td class="n">${eur(t.amount,2)}</td><td class="n">${eur(t.ht,2)}</td><td class="n">${eur(t.tva,2)}</td><td>${msgs.map(esc).join('<br>')}</td><td><button data-k="inv|${esc(t.id)}" onclick="ignoreErr(this.dataset.k)">Ignorer</button></td></tr>`).join('')+`</table></div>`:'<p class="pos" style="margin:0">Aucune incohérence détectée sur les factures encaissées.</p>'}</div>`;
}

// ---------- Guide et visite guidée ----------
const TOUR=[
 {tab:'syn',t:'Bienvenue dans Budget réel',h:'Cette page réunit ton compte pro <b>Qonto</b> et ton compte perso <b>Crédit Agricole</b> à partir de tes relevés PDF et de tes exports CSV. Tes données sont enregistrées dans ta base privée, les mêmes sur ton Mac et ton téléphone. Cette visite dure 2 minutes : tu peux la rouvrir avec « ? Guide » en haut.'},
 {tab:'syn',t:'1. Importer tes données',h:'Chaque mois, importe ton relevé <b>PDF du Crédit Agricole</b> et l\'export CSV de Qonto avec <b>Importer un dossier</b> (ou « Importer des fichiers »). Les opérations déjà connues sont ignorées : tu peux réimporter sans risque.'},
 {tab:'rap',t:'Rappels',h:'L\'onglet <b>Rappels</b> signale un mois sans facture, une déclaration URSSAF à faire et les frais pro à envoyer à JUMP. Tu peux aussi ajouter ces échéances à ton agenda.'},
 {tab:'ctl',t:'2. Clôturer chaque mois',h:'L\'onglet <b>Contrôles</b> repère les mois <b>sans relevé</b> (rouge), les mois <b>présents à valider</b> (bleu), les mois <b>à vérifier</b> (orange : trou de plusieurs jours, opérations « en cours »). Clique sur <b>Valider</b> quand tu as vérifié : le mois passe au <b>vert</b>. Le voyant en haut de page devient vert quand tout est bouclé.'},
 {tab:'ctl',t:'3. Déclarations : HT ou TTC ?',h:'Ton chiffre d\'affaires doit être déclaré en <b>HT</b>. Le 2e bloc compare ce que tu as payé à l\'URSSAF avec le CA HT et TTC encaissé. Un paiement proche du taux × TTC signale une <b>erreur probable</b> et le trop-payé estimé. Tu peux saisir le montant déclaré pour une vérification exacte.'},
 {tab:'ctl',t:'4. Incohérences de factures',h:'Le 3e bloc liste les factures encaissées dont la TVA paraît bizarre : TVA absente chez un client habituellement facturé avec TVA, taux inhabituel, HT = TTC… « Ignorer » masque un faux positif.'},
 {tab:'pro',t:'5. La TVA à reverser',h:'<b>TVA collectée</b> = TVA incluse dans les factures encaissées. <b>TVA à reverser</b> = collectée − déjà versée au SIE (− TVA déductible si tu coches la case). C\'est de l\'argent qui n\'est pas à toi : il est provisionné.'},
 {tab:'pro',t:'6. Capital net',h:'Le bloc <b>Capital net</b> soustrait la TVA à reverser de ton solde Qonto : c\'est ce qui t\'appartient vraiment. La ligne suivante retire aussi une estimation de l\'URSSAF non encore payée.'},
 {tab:'pro',t:'7. Frais pro potentiels',h:'L\'app repère les dépenses classées <b>perso</b> qui ressemblent à des achats pro (logiciels, matériel, péages, repas d\'affaires…) et estime la <b>TVA récupérable</b>. « Passer en achat pro » les reclasse ; la TVA n\'est récupérable qu\'avec une facture à ton nom d\'entreprise.'},
 {tab:'todo',t:'8. Valider les classements',h:'Les opérations ambiguës arrivent dans <b>À valider</b>. Ton choix s\'applique à tous les achats du même marchand et il est mémorisé.'},
 {tab:'prev',t:'9. Prévisions',h:'Projection de trésorerie sur 6 mois, jauges de plafond micro et simulateur de revenu. Les champs sont modifiables.'},
 {tab:'guide',t:'10. Ta routine mensuelle',h:'Le dernier onglet, <b>Guide</b>, résume la routine en 5 étapes et explique le vocabulaire. Bonne gestion !'}
];
let tour={i:-1};
function startTour(i){tour.i=i||0;showTour();}
function closeTour(done){const d=document.getElementById('tourBox');if(d)d.remove();tour.i=-1;if(done){try{localStorage.setItem('br_tour','1');}catch(e){}}}
function showTour(){
  const old=document.getElementById('tourBox');if(old)old.remove();if(tour.i<0)return;
  const s=TOUR[tour.i];if(s.tab&&view.tab!==s.tab){view.tab=s.tab;render();window.scrollTo(0,0);}
  const d=document.createElement('div');d.id='tourBox';
  d.innerHTML=`<div class="mut" style="font-size:12px">Étape ${tour.i+1} / ${TOUR.length}</div><h3 style="margin:4px 0 6px">${s.t}</h3><div style="font-size:13px">${s.h}</div>
   <div class="row" style="margin:12px 0 0"><button ${tour.i?'':'disabled'} onclick="tour.i--;showTour()">Précédent</button>${tour.i<TOUR.length-1?'<button class="primary" onclick="tour.i++;showTour()">Suivant</button>':'<button class="primary" onclick="closeTour(true)">Terminer</button>'}<button onclick="closeTour(true)">Fermer</button></div>`;
  document.body.appendChild(d);
}
function tabGuide(){
  return `<div class="card"><h2>Ta routine mensuelle (5 minutes)</h2><ol style="margin:0;padding-left:20px;line-height:1.9">
   <li>Récupère le relevé PDF du Crédit Agricole et l'export CSV de Qonto du mois écoulé, puis <b>importe-les</b>.</li>
   <li>Onglet <b>Contrôles</b> : aucun relevé manquant ? Clique sur <b>Valider</b> pour chaque mois : le voyant passe au vert.</li>
   <li>Dans le même onglet : paiement URSSAF cohérent avec le CA <b>HT</b> ? Aucune facture signalée ?</li>
   <li>Onglet <b>À valider</b> : classe les nouvelles opérations ambiguës.</li>
   <li>Onglet <b>Pro</b> : regarde la TVA à reverser et le capital net, puis les frais pro potentiels (garde les factures !).</li></ol>
   <div class="row" style="margin-top:12px"><button class="primary" onclick="startTour(0)">Lancer la visite guidée</button></div></div>
  <div class="grid k2" style="margin-top:14px"><div class="card"><h2>Vocabulaire</h2><table>
   <tr><td><b>HT / TTC</b></td><td>Hors taxes / toutes taxes comprises. TTC = HT + TVA. Le CA se déclare en HT.</td></tr>
   <tr><td><b>TVA collectée</b></td><td>TVA contenue dans les factures que tu as encaissées. Elle appartient à l'État.</td></tr>
   <tr><td><b>TVA déductible</b></td><td>TVA payée sur tes achats pro (avec facture à ton nom), à retirer de la TVA à reverser.</td></tr>
   <tr><td><b>Capital net</b></td><td>Solde Qonto − TVA à reverser : l'argent qui t'appartient vraiment.</td></tr>
   <tr><td><b>Relevé validé</b></td><td>Mois dont tu as vérifié l'import : voyant vert.</td></tr>
   <tr><td><b>Versement libératoire</b></td><td>Impôt sur le revenu payé avec les cotisations URSSAF, en % du CA.</td></tr></table></div>
  <div class="card"><h2>À savoir</h2><ul style="margin:0;padding-left:18px;line-height:1.7">
   <li>Les détections sont des <b>aides</b> : elles peuvent se tromper (paiement tardif, ACRE, facture particulière). Utilise « Ignorer ».</li>
   <li>En micro-entreprise, tes achats pro ne réduisent <b>ni</b> l'URSSAF <b>ni</b> l'impôt : seule la TVA est récupérable.</li>
   <li>Tes validations et tes saisies sont enregistrées dans ta base privée : tu les retrouves sur ton Mac et ton téléphone. Un bandeau rouge s'affiche si un enregistrement échoue.</li>
   <li>Estimations indicatives, pas un conseil fiscal : vérifie sur urssaf.fr et impots.gouv.fr.</li></ul></div></div>`;
}
function capKpi(){const sa=stats(CL),p=params();const tva=Math.max(0,sa.tvaDue);const n=p.solde-tva;return kpi('Capital net après TVA',eur(n),`Solde Qonto ${eur(p.solde)} − TVA à reverser ${eur(tva)}`,n<0?'neg':'');}
function bd(k,nTodo){const n=k==='todo'?nTodo:k==='ctl'?ctlIssues().n:k==='rap'?alerts().length:0;return n?`<span class="badge">${n}</span>`:'';}
// ---------- Rappels : facture mensuelle, URSSAF, frais JUMP, agenda ----------
const MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const ymLabel=k=>MOIS[+k.slice(5,7)-1]+' '+k.slice(0,4);
const ymAdd=(k,n)=>{const d=new Date(+k.slice(0,4),+k.slice(5,7)-1+n,1);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');};
const todayYM=()=>{const t=new Date();return t.getFullYear()+'-'+String(t.getMonth()+1).padStart(2,'0');};
function setFlag(map,k,v){DB[map]=DB[map]||{};if(v)DB[map][k]=true;else delete DB[map][k];save();render();}
function invoiceRows(){
  const cur=todayYM(),rev=CL.filter(x=>x.cat==='Encaissements clients');const rows=[];
  for(let i=11;i>=0;i--){const k=ymAdd(cur,-i);const r=rev.filter(x=>x.date.startsWith(k));
    rows.push({k,n:r.length,sum:sum(r,x=>x.amount),clients:[...new Set(r.map(x=>x.label))],ticked:!!(DB.inv&&DB.inv[k])});}
  return rows;
}
function expectedClients(){// clients ayant payé au moins 3 des 6 derniers mois écoulés
  const cur=todayYM(),rev=CL.filter(x=>x.cat==='Encaissements clients'),cnt={};
  for(let i=1;i<=6;i++){const k=ymAdd(cur,-i);for(const n of new Set(rev.filter(x=>x.date.startsWith(k)).map(x=>x.label)))cnt[n]=(cnt[n]||0)+1;}
  return Object.keys(cnt).filter(n=>cnt[n]>=3);
}
function jumpItems(){
  const lim=view.jump==='all'?'':ymAdd(todayYM(),-3)+'-01';
  return CL.filter(t=>t.group==='pro'&&t.amount<0&&t.date>=lim&&!(DB.sent&&DB.sent[t.id]));
}
function alerts(){
  const A=bankAlerts();if(!CL.length)return A;const p=params(),t=new Date(),cur=todayYM(),prev=ymAdd(cur,-1),day=t.getDate();
  const inv=invoiceRows(),byK=Object.fromEntries(inv.map(r=>[r.k,r]));
  const ok=r=>r&&(r.n>0||r.ticked);
  if(!ok(byK[cur])&&day>=p.invDay)A.push({lvl:'neg',txt:`Aucune facture ni encaissement pour ${ymLabel(cur)} (alerte à partir du ${p.invDay}).`});
  if(!ok(byK[prev]))A.push({lvl:'neg',txt:`Aucune facture ni encaissement pour ${ymLabel(prev)}.`});
  const due=new Date(t.getFullYear(),t.getMonth()+1,0).getDate()-day;// jours avant fin de mois
  if(!(DB.urs&&DB.urs[prev])&&due<=7)A.push({lvl:'neg',txt:`Déclaration URSSAF du CA de ${ymLabel(prev)} à faire avant le dernier jour du mois (${due} jour${due>1?'s':''}).`});
  const nj=jumpItems().filter(x=>x.date.startsWith(prev)).length;
  if(nj&&day>=p.jumpDay)A.push({lvl:'warn',txt:`${nj} frais pro de ${ymLabel(prev)} à envoyer à JUMP.`});
  const md=maxDate();if(md&&(t-new Date(md))/864e5>10)A.push({lvl:'warn',txt:`Données bancaires arrêtées au ${md} : récupère tes dernières opérations (« Banques » ou import de fichiers) pour des alertes fiables.`});
  return A;
}
function alertsHtml(){const A=alerts();if(!A.length)return '';
  return `<div class="card" style="margin-top:14px;border-left:5px solid var(--neg)"><h2>À faire</h2>${A.map(a=>`<div style="margin:4px 0">${a.lvl==='neg'?'🔴':'🟠'} ${esc(a.txt)}</div>`).join('')}<a href="#" onclick="setTab('rap');return false">Ouvrir les rappels</a></div>`;}
function icsDate(d){return d.getFullYear()+String(d.getMonth()+1).padStart(2,'0')+String(d.getDate()).padStart(2,'0');}
function nextDay(day){const t=new Date();let d=new Date(t.getFullYear(),t.getMonth(),Math.min(day,28));if(d<new Date(t.getFullYear(),t.getMonth(),t.getDate()))d=new Date(t.getFullYear(),t.getMonth()+1,Math.min(day,28));return d;}
function exportICS(){
  const p=params(),stamp=new Date().toISOString().replace(/[-:]/g,'').slice(0,15)+'Z';
  const ev=(uid,title,desc,start,rule)=>['BEGIN:VEVENT','UID:'+uid+'@budget-reel','DTSTAMP:'+stamp,'DTSTART;VALUE=DATE:'+icsDate(start),'RRULE:'+rule,'SUMMARY:'+title,'DESCRIPTION:'+desc,
    'BEGIN:VALARM','ACTION:DISPLAY','DESCRIPTION:'+title,'TRIGGER:PT9H','END:VALARM','END:VEVENT'];
  let L=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Budget reel//FR','CALSCALE:GREGORIAN'];
  L=L.concat(ev('facture','Facturer le mois','Envoyer la facture du mois au client.',nextDay(p.invDay),'FREQ=MONTHLY;COUNT=24'));
  L=L.concat(ev('urssaf','Déclarer le CA à l\'URSSAF','Déclaration mensuelle du CA du mois précédent (avant la fin du mois).',nextDay(p.ursDay),'FREQ=MONTHLY;COUNT=24'));
  L=L.concat(ev('jump','Envoyer les frais pro à JUMP','Ouvrir Budget réel > Rappels > Frais à envoyer à JUMP.',nextDay(p.jumpDay),'FREQ=MONTHLY;COUNT=24'));
  if(p.tvaFreq>0)L=L.concat(ev('tva','Déclarer et payer la TVA','Vérifier le montant dans Budget réel > Pro > TVA.',nextDay(p.tvaDay),'FREQ=MONTHLY;INTERVAL='+(p.tvaFreq===1?1:3)+';COUNT=24'));
  L.push('END:VCALENDAR');download('rappels-budget-reel.ics',L.join('\r\n'),'text/calendar');
}
function jumpText(items){const by={};for(const t of items)(by[t.date.slice(0,7)]=by[t.date.slice(0,7)]||[]).push(t);
  return Object.keys(by).sort().map(k=>ymLabel(k)+'\n'+by[k].sort((a,b)=>a.date<b.date?-1:1).map(t=>`- ${t.date} · ${t.label} · ${(-t.amount).toFixed(2).replace('.',',')} € TTC${t.tva?' (TVA '+Math.abs(t.tva).toFixed(2).replace('.',',')+' €)':''}`).join('\n')).join('\n\n');}
async function copyJump(){const it=jumpItems();const s='Frais professionnels à transmettre\n\n'+jumpText(it);
  try{await navigator.clipboard.writeText(s);toast('Liste copiée ('+it.length+' frais)');}catch(e){prompt('Copie la liste :',s);}}
function jumpCSV(){const it=jumpItems().sort((a,b)=>a.date<b.date?-1:1);
  download('frais-pro-jump.csv','\uFEFFdate;fournisseur;categorie;ttc;tva;justificatif\n'+it.map(t=>[t.date,'"'+t.label.replace(/"/g,'""')+'"',t.cat,String(-t.amount).replace('.',','),String(Math.abs(t.tva)).replace('.',','),t.src==='qonto'?(t.just?'oui':'manquant'):'à fournir'].join(';')).join('\n'),'text/csv');}
function markAllSent(){for(const t of jumpItems())DB.sent[t.id]=true;save();render();}
function tabRap(){
  const p=params(),cur=todayYM(),inv=invoiceRows().reverse(),exp=expectedClients(),jl=jumpItems().sort((a,b)=>a.date<b.date?1:-1);
  const A=alerts(),prev=ymAdd(cur,-1);const nsel=(k,l,v,opts)=>`<label style="display:flex;flex-direction:column;font-size:12px;color:var(--mut);gap:3px">${l}<select onchange="setParam('${k}',this.value)">${opts.map(o=>`<option value="${o[0]}" ${+v===o[0]?'selected':''}>${o[1]}</option>`).join('')}</select></label>`;
  return `${A.length?`<div class="card" style="border-left:5px solid var(--neg)"><h2>Alertes en cours</h2>${A.map(a=>`<div style="margin:4px 0">${a.lvl==='neg'?'🔴':'🟠'} ${esc(a.txt)}</div>`).join('')}</div>`:'<div class="card" style="border-left:5px solid var(--pos)">✅ Aucune alerte en cours.</div>'}
  <div class="grid k2" style="margin-top:14px">
  <div class="card"><h2>Facturation : 1 mois = 1 facture</h2><p class="mut" style="font-size:12px;margin:0 0 8px">Un mois est « OK » si un encaissement client est arrivé, ou si tu coches « facture envoyée » (facture émise mais pas encore payée).</p>
   <table><tr><th>Mois</th><th>Statut</th><th class="n">Encaissé</th><th>Facture envoyée</th></tr>`+
   inv.map(r=>{const ok=r.n>0||r.ticked,future=r.k===cur&&new Date().getDate()<p.invDay;
     return `<tr><td>${ymLabel(r.k)}</td><td>${ok?'✅ '+(r.n?r.clients.map(esc).join(', '):'envoyée'):future?'⏳ en attente':'🔴 aucune facture'}</td><td class="n">${r.n?eur(r.sum):'–'}</td><td><input type="checkbox" data-k="${r.k}" ${r.ticked?'checked':''} onchange="setFlag('inv',this.dataset.k,this.checked)"></td></tr>`;}).join('')+`</table>
   ${exp.length?`<p class="mut" style="font-size:12px;margin:8px 0 0">Clients réguliers : ${exp.map(esc).join(', ')}. ${exp.filter(n=>!CL.some(x=>x.cat==='Encaissements clients'&&x.label===n&&x.date.startsWith(cur))).map(n=>'<b>'+esc(n)+'</b> pas encore payé en '+ymLabel(cur)).join(' · ')}</p>`:''}</div>
  <div class="card"><h2>URSSAF : déclaration mensuelle du CA</h2><p class="mut" style="font-size:12px;margin:0 0 8px">Le CA d'un mois se déclare avant la fin du mois suivant. Coche quand c'est fait.</p>
   <table><tr><th>CA du mois</th><th>À déclarer avant le</th><th>Déclaré</th></tr>`+
   [0,1,2,3,4,5].map(i=>ymAdd(prev,-i)).map(k=>{const n=ymAdd(k,2),dl=new Date(+n.slice(0,4),+n.slice(5,7)-1,0);const done=!!(DB.urs&&DB.urs[k]);const late=!done&&dl<new Date();
     return `<tr><td>${ymLabel(k)}</td><td>${dl.toLocaleDateString('fr-FR')}</td><td><input type="checkbox" data-k="${k}" ${done?'checked':''} onchange="setFlag('urs',this.dataset.k,this.checked)"> ${late?'<span class="neg">en retard ?</span>':''}</td></tr>`;}).join('')+`</table></div></div>
  <div class="card" style="margin-top:14px"><h2>Frais pro à envoyer à JUMP</h2>
   <div class="row"><select onchange="view.jump=this.value;render()"><option value="3m" ${view.jump!=='all'?'selected':''}>3 derniers mois</option><option value="all" ${view.jump==='all'?'selected':''}>Tout l'historique</option></select>
   <button onclick="copyJump()">Copier la liste</button><button onclick="jumpCSV()">Télécharger (CSV)</button><button onclick="markAllSent()">Tout marquer comme envoyé</button><span class="mut">${jl.length} frais · ${eur(sum(jl,t=>-t.amount))} TTC</span></div>
   <div class="scroll"><table><tr><th>Envoyé</th><th>Date</th><th>Fournisseur</th><th>Catégorie</th><th class="n">TTC</th><th class="n">TVA</th><th>Justificatif</th></tr>`+
   jl.slice(0,300).map(t=>`<tr><td><input type="checkbox" data-k="${esc(t.id)}" onchange="setFlag('sent',this.dataset.k,this.checked)"></td><td>${t.date}</td><td>${esc(t.label)}</td><td class="mut">${esc(t.cat)}</td><td class="n">${eur(-t.amount,2)}</td><td class="n mut">${t.tva?eur(Math.abs(t.tva),2):''}</td><td>${t.src==='qonto'?(t.just?'📎':'<span class="neg">manquant</span>'):'<span class="mut">à fournir</span>'}</td></tr>`).join('')+`</table></div>
   <p class="mut" style="font-size:12px;margin:8px 0 0">Liste = achats classés « pro » non cochés. Un achat perso classé pro par erreur se corrige dans Transactions. La colonne justificatif vient de Qonto (ré-importe le CSV après avoir joint tes factures).</p></div>
  <div class="card" style="margin-top:14px"><h2>Rappels dans ton agenda (Mac et iPhone)</h2>
   <div class="row" style="gap:16px">${inp('invDay','Facturer le (jour du mois)',p.invDay)}${inp('ursDay','Déclarer URSSAF le',p.ursDay)}${inp('jumpDay','Frais JUMP le',p.jumpDay)}${nsel('tvaFreq','Déclaration TVA',p.tvaFreq,[[0,'Aucun rappel'],[1,'Mensuelle'],[3,'Trimestrielle']])}${p.tvaFreq?inp('tvaDay','TVA le',p.tvaDay):''}</div>
   <p style="margin:10px 0"><button class="primary" onclick="exportICS()">Télécharger les rappels (.ics)</button></p>
   <p class="mut" style="font-size:12px;margin:0">Ouvre le fichier : Calendrier (Mac) ou Fichiers (iPhone) propose de l'ajouter. Les rappels reviennent chaque mois pendant 2 ans, avec une alerte à 9 h. Les alertes ci-dessus se mettent à jour à chaque ouverture de l'application.</p></div>`;
}
const TABS=[['syn','Synthèse'],['rap','Rappels'],['ctl','Contrôles'],['pro','Pro : CA, URSSAF, TVA'],['prev','Prévisions'],['perso','Perso'],['inv','Investissements'],['todo','À valider'],['tx','Transactions'],['guide','Guide']];
function render(keepFocus){
  document.body.classList.toggle('locked',!sync.ready);
  const ab=document.getElementById('acctBtn');if(ab)ab.textContent=(sync.user&&sync.user.email)||'Mon compte';
  if(!sync.ready){document.getElementById('app').innerHTML=gateHtml();return;}
  recompute();const L=sel();
  const ps=document.getElementById('fPeriod');const years=[...new Set(CL.map(t=>t.date.slice(0,4)))].sort().reverse();
  ps.innerHTML='<option value="all">Toute la période</option><option value="ttm">12 derniers mois</option>'+years.map(y=>`<option value="${y}">${y}</option>`).join('');ps.value=view.period;
  document.getElementById('fAcct').value=view.acct;
  const nTodo=CL.filter(t=>t.review).length;updatePill();
  document.getElementById('nav').innerHTML=TABS.map(([k,n])=>`<button class="${view.tab===k?'on':''}" onclick="setTab('${k}')">${n}${bd(k,nTodo)}</button>`).join('');
  const app=document.getElementById('app');
  if(!DB.tx.length){app.innerHTML=`<div class="drop" id="drop"><h2 style="color:var(--ink)">Glisse ici tes relevés</h2><p>Tes relevés <b>PDF du Crédit Agricole</b> (ou l'export CSV) et l'export CSV de <b>Qonto</b> (Transactions → Exporter → CSV). Les opérations sont enregistrées dans ta base privée.</p><p class="folder">Le plus simple : clique sur « Importer un dossier » et choisis le dossier de tes relevés. Les PDF et les CSV sont lus automatiquement.</p><p>Tu viens de l'ancienne page ? <a href="#" onclick="document.getElementById('rulesFile').click();return false">Importe ton fichier JSON</a>.</p><button class="primary folder" onclick="importFolder()">Importer un dossier</button> <button onclick="document.getElementById('file').click()">Choisir des fichiers</button></div>`;return;}
  const f={syn:tabSyn,rap:tabRap,ctl:tabCtl,pro:tabPro,prev:tabPrev,perso:tabPerso,inv:tabInv,todo:tabTodo,tx:tabTx,guide:tabGuide}[view.tab];
  const st=keepFocus&&document.activeElement&&document.activeElement.type==='search'?document.activeElement.selectionStart:null;
  app.innerHTML=f(L);
  if(st!==null){const i=app.querySelector('input[type=search]');if(i){i.focus();i.setSelectionRange(st,st);}}
}
function setTab(t){view.tab=t;render();window.scrollTo(0,0);const b=document.querySelector('nav .on'),n=document.getElementById('nav');if(b)n.scrollLeft=b.offsetLeft-(n.clientWidth-b.offsetWidth)/2;}
function goCat(c){view.tab='tx';view.cat=c;view.g='';view.q='';render();}
function setOv(key,cat){DB.ov[key]=cat;save();render();}
function setOvTx(id,cat){DB.ov[id]=cat;save();render();}

// ---------- Import / export ----------
// solde le plus récent, quelle que soit sa source
const setBal=(k,b)=>{if(b&&(!DB.meta[k]||b.date>=DB.meta[k].date))DB.meta[k]={date:b.date,bal:b.bal};};
async function importFiles(files){
  if(!sync.ready){toast('Connecte-toi avant d\'importer.');return;}
  files=files.filter(f=>!f.name.startsWith('._'));if(!files.length)return;
  const js=files.find(f=>/\.json$/i.test(f.name));if(js){importBackup(await js.text());return;}
  let a={qonto:0,ca:0,dup:0,maj:0},bad=[],seen=0;const rel=[],csv=[];
  // 1. lecture de tous les fichiers, sans rien modifier
  for(const [i,f] of files.entries()){
    let buf;try{buf=await f.arrayBuffer();}catch(e){bad.push(f.name+' : fichier illisible');continue;}
    if(isPdf(f.name,buf)){
      if(files.length>1)setStatus('Lecture des fichiers… '+(i+1)+'/'+files.length);
      try{const r=await readPdf(buf);if(r.err)bad.push(f.name+' : '+r.err);else for(const s of r.releves)rel.push(Object.assign(s,{file:f.name}));}
      catch(e){bad.push(f.name+' : '+(/password/i.test(e.name+e.message)?'PDF protégé par un mot de passe':/import|fetch|module/i.test(e.message)?'lecteur PDF non chargé, vérifie ta connexion':'PDF illisible'));}
      continue;}
    const text=decodeBuffer(buf),src=detectSource(text);if(!src){bad.push(f.name+' : fichier non reconnu');continue;}
    csv.push([src,src==='qonto'?parseQonto(text):parseCA(text)]);
  }
  if(!sync.ready)return;
  // 2. CSV
  const known=new Map(DB.tx.map(t=>[t.id,t]));
  for(const [src,tx] of csv){seen++;
    setBal(src==='qonto'?'qBal':'caBal',tx.lastBal);
    const fromPdf=src==='ca'?tally(DB.tx.filter(t=>t.src==='ca'&&!t.id.startsWith('c|'))):null;
    for(const t of tx){const o=known.get(t.id);
      if(o){a.dup++;let m=false;if(t.just&&!o.just){o.just=true;m=true;}if(o.pending&&!t.pending){o.pending=false;m=true;}if(m)a.maj++;continue;}// justificatif ajouté ou opération passée depuis le dernier import
      if(fromPdf&&take(fromPdf,t)){a.dup++;continue;}// déjà lue dans un relevé PDF ou récupérée à la banque
      known.set(t.id,t);DB.tx.push(t);a[src]++;}
  }
  // 3. relevés PDF, du plus ancien au plus récent
  const done=new Set(),fromCsv=tally(DB.tx.filter(t=>t.src==='ca'&&!t.id.startsWith('p|')));
  rel.sort((x,y)=>x.ancien.date<y.ancien.date?-1:1);
  for(const s of rel){
    if(!s.cheque){s.res='Ignoré (épargne)';continue;}
    if(s.ecart){s.res='NON importé : '+s.ecart;s.ko=true;continue;}
    const k=s.num+s.nouveau.date;if(done.has(k)){s.res='Ignoré (doublon)';continue;}done.add(k);seen++;
    s.neuf=0;for(const t of releveTx(s)){if(known.has(t.id)||take(fromCsv,t)){a.dup++;continue;}known.set(t.id,t);DB.tx.push(t);a.ca++;s.neuf++;}
    s.res='✅ Vérifié';setBal('caBal',s.nouveau);
  }
  const ok=seen?(save(),render(),await push()):true;if(!seen)setStatus('');
  const sum1=`${a.qonto} opérations Qonto, ${a.ca} Crédit Agricole (${a.dup} déjà présentes${a.maj?', dont '+a.maj+' mises à jour':''})`;
  if(rel.length||bad.length)openBox(importReport(rel,bad,ok&&seen?'Importé et enregistré : '+sum1:seen?'':'Aucune opération importée.'));
  else if(ok)toast('Importé et enregistré : '+sum1);
}
const frDate=d=>d?d.split('-').reverse().join('/'):'?';
function importReport(rel,bad,msg){
  const rang=s=>s.ko?0:s.neuf==null?2:1;// en tête ce qui pose problème, à la fin ce qui est ignoré
  const chq=[...new Map(rel.filter(s=>s.cheque&&s.nouveau).map(s=>[s.nouveau.date,s])).values()],gaps=[];
  for(let i=1;i<chq.length;i++)if(chq[i].ancien.date>chq[i-1].nouveau.date)gaps.push(`du ${frDate(chq[i-1].nouveau.date)} au ${frDate(chq[i].ancien.date)}`);
  return `<h2>Résultat de l'import</h2>${msg?`<p><b>${esc(msg)}</b></p>`:`<p class="neg"><b>L'enregistrement a échoué : utilise « Réessayer » dans le bandeau rouge.</b></p>`}
   ${rel.length?`<div class="scroll"><table><tr><th>Relevé</th><th class="n">Opér.</th><th class="n">Nouvelles</th><th>Contrôle</th></tr>${[...rel].sort((x,y)=>rang(x)-rang(y)).map(s=>`<tr><td>${esc(s.compte)}<div class="mut" style="font-size:12px">${frDate(s.ancien.date)} → ${frDate(s.nouveau&&s.nouveau.date)}</div></td><td class="n">${s.ops.length}</td><td class="n">${s.neuf==null?'–':s.neuf}</td><td class="${s.ko?'neg':s.neuf==null?'mut':''}">${esc(s.res)}</td></tr>`).join('')}</table></div><p class="mut" style="font-size:12px">« Vérifié » : ancien solde + opérations lues = nouveau solde du relevé, au centime près. Les comptes d'épargne ne sont pas suivis dans l'app.</p>`:''}
   ${gaps.length?`<p class="neg">Relevé manquant ${gaps.map(esc).join(', ')}.</p>`:''}
   ${bad.length?`<p class="neg">Fichiers non importés :<br>${bad.map(esc).join('<br>')}</p>`:''}<button class="primary" onclick="closeBox()">Fermer</button>`;
}
const IOS=/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const TOUCH=IOS||/Android/.test(navigator.userAgent);
if(TOUCH)document.body.classList.add('nofolder');
async function importFolder(){
  if(!window.showDirectoryPicker){// Safari, Firefox
    const i=document.createElement('input');i.type='file';i.webkitdirectory=true;i.multiple=true;
    i.onchange=()=>{const l=[...i.files].filter(f=>/\.(csv|pdf)$/i.test(f.name)&&!f.name.startsWith('._')&&(f.webkitRelativePath||'').split('/').length<=2);if(l.length)importFiles(l);else toast('Aucun relevé PDF ou CSV dans ce dossier');};i.click();return;}
  try{
    const dir=await window.showDirectoryPicker({mode:'read'});const files=[];
    for await(const [n,h] of dir.entries()){if(h.kind==='file'&&/\.(csv|pdf)$/i.test(n)&&!n.startsWith('._'))files.push(await h.getFile());}
    if(!files.length){toast('Aucun relevé PDF ou CSV dans ce dossier');return;}
    await importFiles(files);
  }catch(e){if(e.name!=='AbortError')toast('Lecture du dossier impossible : '+e.message);}
}
function download(name,text,type){
  type=type||'text/plain';
  if(TOUCH&&navigator.canShare){// app installée sur téléphone : le menu Partager est plus fiable qu'un téléchargement
    const f=new File([text],name,{type});if(navigator.canShare({files:[f]})){navigator.share({files:[f]}).catch(e=>{if(e.name!=='AbortError')saveFile(name,text,type);});return;}}
  saveFile(name,text,type);
}
function saveFile(name,text,type){const b=new Blob([text],{type});const u=URL.createObjectURL(b);const a=document.createElement('a');a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),10000);}
function exportCSV(){recompute();const h='date;compte;libelle;montant;tva;ht;famille;categorie;a_valider';
  download('transactions-classees.csv','﻿'+h+'\n'+CL.map(t=>[t.date,t.src,'"'+t.label.replace(/"/g,'""')+'"',String(t.amount).replace('.',','),String(t.tva).replace('.',','),String(t.ht).replace('.',','),GROUPS[t.group],t.cat,t.review?'oui':''].join(';')).join('\n'),'text/csv');}
function exportRules(){download('regles-classification.json',JSON.stringify({ov:DB.ov,tvaOk:DB.tvaOk,params:DB.params,inv:DB.inv,urs:DB.urs,sent:DB.sent,stmt:DB.stmt,decl:DB.decl,errOk:DB.errOk},null,1),'application/json');}

async function resetAll(){
  const r=prompt('Tu vas effacer DÉFINITIVEMENT toutes les opérations, catégories et réglages, sur tous tes appareils. Fais d\'abord une sauvegarde (Mon compte). Pour confirmer, écris EFFACER :');
  if(r===null)return;if(r.trim().toUpperCase()!=='EFFACER'){toast('Rien n\'a été effacé');return;}
  DB=emptyDB();render();if(await push())toast('Données effacées');
}

document.getElementById('file').addEventListener('change',e=>{importFiles([...e.target.files]);e.target.value='';});
document.getElementById('rulesFile').addEventListener('change',async e=>{const f=e.target.files[0];if(f)importBackup(await f.text());e.target.value='';});
document.getElementById('fAcct').addEventListener('change',e=>{view.acct=e.target.value;render();});
document.getElementById('fPeriod').addEventListener('change',e=>{view.period=e.target.value;render();});
['dragover','dragenter'].forEach(ev=>document.addEventListener(ev,e=>{e.preventDefault();const d=document.getElementById('drop');if(d)d.classList.add('over');}));
['dragleave','drop'].forEach(ev=>document.addEventListener(ev,e=>{const d=document.getElementById('drop');if(d)d.classList.remove('over');}));
document.addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer&&e.dataTransfer.files.length)importFiles([...e.dataTransfer.files]);});
let wasMob=innerWidth<760;window.addEventListener('resize',()=>{const m=innerWidth<760;if(m!==wasMob){wasMob=m;if(sync.ready&&!typing())render();}});
function toggleMenu(){document.body.classList.toggle('menu');}
document.addEventListener('click',e=>{if(!e.target.closest('#actions,#menuBtn')||e.target.closest('#actions button'))document.body.classList.remove('menu');});
