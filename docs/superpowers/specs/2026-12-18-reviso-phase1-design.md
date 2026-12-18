# Reviso — Phase 1 : Socle PWA, Base Dexie & Arborescence 5 niveaux

> Document de conception. Référence produit complète : [`SPEC.md`](../../../SPEC.md) (sections 1 à 6).
> Ce document ne couvre **que la Phase 1** et précise ce que `SPEC.md` laisse ouvert.

## 1. Intention

Reviso est une PWA de révision 100 % locale pour étudiants en chimie / médecine (le propriétaire et ses amis), déployée en lecture seule sur GitHub Pages, sans compte ni backend. La Phase 1 pose le socle sur lequel toutes les phases suivantes s'appuient : projet, base de données complète, navigation, thème, et l'onglet **Programme** (arborescence à 5 niveaux) entièrement fonctionnel.

Pourquoi ce découpage : les phases 2 à 6 (cartes, FSRS, stats, import/export) dépendent toutes du schéma de données et de l'arborescence. Les figer correctement maintenant évite des migrations Dexie douloureuses plus tard.

## 2. Objectifs, non-objectifs, anti-objectifs

**Objectifs (Phase 1)**
1. Projet Vite + React + TypeScript + Tailwind initialisé à la racine du dossier, dépendances listées dans le prompt installées (`dexie`, `dexie-react-hooks`, `lucide-react`, `vite-plugin-pwa`, `ts-fsrs`, `katex`, `zod`, `papaparse`, `@types/papaparse`, `@types/katex`).
2. PWA installable et fonctionnelle hors-ligne, compatible GitHub Pages.
3. Types complets (`src/types/`) et schéma Dexie complet (`src/db/database.ts`) couvrant **toutes** les tables de la section 3 de `SPEC.md`.
4. Données de démonstration réalistes (Chimie + Médecine) chargeables en 1 clic si la base est vide.
5. Layout adaptatif 5 onglets (Accueil, Programme, Entraînement, Créer & Partager, Outils), thème clair / sombre / système.
6. Onglet Programme : CRUD complet des 5 niveaux, réorganisation, archivage / désarchivage à chaque niveau, interrupteurs « Vu en cours », suppression en cascade.
7. `npm run build` passe sans erreur.

