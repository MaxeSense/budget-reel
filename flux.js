// ---------- Onglet Flux : d'où vient l'argent, où il part, où il est maintenant ----------
const PLATS=[[/FINARY/,'Finary'],[/TRADE ?REPUBLIC/,'Trade Republic'],[/ETORO/,'eToro'],[/SOWE ?FUND/,'Sowefund'],[/BINANCE/,'Binance'],[/COINBASE/,'Coinbase'],[/KRAKEN/,'Kraken'],[/BITPANDA/,'Bitpanda'],[/DEGIRO/,'Degiro'],[/BOURSORAMA/,'Boursorama'],[/LINXEA/,'Linxea'],[/ANAXAGO/,'Anaxago'],[/BIENPRETER/,'Bienprêter'],[/LENDOPOLIS/,'Lendopolis']];
const LIVRET='Livrets et autres comptes CA',REVO='Revolut';
const cibleN=s=>String(s||'').replace(/\s/g,'').toUpperCase();
function platNom(t){const x=norm(t.label+' '+(t.detail||''));for(const [re,n] of PLATS)if(re.test(x))return n;return null;}
function platMap(){// un retour arrive à ton nom : c'est l'IBAN qui dit de quelle plateforme il vient
  const m={};for(const t of CL)if(t.cat==='Investissement'&&t.cpIban){const n=platNom(t);if(n)m[cibleN(t.cpIban)]=n;}return m;
}
const platDe=(t,m)=>platNom(t)||m[cibleN(t.cpIban)]||(t.amount<0?t.label:'Compte externe');
function paires(){// rapproche les deux moitiés d'un virement Qonto ⇄ Crédit Agricole
  const q=CL.filter(t=>t.src==='qonto'&&t.cat==='Virement Qonto ⇄ CA'),c=CL.filter(t=>t.src==='ca'&&(t.cat==='Virement Qonto ⇄ CA'||t.cat==='Virement entre mes comptes')),pris=new Set(),m=new Map();
  const J=t=>Date.parse(t.date)/864e5;
  for(const a of q.slice().sort((x,y)=>x.date<y.date?-1:1)){let best=null,bd=99;for(const b of c){if(pris.has(b.id)||cts(b.amount)!==-cts(a.amount))continue;const d=Math.abs(J(b)-J(a))+(b.cat==='Virement Qonto ⇄ CA'?0:3);if(d<bd&&d<=12){bd=d;best=b;}}
    if(best){pris.add(best.id);m.set(a.id,best);m.set(best.id,a);}}
  return m;
}

