# Cahier des Charges — Reviso (V1)

## 1. Présentation & Vision Produit

**Reviso** est une application web progressive (**PWA Offline-First**) de révision universitaire dédiée aux études scientifiques et médicales (chimie, médecine, sciences). Elle combine répétition espacée (FSRS), banque d'annales QCM/QCS, suivi rétrospectif de maîtrise et outils d'organisation d'étude, le tout **100 % en local et sans serveur payant (0 €)**.

### 1.1 Principes directeurs
* **Hors-ligne d'abord :** une fois chargée une première fois, l'application fonctionne intégralement sans connexion Internet (code mis en cache via Service Worker, données et images stockées en local dans IndexedDB).
* **Multiplateforme :** utilisable sur macOS, Windows, iOS, iPadOS et Android, installable sur l'écran d'accueil en plein écran.
* **Productivité maximale :** création/modification ultra-rapide, raccourcis clavier complets sur ordinateur, ergonomie à une main sur mobile.
* **Esthétique :** sobre, moderne (type Notion / Apple Notes), sans gamification bruyante, avec thème clair et thème sombre.

### 1.2 Séparation Admin / Utilisateurs (sans comptes ni backend)
L'application est déployée en lecture seule sur **GitHub Pages**. Chaque utilisateur dispose de sa propre base de données locale isolée dans son navigateur :
* **Utilisateurs (amis) :** accès à 100 % des fonctionnalités sur leur appareil. Leurs révisions, statistiques, notes et modifications restent strictement privées et locales. Ils peuvent télécharger des paquets depuis l'onglet *Bibliothèque* ou importer/exporter des fichiers `.json`, mais n'ont **aucun droit d'administration** ni d'accès en écriture au projet.
* **Administrateur (propriétaire du dépôt GitHub) :** contrôle exclusif du code source, des mises à jour de l'application et de la publication/mise à jour des paquets officiels dans le dossier `/public/decks` du dépôt.

---

## 2. Architecture Technique & Déploiement