**Non-objectifs (phases ultérieures)**
- Création / affichage / révision des cartes (Phase 2–3). Les cartes de démo existent en base mais ne sont pas affichées.
- Bouton « Réviser » fonctionnel (il peut être absent ou désactivé en Phase 1 ; la logique d'éligibilité, elle, est écrite — voir §5.5).
- Tableau de maîtrise, fiches de synthèse, tâches hors-Anki, chronomètre, dashboard complet (Phase 4).
- Import / export / bibliothèque / backup (Phase 5). Workflow GitHub Actions (Phase 6).

**Anti-objectifs (échec même si « ça marche »)**
- Tout backend, compte, connexion, ou bouton d'administration dans l'interface.
- Le terme « sangsue » où que ce soit (code ou UI) : uniquement **`Points faibles`**.
- Une interface chargée / gamifiée ; on vise sobre type Notion / Apple Notes.
- Perte silencieuse de données (suppression sans confirmation, données effacées par le navigateur sans qu'on ait tenté de l'empêcher).

## 3. Contraintes

- Stack, types TypeScript, noms de tables Dexie et arborescence : **exactement** ceux de `SPEC.md` §2–3.
- 100 % hors-ligne après premier chargement.
- Responsive : desktop ≥ 1024 px (barre latérale pliable) et mobile/tablette (barre inférieure 5 onglets).
- Identifiants UUID v4 pour toutes les entités partagées (`crypto.randomUUID()`, disponible en HTTPS et sur `localhost`).
- Déploiement cible : GitHub Pages, dépôt nommé `reviso` → `base: '/reviso/'` dans Vite (centralisé dans une constante pour pouvoir le changer facilement).

## 4. Approches considérées (navigation / routage)

La stack étant imposée, le choix structurant était la navigation entre onglets et niveaux de l'arborescence, à cause de GitHub Pages et du bouton « retour » mobile.

| Approche | Avantages | Inconvénients |
|---|---|---|
| **A. Hash routing** (`react-router`, `createHashRouter`, ex. `/reviso/#/programme/<nodeId>`) | Bouton retour mobile = remonter d'un niveau ; rechargement et liens profonds fonctionnent ; zéro configuration hors-ligne / GitHub Pages | Un `#` dans l'URL |
| B. URLs propres (`BrowserRouter`) | URLs esthétiques | Astuce `404.html` propre à GitHub Pages, fragile au premier chargement et hors-ligne |
| C. Pas de routeur (onglet en état local) | Le plus simple | Le bouton retour quitte l'appli au lieu de remonter d'un niveau — incompatible avec la navigation par niveaux mobile |

**Choix du propriétaire : A.**

## 5. Ce qui a été décidé

### 5.1 Onglet Programme — affichage (décision du propriétaire : option C)

- **Desktop (≥ 1024 px) : arbre dépliable** type Notion (colonne de gauche).
- **Mobile / tablette (< 1024 px) : navigation par niveaux** type Apple Notes / Fichiers : un niveau par écran, fil d'Ariane cliquable en haut, bouton retour système = niveau parent.
- **Desktop = arbre à gauche + panneau de détail à droite** (décision du propriétaire), type Apple Notes / Finder. Cliquer un élément le sélectionne et affiche son détail à droite.
- **Le panneau de détail desktop et l'écran d'un niveau sur mobile sont le même composant** : un « écran de nœud » qui affiche l'en-tête du nœud et la liste de ses enfants. Sur mobile, il occupe tout l'écran ; sur desktop, il occupe le panneau de droite.
- **Contenu de l'écran de nœud en Phase 1 :** en-tête (nom, couleur pour une matière, date d'examen pour un semestre / une matière, badges « archivé » / « en pause », interrupteur « Vu en cours » pour chapitre / sous-chapitre, menu `⋯`), puis la liste des enfants avec leur interrupteur, leur état et le nombre d'enfants, et un bouton `+` du type inférieur. La racine (rien de sélectionné) liste les années.
- **Réservé pour la suite (ne pas construire en Phase 1, mais prévoir la place) :** pour une matière, la liste des chapitres deviendra le tableau de maîtrise de la Phase 4 (colonnes Maîtrise, Dernière révision, Passages, Taux, Tombé X×, tâches hors-Anki, Fiche) ; pour un chapitre / sous-chapitre, l'écran ajoutera les cartes (Phase 2), la fiche de synthèse et le bouton « Réviser » (Phases 3–4).
- Les deux vues lisent la même source de données et partagent les mêmes actions.

```
Desktop
Programme                         [+ Année]  [☐ Afficher archivés]
▾ L2 Médecine
  ▾ S3                     📅 Partiel 12/01
    ▾ ● Biochimie
      ▸ Ch.1 Enzymologie            [Vu en cours ●━]   ⋯
      ▾ Ch.2 Métabolisme            [Vu en cours ●━]   ⋯
          Glycolyse                 [Vu en cours ━○]   ⋯  (en pause)

Mobile
‹ S3 › Biochimie
┌──────────────────────────────┐
│ Ch.1 Enzymologie     ●━   ›  │
│ Ch.2 Métabolisme     ●━   ›  │
└──────────────────────────────┘
                [+ Chapitre]

Desktop — détail d'une matière (Phase 1 : liste des enfants ; colonnes de maîtrise en Phase 4)
┌ Arbre ──────────┬ ● Biochimie        📅 12/01        ⋯ ───┐
│ ▾ S3            │ Chapitres                  [+ Chapitre] │
│   ▸ Biochimie ◀ │ ⠿ Enzymologie   ●━  3 sous-ch.          │
│   ▸ Physio      │ ⠿ Métabolisme   ●━  2 sous-ch.          │
└─────────────────┴─────────────────────────────────────────┘
```

Routes (proposition, ajustable par le builder) : `#/` Accueil, `#/programme` racine, `#/programme/:nodeId` nœud courant (écran plein sur mobile, sélection + panneau de détail sur desktop ; l'arbre déplie automatiquement les ancêtres du nœud), `#/entrainement`, `#/creer`, `#/outils`.

### 5.2 Règles de l'arborescence

- Hiérarchie stricte : `year → semester → subject → chapter → subchapter`. On ne peut créer qu'un enfant du type immédiatement inférieur. Le sous-chapitre est facultatif (un chapitre peut n'en avoir aucun). Pas d'enfant sous un sous-chapitre.
- **Actions via menu `⋯`** sur chaque élément : Renommer, Couleur (Matière), Date d'examen (Semestre et Matière), Archiver / Désarchiver, Supprimer. Renommage aussi par double-clic sur desktop. Création via un bouton `+` contextuel (« + Année », « + Semestre », …).
- **Réorganisation** par poignée de glisser-déposer (`dnd-kit`, souris et tactile), **au sein d'un même parent uniquement** (pas de déplacement entre parents en Phase 1). Le champ `order` est réécrit pour les frères concernés.