// ---------- Dessin : colonnes de blocs reliées par des rubans ----------
function sankey(N,E,o){
  N=N.filter(n=>n.v>.5);const ids=new Map(N.map(n=>[n.id,n]));E=E.filter(e=>e.v>.5&&ids.has(e.a)&&ids.has(e.b));if(!N.length)return '<p class="mut">Aucun mouvement sur cette période.</p>';
  const nc=Math.max(...N.map(n=>n.c))+1,W=Math.max(640,nc*235,innerWidth<760?0:Math.min(1200,innerWidth-110)),cols=[...Array(nc)].map((_,i)=>N.filter(n=>n.c===i)),bw=12,GAP=8,MIN=26,H0=Math.max(300,Math.max(...cols.map(c=>c.length))*46);
  const hAt=k=>Math.max(...cols.map(c=>c.reduce((s,n)=>s+Math.max(MIN,n.v*k)+GAP,0)));
  let lo=0,hi=H0/Math.max(...cols.map(c=>sum(c,n=>n.v)||1));for(let i=0;i<40;i++){const k=(lo+hi)/2;if(hAt(k)>H0)hi=k;else lo=k;}const k=lo||hi,H=Math.max(H0,hAt(k))+6;
  const labW=170,x=c=>nc===1?0:c*(W-labW-bw)/(nc-1);
  cols.forEach(c=>{const h=c.reduce((s,n)=>s+Math.max(MIN,n.v*k)+GAP,-GAP);let y=(H-h)/2;for(const n of c){n.h=Math.max(2,n.v*k);n.slot=Math.max(MIN,n.h);n.y=y+(n.slot-n.h)/2;n.oa=n.ob=0;y+=n.slot+GAP;}});
  const ord=(p,q)=>ids.get(p).y-ids.get(q).y;let s=`<div class="chart"><svg class="sk" viewBox="0 0 ${W} ${H}" width="${innerWidth<760||nc>6?W:'100%'}" style="max-width:${W}px" role="img" aria-label="${esc(o&&o.titre||'Flux')}">`;
  const A=E.slice().sort((e,f)=>ord(e.b,f.b));for(const e of A){const a=ids.get(e.a);e.t=Math.max(1,e.v*k);e.y1=a.y+a.oa+e.t/2;a.oa+=e.t;}
  const B=E.slice().sort((e,f)=>ord(e.a,f.a));for(const e of B){const b=ids.get(e.b);e.y2=b.y+b.ob+e.t/2;b.ob+=e.t;}
  for(const e of E){const a=ids.get(e.a),b=ids.get(e.b),x1=x(a.c)+bw,x2=x(b.c),mx=(x1+x2)/2;s+=`<path d="M${x1} ${e.y1.toFixed(1)}C${mx} ${e.y1.toFixed(1)} ${mx} ${e.y2.toFixed(1)} ${x2} ${e.y2.toFixed(1)}" stroke="${e.col||b.col}" stroke-width="${e.t.toFixed(1)}" fill="none"><title>${esc(a.l)} → ${esc(b.l)} : ${eur(e.v,2)}</title></path>`;}
  for(const n of N){const X=x(n.c),cy=n.y+n.h/2;s+=`<g ${n.on?`onclick="${n.on}" class="lnk" tabindex="0" role="link" onkeydown="if(event.key==='Enter')this.onclick()"`:''}><title>${esc(n.l)} : ${eur(n.v,2)}</title><rect x="${X}" y="${n.y.toFixed(1)}" width="${bw}" height="${n.h.toFixed(1)}" rx="3" fill="${n.col}"/><text x="${X+bw+6}" y="${(cy-1).toFixed(1)}" class="sl">${esc(n.l.length>27?n.l.slice(0,26)+'…':n.l)}</text><text x="${X+bw+6}" y="${(cy+12).toFixed(1)}" class="sv">${eur(n.v)}</text></g>`;}
  return s+'</svg></div>';
}

// ---------- Période ----------
const perNom=p=>p==='all'?'Toute la période':p==='ttm'?'12 derniers mois':/^\d{4}$/.test(p)?'Année '+p:/-T/.test(p)?p.slice(6)+(p.endsWith('1')?'er':'e')+' trimestre '+p.slice(0,4):/\.\./.test(p)?'de '+ymLabel(p.slice(0,7))+' à '+ymLabel(p.slice(-7)):ymLabel(p);
function perOptions(){
  const ms=[...new Set(CL.map(t=>t.date.slice(0,7)))].sort().reverse(),qs=[...new Set(ms.map(k=>perKey(k,3)))],ys=[...new Set(ms.map(k=>k.slice(0,4)))],o=v=>`<option value="${v}" ${v===view.period?'selected':''}>${perNom(v)}</option>`;
  return o('all')+o('ttm')+(/\.\./.test(view.period)?o(view.period):'')+`<optgroup label="Années">${ys.map(o).join('')}</optgroup><optgroup label="Trimestres">${qs.map(o).join('')}</optgroup><optgroup label="Mois">${ms.map(o).join('')}</optgroup>`;
}
function perPas(n){// mois, trimestre ou année suivante
  const p=view.period;let r=null;if(/^\d{4}$/.test(p))r=String(+p+n);else if(/-T/.test(p)){let i=+p.slice(0,4)*4+(+p.slice(6)-1)+n;r=Math.floor(i/4)+'-T'+(i%4+1);}else if(/^\d{4}-\d{2}$/.test(p))r=ymAdd(p,n);
  if(r&&CL.some(t=>(view.period=r,inPeriod(t.date)))){render();return;}view.period=p;toast(r?'Aucune opération sur cette période':'Choisis d\'abord un mois, un trimestre ou une année');
}
function perPerso(){const a=document.getElementById('pA').value,b=document.getElementById('pB').value;if(!a||!b){toast('Choisis un mois de début et un mois de fin');return;}view.period=a<b?a+'..'+b:b+'..'+a;render();}

