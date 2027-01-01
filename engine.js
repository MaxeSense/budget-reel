// ==ENGINE_START==
const GROUPS={rev:'Revenus pro',fisc:'Cotisations & impôts',pro:'Achats pro',perso:'Dépenses perso',inv:'Investissement & épargne',int:'Mouvements internes',in:'Autres entrées',todo:'À classer'};
const CATS={
 'Encaissements clients':'rev',
 'URSSAF':'fisc','TVA & impôts pro (SIE/DGFIP)':'fisc','CFE & autres impôts pro':'fisc','Impôt sur le revenu':'fisc',
 'Logiciels & abonnements pro':'pro','Matériel & équipement':'pro','Formation':'pro','Frais bancaires pro':'pro','Autres achats pro':'pro',
 'Alimentation':'perso','Restaurants & sorties':'perso','Transport & voyages':'perso','Santé & bien-être':'perso','Télécom & abonnements':'perso','Assurances':'perso','Logement & énergie':'perso','Shopping':'perso','Retraits espèces':'perso','Frais bancaires perso':'perso','Dons & cagnottes':'perso','Autres perso':'perso',
 'Investissement':'inv','Épargne (livrets)':'inv',
 'Virement Qonto ⇄ CA':'int','Virement entre mes comptes':'int','Transfert Revolut':'int',
 'Salaires':'in','Dons reçus (famille)':'in','Remboursements & entrées diverses':'in',"Crédit d'impôt & remb. fiscaux":'in',
 'À classer':'todo'
};
// Règles personnelles (numéros de compte, noms, clients) : jamais dans le code, chargées depuis la base après connexion.
// Une ligne = un texte à chercher ; entre /barres/ = expression régulière. « marchands » : TEXTE = Catégorie.
const PRIV_KEYS={ibanCa:'Mon compte perso (IBAN ou numéro)',ibanInvest:'IBAN de mes placements',moi:'Mon nom complet (virements entre mes comptes)',moiNom:'Mon nom de famille',clients:'Mes clients',personnes:'Personnes à toujours valider à la main',marchands:'Marchands particuliers (TEXTE = Catégorie)'};
let PRIV={};
let PRX={clients:null,personnes:null,moi:null,moiNom:null,marchands:{}};
function privRe(list,pre){
  const src=(list||[]).map(s=>{s=String(s).trim();const m=/^\/(.+)\/$/.exec(s);return m?m[1]:norm(s).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');}).filter(Boolean);
  if(!src.length)return null;try{return new RegExp((pre||'')+'(?:'+src.join('|')+')');}catch(e){return null;}
}
// Mon nom dans un libellé, dans les deux ordres, avec un second prénom ou une fin coupée par la banque.
function nameRe(list){
  const src=[];for(const l of list||[]){const w=norm(l).split(/\s+/).filter(x=>/^[A-Z-]{2,}$/.test(x));if(w.length!==2)continue;
    const cut=x=>x.slice(0,2)+[...x.slice(2)].reverse().reduce((a,c)=>'(?:'+c+a+')?','');
    for(const [a,b] of [w,[w[1],w[0]]])src.push('\\b'+a+'(?: [A-Z]+)? '+cut(b)+'\\b');}
  return src.length?new RegExp(src.join('|')):null;
}
function setPriv(p){
  PRIV={};for(const k in PRIV_KEYS)PRIV[k]=Array.isArray(p&&p[k])?p[k].slice():[];
  const by={};for(const l of PRIV.marchands){const i=l.lastIndexOf('=');if(i<1)continue;const c=l.slice(i+1).trim();if(CATS[c])(by[c]=by[c]||[]).push(l.slice(0,i).trim());}
  PRX={clients:privRe(PRIV.clients),personnes:privRe(PRIV.personnes),moi:privRe(PRIV.moi,'^DE (?:M\\.? )?'),moiNom:privRe(PRIV.moiNom),moiWeb:privRe(PRIV.moi,'^WEB (?:M\\.? )?'),moiInst:privRe(PRIV.moi,'^VIR INST VERS (?:M\\.? )?'),moiTout:nameRe(PRIV.moi),marchands:{}};
  for(const c in by)PRX.marchands[c]=privRe(by[c]);
}
const cleanIban=s=>String(s).replace(/\s/g,'').toUpperCase();
const hit=(re,s)=>!!re&&re.test(s);

function norm(s){return String(s==null?'':s).normalize('NFD').replace(/[̀-ͯ]/g,'').toUpperCase();}
function parseAmount(s){if(s==null)return 0;s=String(s).replace(/[\s  €]/g,'').replace(',','.');const n=parseFloat(s);return isNaN(n)?0:n;}
function parseCSV(text,delim){
  delim=delim||';';const rows=[];let row=[],f='',q=false;
  for(let i=0;i<text.length;i++){const c=text[i];
    if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++;}else q=false;}else f+=c;}
    else if(c==='"')q=true;
    else if(c===delim){row.push(f);f='';}
    else if(c==='\n'){row.push(f);rows.push(row);row=[];f='';}
    else if(c==='\r'){}
    else f+=c;}
  if(f!==''||row.length){row.push(f);rows.push(row);}
  return rows;
}
function decodeBuffer(buf){
  let t;
  try{t=new TextDecoder('utf-8',{fatal:true}).decode(buf);}catch(e){t=new TextDecoder('windows-1252').decode(buf);}
  return t.replace(/^﻿/,'');
}
function detectSource(text){
  const head=text.slice(0,600);
  if(/Statut;Date de la valeur/.test(head))return 'qonto';
  if(/Liste des op.rations|Date;Date valeur;Libell/.test(text.slice(0,2000)))return 'ca';
  return null;
}
function isoQ(s){const m=/^(\d\d)-(\d\d)-(\d{4})/.exec(s||'');return m?m[3]+'-'+m[2]+'-'+m[1]:null;}
function isoC(s){const m=/^(\d\d)\/(\d\d)\/(\d{4})/.exec(s||'');return m?m[3]+'-'+m[2]+'-'+m[1]:null;}

