// ---------- Échéances de l'année : utilisées par l'onglet Rappels et par la fonction Supabase qui alimente Google Agenda ----------
const EC_DEF={invDay:25,ursDay:25,jumpDay:5,salDay:27,tvaFreq:0,tvaDay:20};
const EC_MOIS=['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
const ecPad=n=>String(n).padStart(2,'0');
const ecAdd=(k,n)=>{const i=+k.slice(0,4)*12+(+k.slice(5,7)-1)+n;return Math.floor(i/12)+'-'+ecPad(i%12+1);};
const ecNom=k=>EC_MOIS[+k.slice(5,7)-1]+' '+k.slice(0,4);
const ecJour=(k,d)=>{const max=new Date(Date.UTC(+k.slice(0,4),+k.slice(5,7),0)).getUTCDate();return k+'-'+ecPad(Math.min(Math.max(1,Math.round(d)||1),max));};
// p : réglages ; debut : 'AAAA-MM' ; n : nombre de mois. Rend [{cle,date,titre,texte}].
function echeances(p,debut,n){
  p=Object.assign({},EC_DEF,p||{});const out=[],add=(cle,date,titre,texte)=>out.push({cle,date,titre,texte});
  for(let i=0;i<n;i++){
    const k=ecAdd(debut,i),avant=ecAdd(k,-1),m=+k.slice(5,7),fin=ecJour(k,31);
    add('facture|'+k,ecJour(k,p.invDay),'Facturer '+ecNom(k),'Envoyer la facture du mois au client, puis vérifier dans Budget réel > Rappels.');
    add('urssaf|'+k,ecJour(k,p.ursDay),'URSSAF : déclarer le CA de '+ecNom(avant),'Montant HT encaissé en '+ecNom(avant)+'. Date limite : '+fin.split('-').reverse().join('/')+', même si le CA est nul.');
    add('frais|'+k,ecJour(k,p.jumpDay),'JUMP : envoyer les frais pro','Liste prête dans Budget réel > Rappels > Frais pro à envoyer à JUMP.');
    add('salaire|'+k,ecJour(k,p.salDay),'JUMP : saisir mon salaire de '+ecNom(k),'À faire avant le '+fin.split('-').reverse().join('/')+' à 23 h 59. Sinon JUMP valide 0 €.');
    if(p.tvaFreq===1&&k>='2027-02')add('tva|'+k,ecJour(k,Math.min(p.tvaDay,14)),'TVA : déclaration CA3 de '+ecNom(avant),'Date limite entre le 15 et le 24 selon ton entreprise : voir ton espace professionnel sur impots.gouv.fr.');
    if(p.tvaFreq===3&&k>='2027-04'&&(m-1)%3===0)add('tva|'+k,ecJour(k,Math.min(p.tvaDay,14)),'TVA : déclaration CA3 du '+(m===1?4:(m-1)/3)+(m===4?'er':'e')+' trimestre','Date limite entre le 15 et le 24 selon ton entreprise : voir ton espace professionnel sur impots.gouv.fr.');
    if(p.tvaFreq&&k==='2027-04')add('ca12|2026','2027-04-27','TVA : dernière déclaration annuelle (CA12) de 2026','Date limite : 4 mai 2027.');
    if(m===12)add('cfe|'+k,k+'-10','CFE : payer la cotisation foncière','Date limite habituelle : 15 décembre. Avis dans ton espace professionnel impots.gouv.fr.');
  }
  return out;
}