// ---------- Répartition d'une période ----------
const FX={all:'Tout',pro:'Pro (Qonto)',perso:'Perso (Crédit Agricole)'};
function repartition(scope){
  const P=paires(),pm=platMap(),L=CL.filter(t=>inPeriod(t.date)&&(scope==='all'||t.src===(scope==='pro'?'qonto':'ca'))),src={},out={};
  const plus=(o,g,l,v,cat)=>{const k=g+'|'+l;(o[k]=o[k]||{g,l,v:0,cat}).v+=v;};const nets={};
  for(const t of L){
    if(t.cat==='Virement Qonto ⇄ CA'||t.cat==='Virement entre mes comptes'){
      const passe=P.has(t.id)||t.cat==='Virement Qonto ⇄ CA';if(passe){if(scope!=='all')plus(nets,'int',scope==='pro'?'Versé au perso':'Vers Qonto',-t.amount);}else plus(nets,'liv',LIVRET,-t.amount);continue;}
    if(t.group==='rev'){plus(src,'rev',t.label,t.amount,t.cat);continue;}
    if(t.cat==="Crédit d'impôt & remb. fiscaux"){plus(nets,'fisc','Impôt sur le revenu',-t.amount,'Impôt sur le revenu');continue;}
    if(t.group==='in'){if(t.amount>0)plus(src,'in',t.cat,t.amount,t.cat);else plus(nets,'perso','Autres perso',-t.amount,'Autres perso');continue;}
    if(t.cat==='Investissement'){const n=platDe(t,pm);if(t.amount<0)plus(out,'inv',n,-t.amount,t.cat);else plus(src,'inv','Retour '+n,t.amount,t.cat);continue;}
    if(t.group==='todo'){if(t.amount>0)plus(src,'todo','Entrées à classer',t.amount,t.cat);else plus(out,'todo','Dépenses à classer',-t.amount,t.cat);continue;}
    plus(nets,t.group==='int'?'liv':t.group,t.cat==='Transfert Revolut'?REVO:t.cat,-t.amount,t.cat);}
  for(const k in nets){const n=nets[k],o={...n};if(n.v>0){if(out[k])out[k].v+=n.v;else out[k]=o;}else if(n.v<0){o.v=-n.v;o.l=n.g==='int'?(scope==='pro'?'Apport du perso':'Reçu du compte pro'):n.g==='liv'?'Repris sur '+n.l.toLowerCase():'Remboursement '+n.l;src['r'+k]=o;}}
  const S=Object.values(src),O=Object.values(out),recu=sum(S,x=>x.v),sorti=sum(O,x=>x.v);
  return {S,O,recu,sorti,reste:recu-sorti};
}
const FG={fisc:'Cotisations & impôts',pro:'Achats pro',perso:'Dépenses perso',inv:'Investissements',liv:'Épargne et Revolut',int:'Versé au perso',todo:'À classer'},FC={rev:COL.rev,in:COL.in,inv:COL.inv,todo:COL.todo,int:COL.int,liv:COL.int,fisc:COL.fisc,pro:COL.pro,perso:COL.perso};
const catOn=c=>c&&CATS[c]?`goCat('${c.replace(/'/g,"\\'")}')`:'';
function tabRepart(scope){
  const R=repartition(scope),N=[],E=[],top=(l,n)=>{l.sort((a,b)=>b.v-a.v);if(l.length<=n)return l;const r=l.slice(n-1);return [...l.slice(0,n-1),{g:r[0].g,l:'Autres ('+r.length+')',v:sum(r,x=>x.v)}];};
  const rang={rev:0,in:1,int:2,inv:3,liv:4,todo:5},S=top(R.S.slice(),9).sort((a,b)=>(rang[a.g]??6)-(rang[b.g]??6)||b.v-a.v),tot=Math.max(R.recu,R.sorti);
  S.forEach((s,i)=>{N.push({id:'s'+i,c:0,l:s.l,v:s.v,col:FC[s.g],on:catOn(s.cat)});E.push({a:'s'+i,b:'hub',v:s.v,col:FC[s.g]});});
  if(R.reste<-1){N.push({id:'solde',c:0,l:'Pris sur le solde de départ',v:-R.reste,col:'var(--mut)'});E.push({a:'solde',b:'hub',v:-R.reste,col:'var(--mut)'});}
  N.push({id:'hub',c:1,l:scope==='pro'?'Compte pro':scope==='perso'?'Compte perso':'Mes comptes',v:tot,col:'var(--ink)'});
  for(const g of ['fisc','pro','int','perso','inv','liv','todo']){const l=R.O.filter(x=>x.g===g);if(!l.length)continue;const v=sum(l,x=>x.v);
    N.push({id:g,c:2,l:g==='int'&&scope==='perso'?'Renvoyé vers Qonto':FG[g],v,col:FC[g]});E.push({a:'hub',b:g,v});if(g==='int'||g==='todo')continue;
    top(l,g==='perso'?9:5).forEach((x,i)=>{N.push({id:g+i,c:3,l:x.l,v:x.v,col:FC[g],on:catOn(x.cat)});E.push({a:g,b:g+i,v:x.v});});}
  if(R.reste>1){N.push({id:'reste',c:2,l:'Reste sur les comptes',v:R.reste,col:COL.rev});E.push({a:'hub',b:'reste',v:R.reste});}
  const inv=sum(R.O.filter(x=>x.g==='inv'||x.g==='liv'),x=>x.v)-sum(R.S.filter(x=>x.g==='inv'||x.g==='liv'),x=>x.v),gagne=sum(R.S.filter(x=>x.g==='rev'||x.g==='in'),x=>x.v),dep=sum(R.O.filter(x=>!['inv','liv','int'].includes(x.g)),x=>x.v);
  const gr=['fisc','pro','int','perso','inv','liv','todo'].map(g=>[g,R.O.filter(x=>x.g===g).sort((a,b)=>b.v-a.v)]).filter(x=>x[1].length);
  return `<div class="grid k4">${kpi('Gagné ou reçu',eur(gagne),scope==='all'?'Clients, salaires, dons, remboursements':'Hors virements entre tes comptes','pos')}${kpi('Dépensé',eur(dep),'Cotisations, impôts, achats, perso','neg')}${kpi('Placé (net des retours)',eur(inv),'Investissements, livrets, Revolut')}${kpi(R.reste>=0?'Reste sur les comptes':'Pris sur le solde',eur(Math.abs(R.reste)),perNom(view.period),R.reste>=0?'pos':'neg')}</div>
   <div class="card" style="margin-top:14px"><h2>${esc(perNom(view.period))} : ce qui entre à gauche, où ça part à droite</h2>${sankey(N,E,{titre:'Répartition de l\'argent'})}<p class="mut" style="font-size:12px;margin:6px 0 0">L'épaisseur d'une ligne est proportionnelle au montant. Survole une ligne pour voir le montant exact, clique sur une catégorie pour ouvrir ses opérations.</p></div>
   <div class="card" style="margin-top:14px"><h2>Le détail en chiffres</h2><div class="scroll"><table><tr><th>Où est parti l'argent</th><th class="n">Montant</th><th class="n">Part de ce qui est entré</th></tr>${gr.map(([g,l])=>`<tr class="tot"><td>${tagLiv(g)}</td><td class="n">${eur(sum(l,x=>x.v),2)}</td><td class="n">${pct(sum(l,x=>x.v)/tot)}</td></tr>`+(g==='int'?'':l.map(x=>`<tr><td style="padding-left:24px">${x.cat?`<a href="#" onclick="${catOn(x.cat)};return false">${esc(x.l)}</a>`:esc(x.l)}</td><td class="n">${eur(x.v,2)}</td><td class="n mut">${pct(x.v/tot)}</td></tr>`).join(''))).join('')}</table></div></div>`;
}
const tagLiv=g=>`<span class="tag" style="background:${FC[g]}">${FG[g]}</span>`;

