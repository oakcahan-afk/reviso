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