function parseQonto(text){
  const rows=parseCSV(text);const h=rows[0].map(x=>x.trim());
  const find=re=>h.findIndex(x=>re.test(x));
  const I={statut:find(/^Statut/),date:find(/op.ration \(local\)/i),ttc:find(/^Montant total \(TTC\)$/),tva:find(/^Montant total de la TVA/),ht:find(/^Montant total \(HT\)/),
    name:find(/^Nom de la contrepartie/),iban:find(/^IBAN de la contrepartie/),method:find(/^M.thode de paiement/),ref:find(/^R.f.rence/),note:find(/^Note/),
    cat:find(/^Cat.gorie de tr/),sub:find(/^Sous-cat/),just:find(/^Justificatif$/),id:find(/^Identifiant/),bal:find(/^Solde$/)};
  const out=[];
  for(let r=1;r<rows.length;r++){const c=rows[r];if(c.length<10)continue;
    const st=c[I.statut]||'';if(/annul|refus|echou|échou/i.test(st))continue;
    if(!out.lastBal&&/ex.cut/i.test(st)&&I.bal>=0&&(c[I.bal]||'').trim()!==''){const dd=isoQ(c[I.date]);if(dd)out.lastBal={date:dd,bal:parseAmount(c[I.bal])};}
    const amount=parseAmount(c[I.ttc]);if(Math.abs(amount)<0.005)continue;
    const date=isoQ(c[I.date]);if(!date)continue;
    const tva=parseAmount(c[I.tva]);const htRaw=c[I.ht];
    out.push({id:'q|'+(c[I.id]||date+'|'+amount+'|'+r),src:'qonto',date,amount,tva,ht:htRaw&&htRaw.trim()!==''?parseAmount(htRaw):amount,
      label:(c[I.name]||'').trim(),detail:[c[I.ref],c[I.note]].filter(Boolean).join(' '),cpIban:(c[I.iban]||'').trim(),method:(c[I.method]||'').trim(),
      qcat:(c[I.cat]||'').trim(),qsub:(c[I.sub]||'').trim(),pending:/en cours/i.test(st),just:I.just>=0&&/\S/.test(c[I.just]||'')});}
  return out;
}
function caTx(pre,occ,date,amount,type,detail,extra){// une opération Crédit Agricole, venue du CSV ou d'un PDF
  let label=detail,match=detail;
  if(/^(Paiement par carte|Avoir|Retrait)/i.test(type)){
    let raw=detail.replace(/^(CARTE\s+)?X\d{4}\s+/,'');
    const parts=raw.split(' - ');const bank=parts.length>1?parts[parts.length-1].trim():'';
    const clean=parts[0].replace(/\s+\d{2}\/\d{2}(\s+\d{1,2}H\d{2})?\s*$/,'').replace(/\s{2,}/g,' ').trim();
    label=clean||raw;match=clean+' '+bank;}
  else if(/^Pr.l.vement/i.test(type)){label=detail.split(' - ')[0].trim();}
  else if(/^Virement/i.test(type)){label=detail.replace(/^VIR INST( WERO)? de /i,'').replace(/\s{2,}/g,' ').trim().slice(0,70);}
  const key=date+'|'+amount+'|'+norm(detail).slice(0,40);occ[key]=(occ[key]||0)+1;
  return {id:pre+key+'|'+occ[key],src:'ca',date,amount,tva:0,ht:amount,label,detail:match+' '+detail+' '+extra,type,cpIban:'',method:type,qcat:'',qsub:'',pending:false};
}
function parseCA(text){
  const rows=parseCSV(text);let start=-1;
  for(let i=0;i<rows.length;i++){if(rows[i][0]&&rows[i][0].trim()==='Date'&&/Libell/.test(rows[i][2]||'')){start=i;break;}}
  if(start<0)return [];
  const out=[];const occ={};
  const sb=/Solde au (\d\d\/\d\d\/\d{4})\s+(-?[\d\s ]+,\d\d)/.exec(text);if(sb)out.lastBal={date:isoC(sb[1]),bal:parseAmount(sb[2])};
  for(let i=start+1;i<rows.length;i++){const r=rows[i];if(!/^\d\d\/\d\d\/\d{4}$/.test((r[0]||'').trim()))continue;
    const date=isoC(r[0]);const amount=Math.round((parseAmount(r[4])-parseAmount(r[3]))*100)/100;if(!amount)continue;
    const lines=(r[2]||'').split('\n').map(s=>s.trim()).filter(Boolean);
    const type=lines[0]||'';const detail=(lines[1]||'');const extra=lines.slice(2).join(' ');
    out.push(caTx('c|',occ,date,amount,type,detail,extra));}
  return out;
}

