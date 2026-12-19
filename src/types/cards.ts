export interface MediaItem {
  id: string;
  dataUrl: string;
  mimeType: string;
  size: number;
}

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
