# Arbre généalogique

Application web mono-page, **100 % côté client** (aucun backend), pour construire et
explorer un arbre généalogique. Stack : React + TypeScript + Vite, rendu SVG dans un
canvas zoomable/pannable, Zustand pour l'état, moteur de layout maison (Sugiyama)
isolé en module pur.

## Installation et lancement (Windows, macOS, Linux)

L'application est 100 % statique : pas de base de données, pas de variable
d'environnement, pas de serveur à configurer. Il faut seulement **Node.js**
(version 20 ou plus récente) pour installer les dépendances et lancer les
outils de développement.

### 1. Installer Node.js

Vérifie d'abord si Node est déjà installé et à jour :

```bash
node -v   # doit afficher v20.x ou plus
```

Si besoin, installe-le :

<details>
<summary><strong>macOS</strong></summary>

Avec [Homebrew](https://brew.sh) :

```bash
brew install node
```

Ou télécharge l'installeur `.pkg` depuis [nodejs.org](https://nodejs.org)
(choisir la version **LTS**).
</details>

<details>
<summary><strong>Windows</strong></summary>

Télécharge et lance l'installeur `.msi` **LTS** depuis
[nodejs.org](https://nodejs.org), puis redémarre le terminal.

Ou, avec [winget](https://learn.microsoft.com/windows/package-manager/winget/) :

```powershell
winget install OpenJS.NodeJS.LTS
```

Les commandes ci-dessous fonctionnent telles quelles dans **PowerShell**,
**cmd.exe** ou un terminal **WSL**.
</details>

<details>
<summary><strong>Linux</strong></summary>

Le paquet des dépôts officiels est souvent ancien : préfère
[NodeSource](https://github.com/nodesource/distributions) ou
[nvm](https://github.com/nvm-sh/nvm) :

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs
# ou, via nvm (fonctionne sur toutes les distributions) :
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
nvm install --lts
```
</details>

### 2. Récupérer le projet et installer les dépendances

```bash
git clone https://github.com/<ton-compte>/familly-tree.git
cd familly-tree
npm install
```

### 3. Lancer l'application

```bash
npm run dev
```

Puis ouvre l'URL affichée dans le terminal (par défaut
**http://localhost:5173**) dans ton navigateur. Le rechargement à chaud est
actif : toute modification du code se reflète immédiatement.

### Autres commandes utiles

```bash
npm run build      # build de production (tsc -b && vite build) -> dossier dist/
npm run preview    # sert le build de production localement, pour vérifier avant déploiement
npm run test       # suite de tests (vitest) — moteur de layout et cas limites
npm run test:watch # tests en mode watch
npm run lint       # oxlint
```

`npm run build` produit un dossier `dist/` **entièrement statique**,
déployable tel quel sur n'importe quel hébergeur de fichiers statiques
(GitHub Pages, Netlify, Vercel, ou même en local avec
`npx serve dist` / `python -m http.server --directory dist`). Aucun backend
n'est nécessaire, à aucun moment.

### Dépannage

- **`node: command not found`** après installation : ferme et rouvre le
  terminal (ou redémarre la session) pour que le `PATH` soit rechargé.
- **Port 5173 déjà utilisé** : Vite choisit automatiquement le port suivant
  disponible (5174, 5175…) — regarde l'URL affichée dans le terminal.
- **Erreurs à l'installation (`npm install`)** liées à une version de Node
  trop ancienne : vérifie `node -v` (≥ 20 requis) et mets à jour si besoin.

## Modèle de données

Le cœur du projet est un **graphe biparti** à deux types de nœuds : `Person` et
`Union`. Une personne ne stocke **jamais** de lien "père/mère" en dur — tout passe
par les unions (`unionParentale`, `unions[]`). C'est ce qui permet nativement de
représenter :

- des remariages multiples avec enfants de chaque lit,
- des demi-frères/sœurs,
- deux sœurs mariées à deux frères (double alliance) sans dupliquer personne,
- des couples de même sexe, l'adoption, un parent unique ou inconnu,
- des mariages consanguins (cycle dans le graphe, détecté et tracé en pointillé).

Voir `src/types/model.ts` pour le détail des champs.

## Format `.gene`

Un fichier `.gene` est un JSON versionné avec la structure suivante :

```jsonc
{
  "version": 1,
  "meta": {
    "titre": "Famille Martin",
    "crééLe": "2026-01-01T10:00:00.000Z",
    "modifiéLe": "2026-08-19T18:32:00.000Z",
    "auteur": "optionnel"
  },
  "persons": [
    {
      "id": "person_...",
      "prénom": "Jeanne",
      "nom": "Martin",
      "nomDeNaissance": "Dupont",
      "sexe": "F",              // "F" | "M" | "X" | "inconnu"
      "dateNaissance": "1923-05-14",   // ISO 8601 partiel autorisé : "1923", "1923-05", "1923-05-14"
      "lieuNaissance": "Lyon",
      "dateDécès": "1998-02-01",
      "lieuDécès": "Lyon",
      "vivant": false,
      "photo": "data:image/jpeg;base64,...",  // dataURL, optionnel
      "profession": "Institutrice",
      "notes": "…",
      "champsPersonnalisés": [{ "clé": "Religion", "valeur": "…" }],
      "unions": ["union_a", "union_b"],  // unions dont elle est partenaire
      "unionParentale": "union_p",        // union dont elle est un enfant (0 ou 1)
      "groupeJumeaux": "twins_1"          // optionnel, partagé entre jumeaux
    }
  ],
  "unions": [
    {
      "id": "union_...",
      "partenaires": ["person_a", "person_b"],  // 1 ou 2 ids (parent unique / inconnu = 1)
      "type": "mariage",   // "mariage" | "union libre" | "divorce" | "inconnu"
      "dateDébut": "1945-06-10",
      "dateFin": null,
      "lieu": "Lyon",
      "enfants": [{ "personId": "person_c", "lien": "biologique" }]  // "biologique" | "adopté" | "reconnu"
    }
  ],
  "vueParDéfaut": {
    "mode": "arbre",       // "arbre" | "ascendance" | "descendance"
    "personneFocalId": null,
    "zoom": 1,
    "pan": { "x": 0, "y": 0 }
  }
}
```

`src/persistence/gene.ts` contient la sérialisation/désérialisation (avec migration
douce des champs manquants pour rester tolérant aux fichiers plus anciens).

### Export GEDCOM 5.5.1

`src/persistence/gedcom.ts` exporte/importe un **sous-ensemble** de GEDCOM 5.5.1 :
individus (nom, sexe, naissance, décès, profession, note) et familles (conjoints,
enfants, mariage, divorce). Limitations connues, propres au format GEDCOM lui-même :

- les champs personnalisés, photos et le type précis de filiation (adopté/reconnu)
  ne sont pas mappés dans le standard et sont donc perdus à l'export ;
- les couples de même sexe sont exportés avec des tags `HUSB`/`WIFE` génériques
  (GEDCOM 5.5.1 n'a pas de représentation neutre standard).

### Persistance locale

- **Autosauvegarde IndexedDB** : à chaque modification (debounce ~800 ms), l'état
  complet est sauvegardé dans IndexedDB (`src/persistence/indexeddb.ts`), ce qui
  alimente l'écran d'accueil (« Reprendre "Famille Martin" »).
- **File System Access API** (`src/persistence/fileSystemAccess.ts`) : si le
  navigateur la supporte, `Ctrl+S` réécrit directement le fichier `.gene` d'origine
  ouvert via le sélecteur natif. Sinon, repli automatique sur le téléchargement
  classique du fichier.

## Moteur de layout (`src/layout/`)

Module **pur et testable indépendamment du DOM** : entrée `{ persons, unions }` +
une fonction de mesure de carte → sortie `{ nodes, edges, width, height }`. Aucune
dépendance React. Pipeline en 4 passes, une par fichier :

1. **`generations.ts`** — attribution des générations. Les partenaires d'une union
   sont fusionnés (Union-Find) dans une même "classe de génération" avant le calcul
   du plus long chemin, ce qui garantit qu'ils sont *toujours* sur la même rangée.
   La détection de cycle (mariage consanguin) se fait via une pile de récursion :
   toute arête qui referme un cycle est coupée (`cutBackEdges`) plutôt que de
   provoquer une boucle infinie, et sera tracée en pointillé par le routage.
2. **`virtualNodes.ts`** — quand un mariage "tire" un partenaire vers une
   génération bien plus profonde que celle suggérée par sa propre lignée (mariage
   inter-générationnel), les arêtes union→enfant qui en résultent et qui
   traversent plusieurs rangées reçoivent des nœuds virtuels intermédiaires (un par
   rangée traversée), utilisés par l'ordonnancement et le routage.
3. **`ordering.ts`** — minimisation des croisements par barycentre itératif
   (Sugiyama), avec deux contraintes dures : les partenaires d'une union restent
   toujours adjacents (bloc rigide couple↔union↔couple), et une fratrie reste
   contiguë, triée par date de naissance.
4. **`coordinates.ts`** — coordonnées X par relaxation itérative (alignement des
   enfants sous leur union, des unions vers la moyenne de leurs enfants, résolution
   de collisions), largeur de carte mesurée réellement (`cardSize.ts`, `canvas
   measureText`, jamais une constante arbitraire), puis centrage final exact des
   nœuds Union entre leurs partenaires.
5. **`routing.ts`** — routage orthogonal des arêtes avec allocation de canaux
   horizontaux (coloration d'intervalles) pour que deux liens parallèles ne se
   superposent jamais dans un même espace inter-génération ; coins arrondis
   appliqués au rendu (`components/Canvas/edgePath.ts`).

`engine.ts` orchestre les 4 passes. Pour les arbres de 500+ personnes, le calcul est
délesté vers un Web Worker (`src/workers/layout.worker.ts`) au-delà de 150
personnes ; en dessous, calcul synchrone pour une latence minimale. Le rendu SVG
virtualise également l'affichage (seuls les nœuds dans le viewport + une marge sont
montés dans le DOM au-delà de 300 nœuds).

### Tests (`src/layout/engine.test.ts`)

Couvre explicitement les cas limites demandés :

- couple simple, fratrie triée par date de naissance,
- **deux sœurs mariées à deux frères** (double alliance),
- **remariages multiples** avec enfants de chaque lit,
- couples de même sexe, adoption, parent unique, parent inconnu,
- **mariage consanguin** : absence de boucle infinie (assertion de temps), arête
  coupée et tracée en pointillé,
- mariage entre cousins (lignées convergentes, sans cycle réel),
- jumeaux et personnes isolées,
- **insertion de nœuds virtuels** pour un mariage inter-générationnel,
- passage à l'échelle sur un arbre de 500+ personnes (absence de chevauchement de
  cartes, temps de calcul borné).

## Interactions

- Double-clic sur le canevas vide → crée une personne racine.
- Sélection d'une personne → panneau latéral avec édition inline et actions
  *Ajouter parents / frère-sœur / conjoint / enfant*.
- *Ajouter frère/sœur* impose le choix entre (a) mêmes deux parents, (b) demi-frère
  avec choix du parent partagé, (c) nouveaux parents (seul choix possible si la
  personne n'a pas encore de parents).
- *Ajouter enfant* demande à quelle union se rattacher si la personne en a
  plusieurs.
- Chaque dialogue permet de rattacher une **personne déjà existante** (recherche
  floue) plutôt que d'en créer une nouvelle — c'est ce mécanisme qui évite de
  dupliquer une personne dans les scénarios de double alliance.
- Suppression avec confirmation ; les unions orphelines (0 partenaire et 0 enfant)
  sont nettoyées automatiquement.
- Annuler/Rétablir (`Ctrl+Z` / `Ctrl+Shift+Z`) sur toutes les mutations, via un
  historique immuable dans le store Zustand (`src/store/treeStore.ts`).

## Vues et UI

- Vue arbre complet, vue ascendance (`src/layout/subgraph.ts`), vue descendance.
- Recherche floue avec surbrillance + centrage sur une personne.
- Minimap, zoom to fit, molette + pincement tactile.
- Cartes : photo, nom, années, icône de sexe, liseré de deuil, marqueur jumeaux.
- Thème clair/sombre (`prefers-color-scheme` par défaut, bascule manuelle),
  responsive, navigation clavier (cartes/unions focusables, `Enter`/`Espace` pour
  sélectionner, `Échap` pour fermer un dialogue).

## Limites connues

- Une personne ayant 3 conjoints ou plus est linéarisée en chaîne (elle ne peut pas
  être visuellement adjacente à plus de deux unions à la fois) — comportement
  courant des logiciels de généalogie, documenté dans `ordering.ts`.
- L'export GEDCOM est un sous-ensemble fonctionnel (voir plus haut), pas une
  implémentation exhaustive de la norme 5.5.1.