// ---------- Investissements : tout l'historique ----------
function placements(){
  const pm=platMap(),P=paires(),o={},add=(n,t)=>{const x=o[n]=o[n]||{n,q:0,c:0,r:0,l:[]};if(t.amount<0)x[t.src==='qonto'?'q':'c']-=t.amount;else x.r+=t.amount;x.l.push(t);};
  for(const t of CL){if(t.cat==='Investissement')add(platDe(t,pm),t);}
  return Object.values(o).sort((a,b)=>(b.q+b.c)-(a.q+a.c));
}
const cleVal=n=>'val_'+alnum(n).toLowerCase();
function tabPlac(){
  const P=placements(),N=[],E=[],v=x=>x.q+x.c,q=sum(P,x=>x.q),c=sum(P,x=>x.c),r=sum(P,x=>x.r);
  N.push({id:'q',c:0,l:'Qonto (pro)',v:q,col:COL.pro},{id:'c',c:0,l:'Crédit Agricole',v:c,col:COL.perso});
  P.forEach((x,i)=>{const net=Math.max(0,v(x)-x.r),gain=Math.max(0,x.r-v(x)),tot=Math.max(v(x),x.r);N.push({id:'p'+i,c:1,l:x.n,v:tot,col:COL.inv});E.push({a:'q',b:'p'+i,v:x.q,col:COL.pro},{a:'c',b:'p'+i,v:x.c,col:COL.perso});if(gain)N.push({id:'g'+i,c:0,l:'Gain '+x.n,v:gain,col:COL.rev}),E.push({a:'g'+i,b:'p'+i,v:gain,col:COL.rev});E.push({a:'p'+i,b:'ret',v:x.r,col:COL.rev},{a:'p'+i,b:'net',v:net,col:COL.inv});});
  const net=sum(P,x=>Math.max(0,v(x)-x.r));N.push({id:'ret',c:2,l:'Récupéré',v:r,col:COL.rev},{id:'net',c:2,l:'Pas encore récupéré',v:net,col:COL.inv});
  const val=n=>(DB.params||{})[cleVal(n)],connus=P.filter(x=>val(x.n)!=null),pl=sum(connus,x=>val(x.n)+x.r-v(x));
  return `<div class="grid k4">${kpi('Versé en tout',eur(q+c),`Qonto ${eur(q)} · Crédit Agricole ${eur(c)}`)}${kpi('Récupéré',eur(r),'Revenu sur tes comptes','pos')}${kpi('Pas encore récupéré',eur(net),'Au prix versé, pas à la valeur du jour')}${kpi('Gain ou perte',connus.length?eur(pl):'–',connus.length?`Sur ${connus.length} plateforme${connus.length>1?'s':''} avec une valeur saisie`:'Saisis la valeur actuelle ci-dessous',connus.length?(pl<0?'neg':'pos'):'')}</div>
   <div class="card" style="margin-top:14px"><h2>Investissements : tout ce qui s'est passé depuis le début</h2>${sankey(N,E,{titre:'Investissements'})}</div>
   <div class="card" style="margin-top:14px"><h2>Par plateforme</h2><div class="scroll"><table><tr><th>Plateforme</th><th class="n">Versé</th><th class="n">Récupéré</th><th class="n">Pas encore récupéré</th><th class="n">Valeur actuelle</th><th class="n">Gain ou perte</th></tr>${P.map(x=>{const a=val(x.n);return `<tr><td><details><summary><b>${esc(x.n)}</b></summary>${x.l.slice().reverse().map(t=>`<div>${eur(-t.amount,2).replace('-','−')} ${t.amount<0?'versés':'(retour)'} ${relLink(t)}</div>`).join('')}</details></td><td class="n">${eur(v(x),2)}</td><td class="n">${eur(x.r,2)}</td><td class="n">${eur(Math.max(0,v(x)-x.r),2)}</td><td class="n"><input type="number" step="any" style="width:110px" value="${a==null?'':a}" placeholder="à saisir" aria-label="Valeur actuelle ${esc(x.n)}" onchange="setParam('${cleVal(x.n)}',this.value)"></td><td class="n">${a==null?'–':sgn(a+x.r-v(x))}</td></tr>`;}).join('')}</table></div><p class="mut" style="font-size:12px;margin:8px 0 0">La banque ne connaît que les virements : reporte la valeur affichée par chaque plateforme pour connaître ton vrai gain ou ta vraie perte.</p></div>`;
}