function merchantKey(t){
  let n=norm(t.label).replace(/^(\*\* )?(ANNUL\. )?(VIR INST( WERO)?|WERO) (VERS|DE) /,(m,a,b,c,d,e)=>e+' ').replace(/\d+/g,' ').replace(/[^A-Z ]+/g,' ').replace(/\s+/g,' ').trim();
  n=n.split(' ').slice(0,3).join(' ');return n||'?';
}
const QCAT_MAP={'Dépenses liées aux technologies':['Logiciels & abonnements pro',0],'Dépenses opérationnelles':['Autres achats pro',1],'Frais de nourriture et boissons':['Restaurants & sorties',1],
 'Dépenses liées au marketing':['Restaurants & sorties',1],'Travel':['Transport & voyages',1],'Frais bancaires':['Frais bancaires pro',0],'Impôts et taxes':['TVA & impôts pro (SIE/DGFIP)',1],
 'Dépenses administratives':['À classer',1],'Frais de personnel':['À classer',1]};
const RULES=[ // [regex, catQonto, catCA, review]
 [/MEDECINS SANS FRONTIERES|ACTION CONTRE LA FAIM|CROIX.ROUGE|SECOURS (POPULAIRE|CATHOLIQUE)|UNICEF|RESTOS DU COEUR/,'Dons & cagnottes','Dons & cagnottes',0],
 [/CARBURANT|\bDAC\b|^STATION (TOTAL|INTER|SERVICE)|^TOTAL\b/,'Transport & voyages','Transport & voyages',0],
 [/LENOVO|FNAC|AMAZON|AMZN|NORD PRODUCTS|PHILIPS|DARTY|BOULANGER(?!IE)|LDLC|CDISCOUNT/,'Matériel & équipement','Shopping',1],
 [/ITUNES|GOOGLE PLAY|APPLE\.COM|GOOGLE \*?TEMPORARY/,'Logiciels & abonnements pro','Télécom & abonnements',1],
 [/ANTHROPIC|CLAUDE|OPENAI|PERPLEXITY|OBSIDIAN|HIGGSFIELD|ARTLIST|TRADINGVIEW|OPUS ?CLIP|MOBBIN|AGILOTEXT|CLEVERBRIDGE|MICROSOFT|GITHUB|RENDER\.COM|NOTION|CANVA|ADOBE|FIGMA|ZAPIER|ELEVENLABS|MIDJOURNEY|CURSOR|OVH|GANDI|BRAIN\.FM|GOOGLE (WORKSPACE|CLOUD|ONE)/,'Logiciels & abonnements pro','Logiciels & abonnements pro',0],
 [/UDEMY|COURSERA|SKILLSHARE|FORMATION/,'Formation','Formation',1],
 [/PHARMACIE|DOCTOLIB|IHERB|MUTUELLE|OPTIC|DENTISTE|MEDECIN|LABORATOIRE/,'Santé & bien-être','Santé & bien-être',0],
 [/ORANGE|SFR\b|FREE MOBILE|FREE SAS|BOUYGUES|NETFLIX|SPOTIFY|DEEZER|PRIME VIDEO|DISNEY|CANAL ?\+|YOUTUBE|APPLE MUSIC/,'Télécom & abonnements','Télécom & abonnements',0],
 [/UMGP/,'Assurances','Assurances',1],
 [/\bAIG\b|MAIF|MACIF|AXA|ALLIANZ|\bMMA\b|GROUPAMA|ASSURANCE|MATMUT|\bGMF\b/,'Assurances','Assurances',0],
 [/LOYER|\bEDF\b|ENGIE|TOTALENERGIES|VEOLIA|SYNDIC|FONCIER|HABITATION|FONCIA|NEXITY|ORPI/,'Logement & énergie','Logement & énergie',0],
 [/GIVESENDGO|LEETCHI|HELLOASSO|LYDIA|CAGNOTTE|UTIP/,'Dons & cagnottes','Dons & cagnottes',0],
 [/ALDI|LIDL|CARREFOUR|INTERMARCHE|AUCHAN|MONOPRIX|PICARD|BIOCOOP|GRAND FRAIS|LECLERC|CASINO|PROXI|SUPER U|NATURALIA|FRANPRIX|CGF\d|MONOP|BOULANGERIE|BOUCHERIE|SHOPI|VIVAL|NETTO/,'Alimentation','Alimentation',0],
 [/SNCF|TRAINLINE|OUIGO|BLABLACAR|FLIXBUS|RATP|NAVIGO|VELIB|LIME|\bUBER(?! ?EAT)|BOLT|ESSO|SHELL|AVIA|AUTOROUTE|COFIROUTE|SANEF|VINCI|APRR|\bAREA\b|A\.R\.E\.A|RYANAIR|EASYJET|AIR FRANCE|TRANSAVIA|AIRBNB|BOOKING|HOTEL|HOSTEL|AUBERGE|CAMPING|AIRPORT|AEROPORT|\bCFF\b|MERCURE|IBIS|PARKING|TELPARK|INDIGO|TAXI|PEAGE|SELECTA/,'Transport & voyages','Transport & voyages',0],
 [/RESTO|RESTAURANT|SUMUP|BISTRO|BRASSERIE|CAFE|PIZZ|KFC|MCDO|BURGER|SUSHI|BOUILLON|TACOS|FOOD|\bPUB\b|\bBAR\b|TOQUE|UBER ?EAT|DELIVEROO|PATHE|CINE|FRANCEBILLET|WEEZEVENT|TICKET|BILLETTERIE|ARKOSE|VERTIGO|BURRITO|KEBAB|DELICES|STARB|PITAYA|TRAITEUR/,'Restaurants & sorties','Restaurants & sorties',0],
 [/DECATHLON|\bACTION\b|ZARA|KIABI|LEROY|IKEA|CASTORAMA|VINTED|BOTANIC|SEPHORA|NOCIBE|LA POSTE/,'Shopping','Shopping',0]
];
// Mots courants, essayés seulement quand rien de plus précis n'a répondu.
const EXTRA=[
 [/^ASF\b|HORODATEUR|\bEFFIA\b|EASYPARK|NORAUTO|FEU VERT|CARTE GRISE|VELOV|\bVELO (TOULOUSE|BORNE)|SMOVENGO|CITYBIKE|COOLTRA|RIDEMOVI|\bTFL\b|\bTBM\b|KEOLIS|^TAM MONTPELLIER|METROPOLE MOBILIT/,'Transport & voyages'],
 [/PRIXTEL|\bSOSH\b/,'Télécom & abonnements'],
 [/\bPHARM\b|^DOCTEUR\b|^DR\b|FITNESS|BASIC.FIT/,'Santé & bien-être'],
 [/FOURNIL|\bBOULAN\b|MARIE BLACHERE|PATAPAIN|\bPAIN\b|PRIMEUR|SUPERETTE|\bATAC\b|FAMILY CASH|\bCONSUM\b|PANADERIA|PATISSERIE|\bTGTG\b|LA VIE CLAIRE|^FERME\b|\bFRUITS\b|JEFF DE BRUGES|CHOCOLAT|BRIOCHE DOREE/,'Alimentation'],
 [/RISTORANTE|\bTAPAS\b|\bRAMEN\b|POKAWA|BIG FERNAND|\bBUFFET\b|\bCREPE|GELATO|\bGLACES\b|CHIPOTLE|RESTAURATION|\bCANTINE\b|\bCAFFE\b|\bCOFFE\b|\bESCAPE\b|\bASTERIX\b|VULCANIA|PORTAVENTURA|LASERMAXX|THEATRE|\bCINMAS\b/,'Restaurants & sorties'],
 [/LEBONCOIN|ALIEXPRESS|INTERSPORT|\bGEMO\b|CULTURA\b|GRANDE RECRE|\bADOPT\b|CIMALP|KILO SHOP|\bFAGUO\b|BEXLEY|BERCEAU MAGIQUE|^AUBERT\b/,'Shopping']
];
function autoClassify(t){
  const text=norm([t.label,t.detail].join(' ')).replace(/\s+/g,' ');
  const d=norm(t.detail||'').replace(/\s+/g,' ');
  const out=t.amount<0,inn=!out,q=t.src==='qonto',ca=t.src==='ca';
  const iban=(t.cpIban||'').replace(/\s/g,'');
  const R=(cat,why,review)=>({cat,why:why||'',review:!!review});
  // mouvements internes
  if(q&&iban&&(PRIV.ibanCa||[]).some(x=>x&&iban.toUpperCase().includes(cleanIban(x))))return R('Virement Qonto ⇄ CA','Qonto ↔ compte CA');
  if(ca&&/ENVOYE DEPUIS QONTO|VIR INST DE EI/.test(d))return R('Virement Qonto ⇄ CA','Qonto ↔ compte CA');
  if(ca&&inn&&(hit(PRX.moi,d)||/^DE \d{9,}/.test(d)))return R('Virement entre mes comptes','Entre mes comptes');
  if(ca&&/^(ANNUL\. )?(WEB|VIR INST VERS) COMPTE PRO\b/.test(d))return R('Virement Qonto ⇄ CA','Qonto ↔ compte CA');
  if(ca&&out&&hit(PRX.moiInst,d))return R('Virement Qonto ⇄ CA','Virement à ton nom vers Qonto');
  if(ca&&out&&(hit(PRX.moiWeb,d)||/^\d{9,}\b/.test(d)))return R('Virement entre mes comptes','Entre mes comptes');
  if(ca&&out&&/^(\*\* )?(PRLV )?(FRAIS (CARTE|VIREMENT|MODIFICATION)|(COTISATION|FOURNITURE) CARTE)/.test(d))return R('Frais bancaires perso','Frais de la banque');
  if(/REVOLUT/.test(text))return R('Transfert Revolut','Compte Revolut',1);
  if(ca&&inn&&/SALAIRE|\bJUMP GREEN\b/.test(text))return R('Salaires','Salaire reçu');
  if(ca&&inn&&/\bDON (SARKOZY|FAMILIAL|MANUEL)\b|^MAMAN\b/.test(d))return R('Dons reçus (famille)','Don familial');
  if(ca&&!Object.values(PRX.marchands).some(re=>hit(re,text))&&hit(PRX.moiTout,norm(t.label).replace(/[.\s]+/g,' ')))return R('Virement entre mes comptes','Virement à ton nom');
  // investissement
  if(/FINARY|SOWEFUND|SOWE FUND|ETORO|TRADE ?REPUBLIC|ANAXAGO|BIENPRETER|LENDOPOLIS|BINANCE|COINBASE|KRAKEN|BITPANDA|DEGIRO|BOURSORAMA|LINXEA/.test(text)||(q&&iban&&(PRIV.ibanInvest||[]).some(x=>cleanIban(x)===iban.toUpperCase())))
    return R('Investissement',inn?'Retour / retrait investissement':'Versement investissement',inn&&q&&t.qcat==="Chiffre d'affaires");
  if(q&&inn&&hit(PRX.moiNom,text))return R('Investissement','Virement à ton nom depuis un IBAN externe',1);
  if(ca&&/LIVRET|\bLEP\b|\bLDD\b|\bPEL\b|\bCSL\b/.test(text))return R('Épargne (livrets)','Épargne CA',1);
  // fiscalité
  if(/URSSAF/.test(text))return R('URSSAF',inn?'Remboursement URSSAF':'');
  if(q&&/IMPOTCFE|\bCFE\b|COTISATION FONCIERE/.test(text))return R('CFE & autres impôts pro','Cotisation foncière des entreprises');
  if(q&&/SERVICE DES IMPOTS|\bSIE\b|DIRECTION GENERALE DES FINANCES|DGFIP|FINANCES PUBLIQUES|TRESOR PUBLIC/.test(text))return R('TVA & impôts pro (SIE/DGFIP)','À confirmer : TVA ou autre impôt pro ?',1);
  if(ca&&/IMPOT|DGFIP|DIRECTION GENERALE DES FINANCES|FINANCES PUBLIQUES/.test(text))return inn?R("Crédit d'impôt & remb. fiscaux",'Remboursement fiscal'):R('Impôt sur le revenu','');
  // personnes
  if(q&&hit(PRX.personnes,text))return R('À classer','Virements avec un proche : à qualifier',1);
  // revenus
  if(q&&inn){
    if(hit(PRX.clients,text))return R('Encaissements clients','Client connu');
    if(iban&&(Math.abs(t.tva)>0.005||/^F-\d/.test(t.detail||'')))return R('Encaissements clients','Facture TVA');
    if(iban&&t.qcat==="Chiffre d'affaires")return R('Encaissements clients','Suggestion Qonto',1);
    if(iban)return R('À classer','Entrée inconnue',1);
  }
  if(ca&&inn&&!/^Avoir/i.test(t.type||''))return R('Remboursements & entrées diverses','Virement reçu');
  if(q&&/^QONTO$/.test(norm(t.label).trim()))return R('Frais bancaires pro','Frais Qonto');
  if(ca&&/^Cotisation/i.test(t.type||''))return R('Frais bancaires perso','Cotisation carte/compte');
  if(ca&&/^Retrait/i.test(t.type||''))return R('Retraits espèces','');
  for(const c in PRX.marchands)if(hit(PRX.marchands[c],text))return R(c,'Règle personnelle',c==='Formation');
  if(ca&&out&&/^Paiement par carte/i.test(t.type||'')&&/TOTALENERGIES/.test(text))return R('Transport & voyages','Station-service');
  for(const [re,cq,cc,rv] of RULES)if(re.test(text))return R(q?cq:cc,'',rv);
  const m=q&&QCAT_MAP[t.qcat],mq=m&&R(m[0],'Catégorie Qonto : '+t.qcat,m[1]);
  if(mq&&mq.cat!=='À classer')return mq;
  for(const [re,c] of EXTRA)if(re.test(text))return R(c,'',0);
  if(mq)return mq;
  if(inn)return R('Remboursements & entrées diverses','Remboursement / entrée',0);
  return R('À classer','Aucune règle',1);
}
function classify(t,ov){
  const key=merchantKey(t)+'|'+(t.amount<0?'out':'in');
  const o=(ov&&(ov[t.id]||ov[key]));
  if(o&&CATS[o])return {cat:o,group:CATS[o],review:false,why:'Choix manuel',key};
  const r=autoClassify(t);return {cat:r.cat,group:CATS[r.cat],review:r.review,why:r.why,key};
}
function monthsSpan(a,b){if(!a||!b)return 1;const [y1,m1]=a.split('-').map(Number),[y2,m2]=b.split('-').map(Number);return Math.max(1,(y2-y1)*12+(m2-m1)+1);}
setPriv({});
// ==ENGINE_END==
