# Budget réel

App web privée (HTML/CSS/JS, sans framework). Les données sont dans Supabase, accessibles uniquement après connexion.

- `engine.js` : lecture des CSV et classement · `releve.js` : lecture des relevés PDF · `banques.js` : écran de récupération automatique · `app.js` : écrans · `store.js` : connexion, lecture, enregistrement
- `preuves.js` : factures, mails, liens vers les relevés, déclarations comparées aux factures · `rappels.js` : rappels, JUMP, Google · `taches.js` : tâches à cocher, tâches de fond, fiche société · `flux.js` : graphiques de flux et suivi d'un montant · `echeances.js` : dates des rappels · `script-google.txt` : script à coller dans Google Apps Script (la clé y est ajoutée au moment de la copie)
- `config.js` : adresse du projet et clé **publique**. Ne jamais y mettre une clé `secret` ou `service_role`.
- Aucune donnée personnelle dans ce dépôt : numéros de compte, noms et clients sont dans la table `private_rules`.
