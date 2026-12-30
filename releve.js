// ---------- Lecture des relevés PDF du Crédit Agricole (dans le navigateur : le PDF n'est jamais envoyé) ----------
const MOIS_PDF=['JANVIER','FEVRIER','MARS','AVRIL','MAI','JUIN','JUILLET','AOUT','SEPTEMBRE','OCTOBRE','NOVEMBRE','DECEMBRE'];
const RE_MNT=/^[+-]?\s*\d{1,3}(?:[\s\u00a0\u202f]?\d{3})*,\d{2}$/;
const isoP=s=>{const m=/(\d\d)\.(\d\d)\.(\d{4})/.exec(s);return m?m[3]+'-'+m[2]+'-'+m[1]:null;};
const cts=n=>Math.round(n*100);

function pdfLines(items){// regroupe les morceaux de texte d'une page en lignes, de haut en bas
  const L=[];
  for(const i of items){if(!i.str||!i.str.trim())continue;const y=i.transform[5];let l=L.find(l=>Math.abs(l.y-y)<2.5);if(!l)L.push(l={y,t:[]});l.t.push({x:i.transform[4],r:i.transform[4]+i.width,s:i.str.trim()});}
  L.sort((a,b)=>b.y-a.y);for(const l of L){l.t.sort((a,b)=>a.x-b.x);l.s=l.t.map(t=>t.s).join(' ').replace(/\s+/g,' ');}
  return L;
}
function typeCA(l,credit){// mêmes intitulés que l'export CSV de la banque
  let m;
  if(m=/^Carte\s+(.*)$/i.exec(l))return ['Paiement par carte',m[1]];
  if(m=/^Avoir\s+(Carte\s+.*)$/i.exec(l))return ['Avoir',m[1]];
  if(m=/^Ret\s+DAB\s+(.*)$/i.exec(l))return ['Retrait au distributeur',m[1]];
  if(m=/^(?:\*\*\s*)?Prlv\s+(.*)$/i.exec(l))return ['Prélèvement',m[1]];
  if(m=/^Virement\s+(.*)$/i.exec(l))return [credit?'Virement en votre faveur':'Virement émis',m[1]];
  if(m=/^(?:\*\*\s*)?Cotis\s*(?:\*\*)?\s*(.*)$/i.exec(l))return ['Cotisation',m[1]];
  if(/^Int.r.ts/i.test(l))return ['Intérêts créditeurs',l];
  if(/^Annul/i.test(l))return ['Annul. opé. débitrices',l];
  return ['Autre',l];
}
// pages : tableau de listes de lignes (pdfLines). Rend un relevé par compte trouvé dans le PDF.
function parseReleve(pages){
  const all=pages.flat();if(!all.length)return {err:'PDF sans texte (scan ou image) : illisible'};
  const text=norm(all.map(l=>l.s).join('\n'));
  if(!/CREDIT AGRICOLE|AGRIFRPP/.test(text))return {err:/QONTO/.test(text)?'relevé Qonto : utilise l\'export CSV de Qonto':'ce n\'est pas un relevé Crédit Agricole'};
  const da=new RegExp("DATE D.ARRETE\\s*:\\s*(\\d\\d?) ("+MOIS_PDF.join('|')+") (\\d{4})").exec(text);
  const arrete=da?da[3]+'-'+String(MOIS_PDF.indexOf(da[2])+1).padStart(2,'0')+'-'+da[1].padStart(2,'0'):null;
  const out=[];let title=null,st=null,cols=null,cur=null;
  for(const pg of pages){cur=null;cols=null;
    for(const l of pg){
      const h=/(?:^|- )([A-ZÀ-Ü][^\d°]{2,45}?) n° ?(\d{11})\b/.exec(l.s);if(h&&!/IBAN/.test(l.s)){title={nom:h[1].replace(/^.* - /,'').trim(),num:h[2]};cur=null;continue;}
      const D=l.t.find(t=>/^D.bit$/.test(t.s)),C=l.t.find(t=>/^Cr.dit$/.test(t.s)),B=l.t.find(t=>/^Libell/.test(t.s));
      if(D&&C&&B){cols={d:D.r,c:C.r,x:B.x};cur=null;continue;}
      if(!cols||!title)continue;
      const amt=l.t.filter(t=>RE_MNT.test(t.s)&&(Math.abs(t.r-cols.d)<8||Math.abs(t.r-cols.c)<8)).map(t=>({v:parseAmount(t.s),cr:Math.abs(t.r-cols.c)<Math.abs(t.r-cols.d)}));
      const so=/(Ancien|Nouveau) solde (cr.diteur|d.biteur) au (\d\d\.\d\d\.\d{4})/i.exec(l.s);
      if(so&&amt.length){cur=null;const s={date:isoP(so[3]),bal:(/^cr/i.test(so[2])?1:-1)*amt[amt.length-1].v};
        if(/^a/i.test(so[1])){st={compte:title.nom,num:title.num,arrete,ancien:s,nouveau:null,total:null,ops:[],bad:0};out.push(st);}else if(st){st.nouveau=s;st=null;}continue;}
      if(!st)continue;
      if(/^Total des op/i.test(l.s)){cur=null;st.total={d:0,c:0};for(const a of amt)st.total[a.cr?'c':'d']=a.v;continue;}
      const tk=l.t.filter(t=>!(t.x<cols.x-3&&/^\d{4,6}$/.test(t.s)));if(!tk.length)continue;// code de tri postal imprimé dans la marge
      const left=tk.filter(t=>t.x<cols.x-3).map(t=>t.s).join(' '),dm=/^(\d\d)\.(\d\d)(?:\s+\d\d\.\d\d)?$/.exec(left);
      if(dm){
        cur=null;const lib=l.t.filter(t=>t.x>=cols.x-3&&t.r<cols.d+3&&!RE_MNT.test(t.s)).map(t=>t.s).join(' ').replace(/\s+/g,' ').trim();
        if(amt.length!==1){st.bad++;continue;}
        const ref=arrete||st.ancien.date;const y=+ref.slice(0,4)-(+dm[2]>+ref.slice(5,7)&&arrete?1:0);
        cur={date:y+'-'+dm[2]+'-'+dm[1],amount:amt[0].cr?amt[0].v:-amt[0].v,lib,extra:[]};st.ops.push(cur);continue;}
      if(cur&&!left&&tk[0].x<cols.x+12&&!/Page \d|RCS /.test(l.s)&&l.y>55)cur.extra.push(tk.filter(t=>!/^[¨þ]+$/.test(t.s)).map(t=>t.s).join(' '));else if(left)cur=null;
    }}
  if(!out.length)return {err:/\bPEL\b|EPARGNE LOGEMENT/.test(text)?'plan d\'épargne logement, non suivi dans l\'app':'aucun tableau d\'opérations reconnu'};
  for(const s of out)checkReleve(s);
  return {releves:out};
}
function checkReleve(s){// le relevé n'est accepté que si les opérations lues retombent sur ses propres totaux et soldes
  s.cheque=/ch.que/i.test(s.compte);
  const d=-s.ops.reduce((a,o)=>a+(o.amount<0?cts(o.amount):0),0),c=s.ops.reduce((a,o)=>a+(o.amount>0?cts(o.amount):0),0);
  s.ecart=null;
  if(s.bad)s.ecart=s.bad+' ligne(s) illisible(s)';
  else if(!s.nouveau)s.ecart='nouveau solde introuvable';
  else if(cts(s.ancien.bal)+c-d!==cts(s.nouveau.bal))s.ecart='les opérations lues ne retombent pas sur le nouveau solde';
  else if(s.total&&(d!==cts(s.total.d)||c!==cts(s.total.c)))s.ecart='les opérations lues ne retombent pas sur les totaux du relevé';
}
function releveTx(s){const occ={};return s.ops.map(o=>{const [type,detail]=typeCA(o.lib,o.amount>0);return caTx('p|'+s.nouveau.date+'|',occ,o.date,o.amount,type,detail,o.extra.join(' '));});}