// ---------- Suivre un montant : premier entré, premier sorti ----------
function tracer(){// chaque euro reçu garde son origine jusqu'à la dépense ou jusqu'à aujourd'hui
  const P=paires(),pm=platMap(),pool={},O=new Map(),hist=[],fait=new Set(),q=n=>pool[n]=pool[n]||[];
  const org=(id,l,date,v,t,k)=>{O.set(id,{id,l,date,v,t,k});return id;};
  const prend=(n,v,date)=>{const p=q(n),r=[];v=cts(v);while(v>0&&p.length){const x=p[0],a=Math.min(x.v,v);r.push({o:x.o,v:a,h:x.h});x.v-=a;v-=a;if(!x.v)p.shift();}if(v>0&&(n==='qonto'||n==='ca')){r.manque=v/100;return r;}if(v>0){const id='av|'+n;if(!O.has(id))org(id,'Déjà sur '+n+', ou gain',date,0,null,'avant');O.get(id).v+=v/100;r.push({o:id,v,h:0});}return r;};
  // compte à découvert : la dépense est rattachée à l'argent qui arrive ensuite
  const dette={qonto:[],ca:[]};
  const pose=(n,l,date,de)=>{for(const y of l){const x={o:y.o,v:y.v,h:de?y.h+1:0},D=dette[n]||[];
    while(D.length&&x.v>0){const d=D[0],a=Math.min(d.v,x.v);d.v-=a;x.v-=a;if(!d.v)D.shift();hist.push({o:x.o,v:a/100,h:x.h,a:n,b:d.b,t:d.t});if(d.b)pose(d.b,[{o:x.o,v:a,h:x.h}],date,1);}
    if(x.v>0)q(n).push(x);}};
  const bouge=(a,b,v,t)=>{const l=prend(a,v,t.date);pose(b,l,t.date,1);for(const x of l)hist.push({o:x.o,v:x.v/100,h:x.h,a,b,t});if(l.manque)dette[a].push({v:cts(l.manque),b,t});};
  const ouv=soldeFin('ca',CL.length?new Date(Date.parse(CL[CL.length-1].date)-864e5).toISOString().slice(0,10):'');if(ouv>0)q('ca').push({o:org('av|ca','Argent déjà présent sur Crédit Agricole',CL[CL.length-1].date,ouv,null,'avant'),v:cts(ouv),h:0});
  const ev=CL.map(t=>({d:t.date,s:t.amount>0?0:1,t}));for(const f of factures())if(f.emetteur==='jump'&&f.payee&&!f.tx&&!f.remplacee)ev.push({d:f.payee,s:0,f});
  ev.sort((a,b)=>a.d<b.d?-1:a.d>b.d?1:a.s-b.s);
  for(const e of ev){
    if(e.f){const v=e.f.ht||e.f.ttc/1.2;pose('JUMP',[{o:org('f|'+e.f.num,'Facture '+e.f.num+' ('+(e.f.client||'client')+')',e.d,v,null,'client'),v:cts(v)}],e.d);continue;}
    const t=e.t,v=Math.abs(t.amount);if(fait.has(t.id))continue;
    const ext=t.cat==='Investissement'?platDe(t,pm):t.cat==='Transfert Revolut'?REVO:t.cat==='Virement entre mes comptes'||t.cat==='Virement Qonto ⇄ CA'?LIVRET:t.cat==='Salaires'&&/JUMP/.test(norm(t.label))&&q('JUMP').length?'JUMP':null;
    const m=P.get(t.id);
    if(m){fait.add(m.id);const d=t.amount<0?[t.src,m.src]:[m.src,t.src];bouge(d[0],d[1],v,t.amount<0?t:m);continue;}
    if(ext){t.amount<0?bouge(t.src,ext,v,t):bouge(ext,t.src,v,t);continue;}
    if(t.amount>0)pose(t.src,[{o:org(t.id,t.label,t.date,v,t,t.group==='rev'?'client':'autre'),v:cts(v)}],t.date);
    else{const l=prend(t.src,v,t.date);for(const x of l)hist.push({o:x.o,v:x.v/100,h:x.h,a:t.src,b:null,t});if(l.manque)dette[t.src].push({v:cts(l.manque),b:null,t});}}
  const reste=[];for(const n in pool)for(const x of pool[n])reste.push({o:x.o,n,v:x.v/100,h:x.h});
  return {O,hist,reste};
}
const lieu=n=>BANQUE[n]||n,lieuCol=n=>n==='qonto'?COL.pro:n==='ca'?COL.perso:n==='JUMP'?COL.rev:n===LIVRET||n===REVO?COL.int:COL.inv;
function tabSuivi(){
  const T=tracer(),cl=[...T.O.values()].filter(o=>o.t||o.k==='client').sort((a,b)=>a.date<b.date?1:-1),choix=cl.filter(o=>o.v>=200),ys=[...new Set(choix.map(o=>o.date.slice(0,4)))];
  const def=choix.find(o=>o.k==='client'&&o.t)||choix[0],id=view.sv&&(T.O.has(view.sv)||/^(Y\d{4}|tout)$/.test(view.sv))?view.sv:def?def.id:'tout';
  const S=new Set(id==='tout'?T.O.keys():/^Y\d{4}$/.test(id)?cl.filter(o=>o.k==='client'&&o.date.startsWith(id.slice(1))).map(o=>o.id):[id]),H=T.hist.filter(h=>S.has(h.o)),R=T.reste.filter(r=>S.has(r.o)),tot=sum([...S],o=>T.O.get(o).v);
  // blocs : un lieu par étape, puis les dépenses et ce qui reste
  const N={},E={},nd=(i,c,l,v,col,on)=>{(N[i]=N[i]||{id:i,c,l,v:0,col,on}).v+=v;},ed=(a,b,v,col)=>{const k=a+'>'+b;(E[k]=E[k]||{a,b,v:0,col}).v+=v;},une=S.size===1;
  // plusieurs montants à la fois : on relie directement l'origine à la destination finale, sans les allers-retours
  if(!une){const g=o=>{const k=T.O.get(o).k;return k==='client'?['cl','Factures clients',COL.rev]:k==='avant'?['av','Déjà présent au départ','var(--mut)']:['au','Autres entrées',COL.in];},fil=(o,i,l,v,col)=>{const [a,n,c]=g(o);nd(a,0,n,v,c);nd(i,1,l,v,col);ed(a,i,v,col);};
    for(const h of H)if(!h.b)fil(h.o,'d'+h.t.group,GROUPS[h.t.group],h.v,COL[h.t.group]);for(const r of R)fil(r.o,'r'+r.n,'Reste : '+lieu(r.n),r.v,'var(--pos)');}
  else{const depart=new Map();for(const h of [...H.map(h=>({o:h.o,h:h.h,n:h.a,v:h.v})),...R])if(h.h===0){const k=h.o+'|'+h.n;depart.set(k,(depart.get(k)||0)+h.v);}
  for(const [k,v] of depart){const i=k.lastIndexOf('|'),o=T.O.get(k.slice(0,i)),n=k.slice(i+1),g=o.l;nd('o'+g,0,g,v,COL.rev);nd('0'+n,1,lieu(n),v,lieuCol(n));ed('o'+g,'0'+n,v,COL.rev);}
  for(const h of H){const a=h.h+h.a;
    if(h.b){const b=(h.h+1)+h.b;nd(b,(h.h+1)+1,lieu(h.b),h.v,lieuCol(h.b));ed(a,b,h.v,lieuCol(h.b));}
    else{const g=h.t.group;nd('d'+h.h+g,h.h+2,GROUPS[g],h.v,COL[g]);ed(a,'d'+h.h+g,h.v,COL[g]);}}
  for(const r of R){const a=r.h+r.n;nd('r'+r.h+r.n,r.h+2,'Reste : '+lieu(r.n),r.v,'var(--pos)');ed(a,'r'+r.h+r.n,r.v,'var(--pos)');}}
  const par={};for(const r of R)par[r.n]=(par[r.n]||0)+r.v;const depG={};for(const h of H)if(!h.b)depG[h.t.group]=(depG[h.t.group]||0)+h.v;
  const steps=H.slice().sort((a,b)=>a.t.date<b.t.date?-1:a.t.date>b.t.date?1:0);let cum=0;const o=une?T.O.get([...S][0]):null,montre=steps.slice(0,view.svN||60);
  return `<div class="card"><h2>Suivre un montant d'un bout à l'autre</h2><div class="row"><select onchange="view.sv=this.value;view.svN=60;render()" style="max-width:100%" aria-label="Montant à suivre"><optgroup label="Vue d'ensemble"><option value="tout" ${id==='tout'?'selected':''}>Tout mon argent depuis le début</option>${ys.map(y=>`<option value="Y${y}" ${id==='Y'+y?'selected':''}>Toutes les factures encaissées en ${y}</option>`).join('')}</optgroup>${ys.map(y=>`<optgroup label="Reçu en ${y}">${choix.filter(o=>o.date.startsWith(y)).map(o=>`<option value="${esc(o.id)}" ${o.id===id?'selected':''}>${dm(o.date)} · ${eur(o.v,2)} · ${esc(o.l.slice(0,40))}</option>`).join('')}</optgroup>`).join('')}</select></div>
   <p style="margin:0 0 6px"><b>${eur(tot,2)}</b> ${une&&o.t?`reçus le ${frDate(o.date)} de ${esc(o.l)} ${relLink(o.t)}`:une?esc(o.l):'au total'}. ${Object.entries(depG).sort((a,b)=>b[1]-a[1]).map(([g,v])=>`${GROUPS[g]} : <b>${eur(v)}</b>`).join(' · ')}${Object.keys(depG).length?'. ':''}<span class="pos">Il reste ${eur(sum(R,r=>r.v))}</span>${R.length?' ('+Object.entries(par).sort((a,b)=>b[1]-a[1]).map(([n,v])=>lieu(n)+' '+eur(v)).join(', ')+')':''}.</p>
   ${sankey(Object.values(N),Object.values(E),{titre:'Parcours de l\'argent'})}
   <p class="mut" style="font-size:12px;margin:6px 0 0">Sur un compte, les euros se mélangent. Règle utilisée : le premier euro arrivé est le premier dépensé. Les sommes « restantes » sur une plateforme sont au prix versé, pas à la valeur du jour. Chez JUMP, c'est avant cotisations et frais.</p></div>
  ${ouEst(T)}
  <div class="card" style="margin-top:14px"><h2>Étape par étape</h2>${steps.length?`<div class="scroll"><table><tr><th>Date</th><th>Trajet</th><th class="n">Montant utilisé</th><th class="n">Reste à dépenser</th><th>Preuve</th></tr>${montre.map(h=>{if(!h.b)cum+=h.v;return `<tr><td>${dm(h.t.date)}</td><td>${lieu(h.a)} → ${h.b?'<b>'+esc(lieu(h.b))+'</b>':esc(h.t.label)+' <span class="mut">'+esc(h.t.cat)+'</span>'}</td><td class="n">${eur(h.v,2)}</td><td class="n mut">${eur(Math.max(0,tot-cum),2)}</td><td>${relLink(h.t)}</td></tr>`;}).join('')}</table></div>${steps.length>montre.length?`<p><button onclick="view.svN=${montre.length+200};render()">Afficher la suite (${steps.length-montre.length})</button></p>`:''}`:'<p class="mut">Rien n\'a encore été dépensé.</p>'}</div>`;
}
function ouEst(T){// où est l'argent maintenant, toutes origines confondues
  const par={};for(const r of T.reste)if(r.n!=='qonto'&&r.n!=='ca')par[r.n]=(par[r.n]||0)+r.v;const m=DB.meta||{};
  const L=[['qonto',m.qBal&&m.qBal.bal,'Solde réel au '+(m.qBal?frDate(m.qBal.date):'?')],['ca',m.caBal&&m.caBal.bal,'Solde réel au '+(m.caBal?frDate(m.caBal.date):'?')],...Object.entries(par).sort((a,b)=>b[1]-a[1]).filter(x=>x[1]>1).map(([n,v])=>{const a=(DB.params||{})[cleVal(n)];return [n,a!=null?a:v,n==='JUMP'?'Encaissé HT moins salaires reçus, avant cotisations et frais':a!=null?'Valeur que tu as saisie':n===REVO?'Envoyé, dépenses Revolut non suivies':n===LIVRET?'Estimé d\'après les virements : compare avec le solde réel':'Versé et pas revenu, au prix versé'];})].filter(x=>x[1]!=null);
  return `<div class="card" style="margin-top:14px"><h2>Où est l'argent maintenant</h2><div class="grid k4">${L.map(([n,v,s])=>`<div class="lieu" style="border-left-color:${lieuCol(n)}"><div>${esc(lieu(n))}</div><b>${eur(v,n==='qonto'||n==='ca'?2:0)}</b><div class="mut">${esc(s)}</div></div>`).join('')}</div></div>`;
}
function tabFlux(){
  const v=view.fx||'all',B=[['all','Tout'],['pro','Pro'],['perso','Perso'],['inv','Investissements'],['suivi','Suivre un montant']],per=v==='all'||v==='pro'||v==='perso';
  return `<div class="row"><div class="seg" role="tablist">${B.map(([k,l])=>`<button role="tab" aria-selected="${k===v}" class="${k===v?'on':''}" onclick="view.fx='${k}';render()">${l}</button>`).join('')}</div>
   ${per?`<span class="row" style="margin:0"><button onclick="perPas(-1)" aria-label="Période précédente">◀</button><select onchange="view.period=this.value;render()" aria-label="Période">${perOptions()}</select><button onclick="perPas(1)" aria-label="Période suivante">▶</button></span><details class="perso"><summary>Autre période</summary><div class="row" style="margin:6px 0 0"><input type="month" id="pA" aria-label="Du"> <input type="month" id="pB" aria-label="Au"> <button onclick="perPerso()">Afficher</button></div></details>`:''}</div>
  ${v==='inv'?tabPlac():v==='suivi'?tabSuivi():tabRepart(v)}`;
}
