# Budget réel

App web privée (HTML/CSS/JS, sans framework). Les données sont dans Supabase, accessibles uniquement après connexion.

- `engine.js` : lecture des CSV et classement · `releve.js` : lecture des relevés PDF · `banques.js` : écran de récupération automatique · `app.js` : écrans · `store.js` : connexion, lecture, enregistrement
- `config.js` : adresse du projet et clé **publique**. Ne jamais y mettre une clé `secret` ou `service_role`.
- Aucune donnée personnelle dans ce dépôt : numéros de compte, noms et clients sont dans la table `private_rules`.