let pdfLib=null;
async function readPdf(buf){
  if(!pdfLib){pdfLib=await import('./vendor/pdfjs-6.5.438/pdf.min.mjs');pdfLib.GlobalWorkerOptions.workerSrc=new URL('vendor/pdfjs-6.5.438/pdf.worker.min.mjs',document.baseURI).href;}
  const task=pdfLib.getDocument({data:new Uint8Array(buf),verbosity:0,isEvalSupported:false});
  try{const d=await task.promise,pages=[];for(let n=1;n<=d.numPages;n++)pages.push(pdfLines((await (await d.getPage(n)).getTextContent()).items));return parseReleve(pages);}
  finally{task.destroy();}
}
const isPdf=(name,buf)=>/\.pdf$/i.test(name)||String.fromCharCode(...new Uint8Array(buf.slice(0,5)))==='%PDF-';

// Une même opération n'a pas le même libellé dans le CSV et dans le PDF : entre les deux on compare date + montant.
const dayAmt=t=>t.date+'|'+cts(t.amount);
function tally(list){const m=new Map();for(const t of list)m.set(dayAmt(t),(m.get(dayAmt(t))||0)+1);return m;}
const take=(m,t)=>{const k=dayAmt(t),n=m.get(k)||0;if(!n)return false;m.set(k,n-1);return true;};