### 5.3 Archivage (décision du propriétaire)

- Possible **à chacun des 5 niveaux**, avec Archiver **et** Désarchiver pour chaque niveau.
- Un élément archivé — et tout ce qu'il contient — **n'apparaît pas dans la Session du jour**.
- L'archivage d'un parent est **hérité par calcul** : on ne modifie pas le champ `archived` des enfants. Désarchiver le parent restaure exactement l'état antérieur de chaque enfant.
- Dans l'arbre, les éléments archivés sont masqués par défaut ; la case **« Afficher archivés »** les montre grisés avec un badge 🗄 (ceux archivés par héritage aussi, grisés).
- *Choix de conception (non tranché par le propriétaire) :* le bouton « Réviser » est masqué sur un élément archivé ou dont un ancêtre est archivé.

### 5.4 « Vu en cours »

- Interrupteur affiché sur les **chapitres et sous-chapitres** (le champ existe sur tous les nœuds, défaut `true`, mais n'est pas exposé pour les niveaux supérieurs). Le niveau carte (3e niveau) viendra avec les cartes en Phase 2.
- Couper un chapitre **ne modifie pas** les sous-chapitres : ils apparaissent grisés « en pause » et retrouvent leur état propre quand le chapitre est rallumé — conforme à la règle de priorité de `SPEC.md` §4.2.

### 5.5 Règle d'éligibilité (implémentée en Phase 1, utilisée en Phase 3)

Une carte est éligible à la Session du jour si et seulement si :

```
aucun ancêtre archivé (année, semestre, matière, chapitre, sous-chapitre éventuel)
&& chapitre.seenInClass
&& (sousChapitre?.seenInClass ?? true)
&& card.seenInClass
```

À fournir sous forme de fonctions pures testées, par ex. `getNodeEffectiveState(nodeId, nodesById) → { archived, archivedInherited, paused, pausedInherited }` et `isCardEligible(card, nodesById)`. L'UI de l'arbre utilise la première pour griser / badger.

### 5.6 Suppression (choix de conception, proposé et non contesté)

- Suppression **en cascade** de tout le sous-arbre : nœuds descendants, cartes rattachées, leur `cardProgress`, `studySheets` liées, `questions` liées (par `subjectId` / `chapterId` / `cardId`), et médias devenus orphelins.
  - Supprimer un chapitre supprime les questions qui pointent sur ce chapitre ou ses cartes ; une question liée seulement à la matière est conservée.
  - *Choix du concepteur :* les `studySessions` et `dailyActivity` (historique de temps) ne sont **jamais** supprimés ; un `subjectId` qui ne pointe plus sur rien s'affichera « Matière supprimée » (Phase 4).
  - *Choix du concepteur :* les réglages propres à la matière dans `appSettings` (plafond de nouvelles cartes par matière) sont retirés.
- **Confirmation obligatoire** affichant les comptes (« Supprimer Biochimie ? 4 chapitres, 12 sous-chapitres, 87 cartes seront supprimés définitivement. »).
- Exécutée dans une transaction Dexie unique. L'archivage est présenté comme la voie normale pour un semestre terminé.

### 5.7 Protection des données (choix de conception, proposé et non contesté)

- Au démarrage : `navigator.storage.persist()` (si disponible) pour demander un stockage persistant.
- Sur iOS / iPadOS hors mode installé (Safari peut purger les données d'un site non installé après ~7 jours sans visite) : bandeau discret et masquable invitant à « Ajouter à l'écran d'accueil », avec la marche à suivre.

### 5.8 Données de démonstration

- Bouton libellé exactement **« Charger un exemple »** (décision du propriétaire), visible quand la base ne contient aucun nœud (état vide de l'onglet Programme, et de l'Accueil).
- Contenu réaliste Chimie + Médecine : au moins 1 année, 2 semestres (dont 1 archivé pour illustrer), 2–3 matières avec couleur et date d'examen, chapitres avec et sans sous-chapitres, quelques éléments « Vu en cours » désactivés, et des cartes de chaque `CardType` (dont tags « Annale 2024/2025 » et formules `\ce{}` / LaTeX) pour servir aux phases suivantes.
- *Choix du concepteur :* la démo inclut aussi un jeu de `cardProgress` plausible (cartes dues aujourd'hui, en retard, quelques-unes avec `lapses >= 3` et `isWeakPoint: true`) et un peu de `dailyActivity`, pour que les phases 3–4 aient de quoi s'afficher.
- *Choix du concepteur :* les identifiants des racines chargées par la démo sont mémorisés dans `appSettings` (`demoRootIds`) ; une action **« Retirer l'exemple »** (onglet Outils) supprime ce sous-arbre en cascade, pour qu'un ami puisse repartir de zéro sans tout effacer à la main.

### 5.9 Layout, thème, autres onglets

- Barre latérale pliable (desktop) et barre inférieure (mobile), 5 onglets avec icônes `lucide-react`.
- Thème Clair / Sombre / Système, persistant dans `appSettings`, appliqué sans flash au chargement. Sélecteur dans l'onglet Outils (section Paramètres minimale) ; un raccourci dans la barre latérale est laissé au builder.
- Accueil, Entraînement, Créer & Partager, Outils : pages placeholder sobres indiquant la phase à venir (l'Accueil affiche « Charger un exemple » si la base est vide).

### 5.10 Choix techniques (choix du concepteur, acceptés sans objection)

- React 19, Tailwind CSS v4 (plugin Vite officiel), dernière version de Vite compatible avec `vite-plugin-pwa`.
- Lecture des données via `useLiveQuery` (`dexie-react-hooks`) ; pas de bibliothèque d'état globale.
- `react-router` (hash router), `dnd-kit` pour le glisser-déposer (dépendances ajoutées à la liste du prompt).
- PWA : manifeste « Reviso », `display: standalone`, icônes 192/512 + apple-touch-icon, précache de tous les assets (y compris polices KaTeX pour les phases suivantes), `base`/`scope`/`start_url` compatibles `/reviso/`.
- `appSettings` initialisé avec les défauts de `SPEC.md` (rétention 0.90, barème QCM 1 / 0.5 / 0.2 / 0, compteurs de sauvegarde).
- **`CardProgress` et `ts-fsrs` (choix du concepteur) :** `CardProgress` est le format de stockage de Reviso et garde les champs de `SPEC.md` §3.3. Les versions récentes de `ts-fsrs` ont fait évoluer leur type `Card` (ajout de `learning_steps`, `elapsed_days` déprécié) : on **fige la version majeure** installée dans `package.json`, on ajoute uniquement les champs optionnels exigés par cette version (ex. `learning_steps?`), et la conversion `CardProgress ⇄ Card ts-fsrs` vivra dans `engine/fsrs.ts` (Phase 3).
- **Création de `cardProgress` (choix du concepteur) :** une ligne n'est créée qu'à la **première révision**. Une carte sans `cardProgress` est une carte « nouvelle » (sert au plafond quotidien de nouvelles cartes).
- **Rattachement des cartes (conforme à `SPEC.md`) :** un chapitre qui a des sous-chapitres peut aussi avoir des cartes rattachées directement (`subchapterId` absent). Créer un sous-chapitre ne déplace pas les cartes existantes du chapitre.
- **Mises à jour de l'appli (choix du concepteur) :** `vite-plugin-pwa` en mode `prompt` : bandeau « Nouvelle version disponible — Recharger » plutôt qu'un rechargement silencieux qui couperait une session. La base gère l'événement `versionchange` de Dexie (fermeture propre de l'ancienne connexion) pour que les montées de version du schéma ne restent pas bloquées par un onglet ouvert.

## 6. Laissé au builder

- Index Dexie exacts (en couvrant au minimum `parentId`, `type`, `chapterId`, `subchapterId`, `tags` multi-entrée, `due`, `isWeakPoint`, `date`).
- Structure fine des composants, palette Tailwind, animations.
- Génération des icônes PWA (monogramme simple acceptable).
- Outillage de tests (Vitest + `fake-indexeddb` recommandé pour l'éligibilité, la cascade et le réordonnancement).
- Valeur par défaut de la couleur d'une matière, format d'affichage des dates.