### 2.1 Stack technique
* **Frontend :** React 18+ + TypeScript + Vite
* **Style & Icônes :** Tailwind CSS + `lucide-react`
* **Mode PWA / Hors-ligne :** `vite-plugin-pwa` (mise en cache complète des assets, polices KaTeX et manifeste PWA)
* **Base de données locale :** `Dexie.js` (surcouche typée au-dessus d'IndexedDB) + `dexie-react-hooks`
* **Répétition espacée :** `ts-fsrs`
* **Formules scientifiques :** `katex` + extension `katex/contrib/mhchem` (notation chimique `\ce{}`)
* **Import CSV :** `papaparse` (détection automatique `,` / `;` et compatibilité Excel / Apple Numbers UTF-8)
* **Validation JSON :** `zod` (sécurisation des imports IA et partages de paquets)
* **Hébergement :** GitHub Pages (déploiement automatisé via GitHub Actions)

### 2.2 Structure du dépôt recommandée
```text
reviso/
├── public/
│   ├── icons/                  # Icônes PWA (192x192, 512x512, apple-touch-icon)
│   └── decks/
│       ├── manifest.json       # Catalogue des paquets officiels (onglet Bibliothèque)
│       └── *.json              # Paquets officiels publiés par l'admin
├── src/
│   ├── db/
│   │   ├── database.ts         # Schéma Dexie.js et migrations
│   │   └── backup.ts           # Export/Import complet, fusion par UUID, rappels
│   ├── engine/
│   │   ├── fsrs.ts             # Wrapper ts-fsrs, plafond quotidien, lissage de retard
│   │   ├── grading.ts          # Calcul barèmes QCM (médecine) et QCS (tout ou rien)
│   │   ├── mastery.ts          # Calcul hybride du niveau de maîtrise (0 à 4)
│   │   └── imageCompress.ts    # Compression WebP / redimensionnement local
│   ├── components/
│   │   ├── layout/             # Sidebar desktop, bottom bar mobile, thème
│   │   ├── cards/              # Rendu des 4 formats + Résolution guidée + Occlusion editor
│   │   ├── editor/             # Éditeur rapide, barre LaTeX/Chimie, collage Ctrl+V
│   │   └── common/             # Rendu KaTeX/mhchem, badges, modales
│   ├── pages/
│   │   ├── DashboardPage.tsx   # Onglet 1 : Accueil
│   │   ├── ProgramPage.tsx     # Onglet 2 : Programme & Suivi rétrospectif
│   │   ├── TrainingPage.tsx    # Onglet 3 : Entraînement (Annales, Examen, Ciblé, Guidé)
│   │   ├── CreateSharePage.tsx # Onglet 4 : Créer, Importer, Exporter, Bibliothèque
│   │   ├── ToolsPage.tsx       # Onglet 5 : Carnet de questions, Chrono, Paramètres
│   │   └── StudySession.tsx    # Interface dédiée de révision plein écran
│   └── types/                  # Interfaces TypeScript partagées
├── SPEC.md                     # Ce cahier des charges
└── vite.config.ts
```

---

## 3. Modèle de Données (Dexie.js / TypeScript)

Toutes les entités partagées utilisent un `id` au format **UUID v4** afin de garantir une fusion sans collision entre utilisateurs.

### 3.1 Arborescence à 5 niveaux (`hierarchyNodes`)
Hiérarchie stricte : `Année` $\rightarrow$ `Semestre` $\rightarrow$ `Matière` $\rightarrow$ `Chapitre` $\rightarrow$ `Sous-chapitre` *(le sous-chapitre est facultatif : une carte peut être rattachée directement à un Chapitre ou à un Sous-chapitre)*.

```ts
export type NodeType = 'year' | 'semester' | 'subject' | 'chapter' | 'subchapter';

export interface QcmGradingScale {
  zeroErrors: number;   // Défaut: 1
  oneError: number;     // Défaut: 0.5
  twoErrors: number;    // Défaut: 0.2
  threeOrMore: number;  // Défaut: 0
}

export interface HierarchyNode {
  id: string;                 // UUID v4
  parentId: string | null;
  type: NodeType;
  name: string;
  order: number;
  color?: string;             // Principalement au niveau Matière
  archived?: boolean;         // Pour archiver un semestre/année passée
  examDate?: string;          // ISO date (niveau Semestre ou Matière)
  seenInClass: boolean;       // Actif sur 'chapter' et 'subchapter'
  manualMastery?: 0 | 1 | 2 | 3 | 4 | null; // Override manuel du mode Hybride
  offAnkiTasks?: {            // Suivi hors-Anki (niveau chapitre/sous-chapitre)
    courseRead: boolean;
    tdDone: boolean;
    paperAnnalesDone: boolean;
    lastUpdated?: string;
  };
  customGradingScale?: QcmGradingScale; // Optionnel au niveau Matière
  createdAt: string;
  updatedAt: string;
}
```

### 3.2 Cartes (`cards`) et Contenus multimédias (`media`)
Les images collées sont compressées en local (WebP, largeur max 1600 px, qualité ~0.8) et stockées dans une table `media` (`{ id, dataUrl, mimeType, size }`) pour optimiser les performances et les exports.

```ts
export type CardType = 'flashcard' | 'cloze' | 'qcm' | 'qcs' | 'occlusion' | 'guided';

export interface QcmOption {
  id: string;                 // 'A', 'B', 'C', 'D', 'E'...
  text: string;
  isCorrect: boolean;
  explanation?: string;       // Correction spécifique à cette proposition
}

export interface OcclusionRect {
  id: string;
  x: number; y: number;       // Coordonnées normalisées (0 à 100 %)
  width: number; height: number;
  label?: string;
}

export interface GuidedStep {
  id: string;
  order: number;
  prompt: string;             // Indice ou question intermédiaire
  solution: string;           // Étape de résolution débloquée
}

export interface Card {
  id: string;                 // UUID v4 (sert à la fusion intelligente)
  chapterId: string;          // Obligatoire
  subchapterId?: string | null; // Facultatif
  type: CardType;
  seenInClass: boolean;       // Activation individuelle (niveau 3)
  tags: string[];             // Tags personnalisés (ex: "Annale 2025", "Mécanisme")
  hint?: string;              // Champ Indice (💡)
  explanation?: string;       // Explication globale / Moyen mnémotechnique

  // Contenu selon le format
  front?: string;             // Flashcard / QCM / QCS / Énoncé Résolution guidée
  back?: string;              // Verso Flashcard / Solution finale Résolution guidée
  frontMediaIds?: string[];
  backMediaIds?: string[];
  clozeText?: string;         // Ex: "Le pH est {{acide}} en dessous de 7"
  options?: QcmOption[];      // Pour QCM et QCS
  occlusionImageId?: string;  // Pour Occlusion d'image
  occlusionRects?: OcclusionRect[];
  occlusionMode?: 'one_by_one' | 'all_at_once';
  guidedSteps?: GuidedStep[]; // Pour Résolution guidée étape par étape

  // Métadonnées d'origine & suivi
  sourceDeckId?: string;      // Si issu d'un paquet officiel
  isOfficial?: boolean;
  locallyModified?: boolean;  // Sert à détecter les conflits à l'import
  createdAt: string;
  updatedAt: string;
}
```

### 3.3 Progression locale strictement privée (`cardProgress`)
Jamais incluse dans les exports de paquets partagés ; incluse uniquement dans les sauvegardes complètes (Backup).

```ts
export interface CardProgress {
  cardId: string;             // Clé primaire liée à Card.id
  // État ts-fsrs complet
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  reps: number;
  lapses: number;             // Nombre d'échecs
  state: number;              // New, Learning, Review, Relearning
  last_review?: string;

  // Suivi Points faibles & stats
  isWeakPoint: boolean;       // Passe à true automatiquement dès 3 échecs (tag "Points faibles")
  totalAttempts: number;
  correctAttempts: number;
}
```

### 3.4 Modules « Études + » et Logs
* **`studySheets` (Fiches de synthèse) :** `{ id, chapterId, subchapterId?, title, contentMarkdown, mediaIds[], updatedAt }`
* **`questions` (Carnet de questions / doutes) :** `{ id, subjectId, chapterId?, cardId?, text, answer?, resolved: boolean, createdAt, resolvedAt? }`
* **`studySessions` (Logs du Chronomètre & révisions) :** `{ id, subjectId?, mode: 'stopwatch' | 'pomodoro' | 'review', durationSeconds, cardsReviewed?, startedAt, endedAt }`
* **`dailyActivity` (Calendrier & Jours d'affilée) :** `{ date: 'YYYY-MM-DD', cardsReviewed, studySeconds }`
* **`installedDecks` (Suivi des versions de la Bibliothèque) :** `{ deckId, version, installedAt }`
* **`appSettings` :** thème, rétention FSRS cible (défaut `0.90`), plafond quotidien de nouvelles cartes (global et par matière), barème QCM par défaut, compteurs de rappels de sauvegarde (`lastBackupDate`, `cardsCreatedSinceBackup`).

---

## 4. Spécifications Fonctionnelles Détaillées

### 4.1 Onglet 1 — Accueil (Dashboard)
* **Bloc Session du jour :** nombre total de cartes dues + bouton principal **« Tout réviser »** (toutes matières mélangées) et liste rapide des matières ayant des cartes dues.
* **Compteur de jours d'affilée (Streak) :** basé sur `dailyActivity` (validé dès qu'une révision ou session chrono est effectuée dans la journée).
* **Calendrier d'activité :** grille mensuelle / heatmap visuelle montrant la régularité et le volume quotidien.
* **Compte à rebours des examens :** affichage des prochaines dates de partiels définies par semestre ou matière (`J-XX`).
* **Top chapitres prioritaires (*Haut rendement*) :** classement automatique croisant le score **« Tombé X× »** (nombre de cartes taguées Annale dans le chapitre) et un **faible niveau de maîtrise (0 à 2)**.
* **Accès rapide au Chronomètre** et résumé du temps travaillé aujourd'hui / cette semaine.
* **Bannière discrète de sauvegarde** si l'un des seuils de rappel est atteint (100 cartes créées ou 7 jours écoulés).

### 4.2 Onglet 2 — Programme & Suivi Rétrospectif
* **Vue Arborescence interactive (5 niveaux) :** création, renommage, réorganisation, archivage et navigation fluide.
* **Interrupteur « Vu en cours » à 3 niveaux :**
  * Désactiver un **Chapitre** met en pause tous ses sous-chapitres et cartes.
  * Désactiver un **Sous-chapitre** met en pause ses cartes.
  * Désactiver une **Carte** la met en pause individuellement.
  * *Règle de priorité :* une carte est éligible à la Session du jour si et seulement si `chapitre.seenInClass && (sousChapitre?.seenInClass ?? true) && card.seenInClass`.
* **Lancement granulaire :** bouton *« Réviser »* disponible directement sur chaque **Matière**, **Chapitre** et **Sous-chapitre**.
* **Tableau de suivi rétrospectif (Maîtrise 0 à 4 en mode Hybride) :**
  * Échelle visuelle stricte :
    * `0` **Noir** — Non vu / Non commencé
    * `1` **Rouge** — En difficulté
    * `2` **Orange** — En cours d'acquisition
    * `3` **Vert clair** — Acquis
    * `4` **Vert foncé** — Maîtrisé
  * Calcul automatique proposé d'après le taux de réussite et la stabilité FSRS moyenne des cartes actives du chapitre, **modifiable manuellement en un clic** (avec indicateur discret si la note est forcée manuellement et bouton pour revenir en auto).
  * Colonnes affichées : *Nom*, *Maîtrise (0–4)*, *Dernière révision*, *Nombre de passages*, *Taux de réussite*, *Badge « Tombé X× »*, *Tâches hors-Anki* (cases à cocher : Cours lu, TD fait, Annales papier) et *Accès Fiche de synthèse*.
* **Fiches de synthèse intégrées :** éditeur Markdown enrichi avec aperçu LaTeX/Chimie (`\ce{}`) et collage d'images (`Ctrl/Cmd+V`), rattaché à chaque chapitre ou sous-chapitre.

### 4.3 Onglet 3 — Entraînement (4 Modes)
1. **Session du jour (FSRS) :**
   * Affiche les cartes dues dans le périmètre choisi (global, matière, chapitre ou sous-chapitre) en respectant le **plafond réglable de nouvelles cartes par jour**.
   * **Bouton « Lisser mon retard » :** visible dès que le nombre de cartes en retard dépasse un seuil configurable ; permet de répartir les cartes échues sur $N$ jours (ex. 3, 5 ou 7 jours) de façon équilibrée.
   * **Bouton Indice (💡) :** affiche le champ `hint` si présent (ou permet d'en ajouter un à la volée).
   * **Notation manuelle assistée :** après révélation ou correction automatique d'un QCM/QCS, l'utilisateur choisit *À revoir (1)*, *Difficile (2)*, *Bien (3)* ou *Facile (4)* avec aperçu du prochain intervalle FSRS sous chaque bouton.
   * **Gestion des `Points faibles` :** dès qu'une carte atteint **3 échecs** (`lapses >= 3`), elle reçoit automatiquement le tag local **`Points faibles`** (terminologie unique dans toute l'app, ne jamais utiliser le terme « sangsue »).
2. **Mode Examen / Annale :**
   * Vue dédiée regroupant automatiquement toutes les cartes portant un tag d'annale (ex. `Annale 2024`, `Annale 2025`), filtrable par matière/année.
   * Générateur d'examen blanc chronométré (avec option de masquer le bouton Indice 💡).
   * **Calcul automatique de la note :**
     * **QCM (choix multiple) :** barème médecine configurable par défaut (`0 faute = 1 pt`, `1 faute = 0,5 pt`, `2 fautes = 0,2 pt`, `3+ fautes = 0 pt`).
     * **QCS (choix unique) :** tout ou rien (`1 pt` si exact, `0 pt` sinon).
   * Écran de bilan en fin d'examen avec note sur 20, correction détaillée proposition par proposition et bouton **« Envoyer mes erreurs en révision »**.
3. **Mode Révision ciblée / Bachotage :**
   * Filtres combinables : arborescence, tags personnalisés, **`Points faibles`**, notions les plus tombées (*« Tombé X× »*), ou format de carte.
   * Case à cocher **« Mettre à jour mon planning FSRS »**.
4. **Mode Résolution guidée étape par étape :**
   * Affiche l'énoncé d'un exercice avec un bouton **« Révéler l'étape suivante »** qui débloque les indices/étapes intermédiaires une par une jusqu'à la solution finale.
   * Permet de noter la maîtrise en fin d'exercice via FSRS (en Session du jour) ou de s'entraîner librement.

### 4.4 Onglet 4 — Créer, Importer, Exporter & Bibliothèque
* **Éditeur rapide intégré :**
  * Sélecteur de format (Flashcard, Texte à trous, QCM, QCS, Occlusion d'image, Résolution guidée).
  * Éditeur visuel d'**Occlusion d'image** : collage direct (`Ctrl/Cmd+V`), dessin/déplacement/suppression de rectangles caches, choix du mode (*un cache par carte* ou *tous d'un coup*).
  * Aperçu en direct du rendu **LaTeX / Chimie** + barre d'insertion rapide (`\ce{}`, flèches `->`, `<=>`, fractions, exposants/indices, lettres grecques fréquentes).
  * Édition sur place pendant n'importe quelle session (`E` ou bouton crayon) sans perdre sa file de révision.
* **Import massif IA (JSON) :**
  * Bouton **« Copier le prompt prêt à l'emploi »** générant un prompt strict documentant le schéma JSON Reviso.
  * Zone de collage JSON + validation `zod` + écran d'aperçu (nombre de cartes par format, arborescence détectée, signalement clair de toute erreur avant import).
* **Import Tableur (CSV) :**
  * Modèle CSV téléchargeable, détection automatique du séparateur (`,` ou `;` pour Excel/Numbers) et mappage des colonnes.
* **Export sélectif de paquets (`.json`) :**
  * Sélection granulaire (semestre, matière, chapitre ou sous-chapitre).
  * **Cases à cocher obligatoires dans la modale d'export :**
    * `[x]` Inclure les **Indices (💡)**
    * `[x]` Inclure les **Tags** *(le tag `Points faibles` est systématiquement exclu et jamais exporté)*
    * `[x]` Inclure les **Fiches de synthèse** liées aux chapitres sélectionnés
  * Progression FSRS et données personnelles **toujours exclues** de l'export de paquet.
* **Fusion intelligente à l'import (`.json`) :**
  * Pour les cartes dont l'`UUID` existe déjà en local, la fenêtre d'import propose un choix explicite :
    1. **Mettre à jour** (remplace le contenu par la version importée, conserve la progression FSRS).
    2. **Ignorer** (conserve la version locale intacte).
    3. **Me demander en cas de conflit** (comparateur côte à côte *Ma version* vs *Nouvelle version* si `locallyModified === true`).
* **Onglet Bibliothèque (Paquets officiels) :**
  * Lit `/decks/manifest.json` hébergé sur GitHub Pages (affiché en cache hors-ligne si déjà consulté).
  * Affiche les paquets disponibles avec badge **« Officiel »**, description, nombre de cartes et version (`v1.0`, `v1.1`…).
  * Téléchargement en 1 clic et détection automatique d'un badge **« Mise à jour dispo »** lorsque la version du manifeste est supérieure à la version installée localement.
* **Sauvegarde complète (Backup) & Rappels :**
  * Export/Import d'un fichier unique `.reviso-backup.json` contenant 100 % de la base.
  * **Déclencheurs de rappel discret :** affiché si `cardsCreatedSinceBackup >= 100` **OU** si `aujourd'hui - lastBackupDate >= 7 jours`, avec bouton *« Sauvegarder maintenant »*.

### 4.5 Onglet 5 — Outils & Paramètres
* **Carnet de questions / Doutes à éclaircir :**
  * Ajout rapide depuis l'onglet ou directement en pleine révision (raccourci `Q`, pré-rempli avec la matière, le chapitre et la carte en cours).
  * Liste filtrable par matière et par statut (*En attente* / *Résolu*), avec champ réponse.
* **Chronomètre / Minuteur d'étude :**
  * Mode **Chronomètre libre** ou **Pomodoro** (durées travail/pause personnalisables), associé à une matière.
  * Peut tourner en arrière-plan (bandeau discret) pendant une session de flashcards.
  * Statistiques : temps travaillé par jour, par semaine et répartition par matière.
* **Paramètres :**
  * Thème (Clair / Sombre / Système).
  * Réglages FSRS (rétention cible, plafond quotidien de nouvelles cartes global et par matière).
  * Barème QCM par défaut.
  * Gestion des tags (renommer/fusionner/supprimer un tag globalement).
  * Espace de stockage utilisé (estimation IndexedDB) et gestion des sauvegardes.

*(Hors périmètre V1 : aucun mode Oral / Simulateur vocal.)*

---

## 5. Ergonomie, Design & Raccourcis Clavier

* **Navigation adaptative :** barre latérale pliable sur ordinateur (`>= 1024px`) et barre de navigation inférieure à 5 onglets sur mobile/tablette.
* **Raccourcis clavier actifs pendant une session de révision (Ordinateur) :**

| Touche | Action |
| :--- | :--- |
| `Espace` | Retourner la carte / Valider le QCM / Révéler l'étape suivante |
| `1`, `2`, `3`, `4` | Noter la carte (*À revoir*, *Difficile*, *Bien*, *Facile*) |
| `H` | Afficher ou masquer l'Indice (💡) |
| `F` | Ouvrir en panneau latéral la Fiche de synthèse du chapitre |
| `E` | Ouvrir la modale d'édition rapide de la carte en cours |
| `Q` | Ajouter un doute au Carnet de questions (pré-lié à la carte) |
| `Échap` | Fermer le panneau/modale actif |

---

## 6. Plan de Développement par Phases

1. **Phase 1 — Socle PWA, Base Dexie & Arborescence 5 niveaux**
   * Initialisation Vite + React + TypeScript + Tailwind + `vite-plugin-pwa`.
   * Schéma Dexie complet (`database.ts`), layout 5 onglets (clair/sombre), CRUD complet des 5 niveaux + interrupteurs « Vu en cours » à 3 niveaux.
2. **Phase 2 — Formats de cartes, Éditeur & Rendu Scientifique**
   * Composant `MathText` (KaTeX + `mhchem`), compression locale d'images + collage `Ctrl/Cmd+V`.
   * Création/édition et affichage des 4 formats (Flashcard, Cloze, QCM/QCS, Occlusion d'image) + Résolution guidée étape par étape + champ Indice 💡.
3. **Phase 3 — Moteur FSRS & Les 4 Modes d'Entraînement**
   * Intégration `ts-fsrs`, plafond quotidien, lissage de retard, barèmes QCM/QCS, notation manuelle assistée, détection `Points faibles` dès 3 échecs.
   * Session du jour, Mode Examen/Annales (compteur « Tombé X× »), Mode Ciblé, Mode Résolution guidée + raccourcis clavier complets.
4. **Phase 4 — Tableau Rétrospectif & Modules « Études + »**
   * Tableau de maîtrise hybride (0–4 code couleur + tâches hors-Anki), Fiches de synthèse (accessibles en session via `F`), Carnet de questions (`Q`), Chronomètre/Pomodoro & Dashboard complet (streak, calendrier, examens, haut rendement).
5. **Phase 5 — Import/Export, Bibliothèque & Sauvegardes**
   * Import IA JSON (`zod` + prompt prêt à l'emploi + aperçu), import CSV (Excel/Numbers), export sélectif (cases Indice/Tags/Fiches, exclusion forcée de `Points faibles`), fusion intelligente par UUID avec gestion de conflits.
   * Onglet Bibliothèque branché sur `/public/decks/manifest.json`, sauvegarde complète + rappels (100 cartes / 7 jours).
6. **Phase 6 — Finition, Tests Offline & Déploiement GitHub Pages**
   * Vérification stricte du mode 100 % hors-ligne, responsive mobile iOS/Android, workflow GitHub Actions pour déployer sur GitHub Pages.