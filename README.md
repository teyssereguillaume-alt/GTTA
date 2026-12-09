# ASPHALTE 🚗

Un jeu **open world** en deux versions :
- **Marseille 3D**, jouable directement, sans aucune clé API ;
- **Street View**, dans les vraies rues du monde entier (clé Google Maps requise).

Tu marches, tu « empruntes » des voitures, tu enchaînes les contrats et tu sèmes la police, de Paris à Tokyo.

## 🏙️ Marseille 3D : jouable sans clé API

`/marseille/` est un monde ouvert en 3D (three.js) recréé d'après la **géographie réelle de Marseille** :
- **Lieux** : le trait de côte, le Vieux-Port et ses bateaux, la colline de Notre-Dame de la Garde (~150 m), la Canebière, le Prado, la Corniche, le port de commerce…
- **Monuments** : la Bonne Mère, l'Ombrière, le fort Saint-Jean, le MuCEM, la Major, le fort Saint-Nicolas, le Pharo, Saint-Victor, la gare Saint-Charles, le palais Longchamp, le Vélodrome, les tours CMA CGM et La Marseillaise, la Porte d'Aix, les Réformés, le David, le château d'If et le Frioul.
- **Ville vivante** : immeubles aux toits de tuiles, palmiers et platanes, circulation, piétons, voitures garées.
- **Jeu** : vol de voitures (conduite arcade, frein à main, dégâts), police qui te poursuit physiquement, 6 missions dont la **course de la Corniche** et la **montée de la Bonne Mère**, billets à ramasser, mini-carte, grande carte avec GPS et taxi.
- **Sauvegarde** automatique dans le navigateur.

Commandes : ZQSD/WASD/flèches · souris pour la caméra · Maj courir · E voler/quitter une voiture · Espace frein à main · H klaxon · R remettre la voiture sur la route · T téléphone · M carte · P pause.

Aucune clé ni service externe : three.js est inclus dans `public/vendor/`. Fonctionne aussi sur GitHub Pages.

## Mode Street View : fonctionnalités

- **Déplacement libre** dans Street View, à pied ou en voiture (accélération, freinage, marche arrière, volant, carrosserie qui s'abîme).
- **5 types de missions** via le téléphone (`T`) : livraison express, chauffeur clandestin, casse de supérette, tournée de recouvrement, course de rue.
- **Système de chaleur et de poursuite** : vol de voiture repéré, radar, alarme… La police te suit. Il faut creuser l'écart pour la semer, sinon c'est l'interpellation et l'amende.
- **Billets à ramasser** dans les rues, visibles en 3D dans Street View.
- **Mini-carte** et grande carte (`M`) avec **taxi** : clique sur une rue pour t'y téléporter (payant).
- Argent, réputation et niveaux (les contrats paient mieux), avec sauvegarde automatique dans le navigateur.
- Sons générés en direct (moteur, sirène, klaxon), contrôles tactiles sur mobile.
- 8 villes au choix, « Surprise » (18 autres villes) ou **ta position**.

## Commandes

| Touche | Action |
|---|---|
| ZQSD / WASD / flèches | Avancer, reculer, tourner |
| Souris | Regarder autour |
| E | Voler / quitter une voiture |
| T | Téléphone (missions) |
| M ou clic sur la mini-carte | Grande carte (clic sur une rue = taxi) |
| Espace | Klaxon |
| C (maintenu) | Regarder derrière |
| P / Échap | Pause |

---

## 1. Obtenir une clé Google Maps

1. Va sur <https://console.cloud.google.com/> et crée un projet.
2. Associe un **compte de facturation** (obligatoire, même si Google offre un quota gratuit chaque mois).
3. *API et services → Bibliothèque* : active **Maps JavaScript API**. Street View en fait partie.
4. *API et services → Identifiants → Créer des identifiants → Clé API*.
5. **Restreins la clé** (important, car elle est visible dans le navigateur) :
   - *Restrictions liées aux applications* → **Sites web** :
     - `https://TON-APP.onrender.com/*`
     - `http://localhost:3000/*` (pour tester en local)
   - *Restrictions d'API* → uniquement **Maps JavaScript API**.
6. Conseillé : dans *Quotas*, plafonne le nombre de requêtes par jour, et crée une **alerte de budget** dans la Facturation.

## 2. Tester en local

```bash
GOOGLE_MAPS_API_KEY=ta_cle npm start
```
Puis ouvre <http://localhost:3000>. Sans variable, le jeu demande la clé directement dans la page.

## 3. Mettre le code sur GitHub

```bash
git remote add origin https://github.com/TON-PSEUDO/asphalte.git
git push -u origin main
```

## 4. Déployer sur Render

**Option Blueprint (la plus simple)** : le fichier `render.yaml` est déjà prêt.
1. Sur <https://dashboard.render.com> : **New → Blueprint**, choisis ton dépôt GitHub.
2. Render demande la valeur de `GOOGLE_MAPS_API_KEY` : colle ta clé.
3. Valide. L'URL ressemble à `https://asphalte-xxxx.onrender.com`.
4. Ajoute cette URL exacte dans les restrictions de ta clé Google (étape 1.5).

**Option manuelle** : *New → Web Service*, runtime Node, build `npm install`, start `node server.js`, puis ajoute la variable d'environnement `GOOGLE_MAPS_API_KEY`.

> Sur l'offre gratuite de Render, le service se met en veille après ~15 min d'inactivité. La première visite qui suit peut prendre jusqu'à une minute.

Chaque push sur `main` redéploie automatiquement.

## Structure

```
server.js         Serveur Node sans dépendance (sert public/ + injecte la clé)
render.yaml       Configuration Render (Blueprint)
public/index.html Page et HUD
public/style.css  Styles
public/game.js    Tout le jeu (mode Street View)
public/marseille/ Marseille 3D (geo.js = géographie, world.js = ville, game.js = gameplay)
public/vendor/    three.js (licence MIT)
```

## Idées d'évolution

- Classement en ligne (petite base de données sur Render).
- Plus de missions (filature, escorte, livraison fragile où la carrosserie compte).
- Radio avec flux libres de droits.
- Mode multijoueur (WebSocket) pour voir les autres joueurs sur la carte.
