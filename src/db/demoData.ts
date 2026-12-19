import { newId } from '../lib/ids';
import type {
  Card,
  CardProgress,
  CardType,
  DailyActivity,
  HierarchyNode,
  MediaItem,
  NodeType,
} from '../types';

export interface DemoDataset {
  nodes: HierarchyNode[];
  cards: Card[];
  media: MediaItem[];
  progress: CardProgress[];
  dailyActivity: DailyActivity[];
  rootIds: string[];
}

const MS_PER_DAY = 86_400_000;

function shiftDate(base: Date, days: number): Date {
  return new Date(base.getTime() + days * MS_PER_DAY);
}

function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function svgToMediaItem(svg: string): MediaItem {
  const bytes = new TextEncoder().encode(svg);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return {
    id: newId(),
    dataUrl: `data:image/svg+xml;base64,${btoa(binary)}`,
    mimeType: 'image/svg+xml',
    size: bytes.byteLength,
  };
}

const SN1_ENERGY_DIAGRAM_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 280" width="480" height="280">
  <rect width="480" height="280" fill="#f8fafc" rx="12"/>
  <line x1="56" y1="24" x2="56" y2="236" stroke="#334155" stroke-width="2.5"/>
  <line x1="56" y1="236" x2="452" y2="236" stroke="#334155" stroke-width="2.5"/>
  <text x="18" y="136" font-family="sans-serif" font-size="13" fill="#0f172a" transform="rotate(-90 18 136)">Énergie libre G</text>
  <text x="210" y="264" font-family="sans-serif" font-size="13" fill="#0f172a">Coordonnée de réaction</text>
  <path d="M 76 176 C 128 176, 152 52, 196 52 C 232 52, 240 132, 272 132 C 304 132, 314 82, 344 82 C 378 82, 396 204, 434 204" fill="none" stroke="#2563eb" stroke-width="3.5"/>
  <line x1="76" y1="176" x2="196" y2="176" stroke="#94a3b8" stroke-dasharray="4 4" stroke-width="1.5"/>
  <line x1="196" y1="52" x2="196" y2="176" stroke="#dc2626" stroke-width="2"/>
  <text x="148" y="38" font-family="sans-serif" font-size="12" font-weight="bold" fill="#b91c1c">ET1 (étape lente)</text>
  <text x="226" y="156" font-family="sans-serif" font-size="12" font-weight="bold" fill="#0f766e">Carbocation R+</text>
  <text x="114" y="122" font-family="sans-serif" font-size="12" font-weight="bold" fill="#dc2626">Ea1</text>
</svg>`;

interface NodeInit {
  parentId: string | null;
  type: NodeType;
  name: string;
  order: number;
  timestamp: string;
  color?: string;
  archived?: boolean;
  examDate?: string;
  seenInClass?: boolean;
}

function makeNode(init: NodeInit): HierarchyNode {
  const node: HierarchyNode = {
    id: newId(),
    parentId: init.parentId,
    type: init.type,
    name: init.name,
    order: init.order,
    seenInClass: init.seenInClass ?? true,
    createdAt: init.timestamp,
    updatedAt: init.timestamp,
  };
  if (init.color !== undefined) node.color = init.color;
  if (init.archived !== undefined) node.archived = init.archived;
  if (init.examDate !== undefined) node.examDate = init.examDate;
  return node;
}

interface CardInit extends Omit<Card, 'id' | 'seenInClass' | 'createdAt' | 'updatedAt'> {
  type: CardType;
  seenInClass?: boolean;
  timestamp: string;
}

function makeCard(init: CardInit): Card {
  const { timestamp, seenInClass = true, ...rest } = init;
  return {
    id: newId(),
    seenInClass,
    createdAt: timestamp,
    updatedAt: timestamp,
    ...rest,
  };
}

interface ProgressInit {
  cardId: string;
  due: string;
  lastReview: string;
  state: 0 | 1 | 2 | 3;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  totalAttempts: number;
  correctAttempts: number;
  learningSteps?: number;
}

function makeProgress(init: ProgressInit): CardProgress {
  const progress: CardProgress = {
    cardId: init.cardId,
    due: init.due,
    stability: init.stability,
    difficulty: init.difficulty,
    elapsed_days: init.elapsedDays,
    scheduled_days: init.scheduledDays,
    reps: init.reps,
    lapses: init.lapses,
    state: init.state,
    last_review: init.lastReview,
    isWeakPoint: init.lapses >= 3,
    totalAttempts: init.totalAttempts,
    correctAttempts: init.correctAttempts,
  };
  if (init.learningSteps !== undefined) {
    progress.learning_steps = init.learningSteps;
  }
  return progress;
}

/**
 * Construit un jeu de données de démonstration complet (chimie / santé en français)
 * avec des identifiants UUID générés à la volée et des dates relatives à `now`.
 */
export function buildDemoDataset(now: Date): DemoDataset {
  const createdTs = shiftDate(now, -21).toISOString();
  const nowIsoStr = now.toISOString();

  const year = makeNode({
    parentId: null,
    type: 'year',
    name: 'L2 Sciences de la santé',
    order: 0,
    timestamp: createdTs,
  });

  const s3 = makeNode({
    parentId: year.id,
    type: 'semester',
    name: 'S3',
    order: 0,
    archived: true,
    examDate: toIsoDate(shiftDate(now, -60)),
    timestamp: createdTs,
  });
  const s4 = makeNode({
    parentId: year.id,
    type: 'semester',
    name: 'S4',
    order: 1,
    archived: false,
    examDate: toIsoDate(shiftDate(now, 45)),
    timestamp: createdTs,
  });

  const chimieGen = makeNode({
    parentId: s3.id,
    type: 'subject',
    name: 'Chimie générale',
    order: 0,
    color: '#3B82F6',
    examDate: toIsoDate(shiftDate(now, -62)),
    timestamp: createdTs,
  });
  const chimieOrg = makeNode({
    parentId: s4.id,
    type: 'subject',
    name: 'Chimie organique',
    order: 0,
    color: '#10B981',
    examDate: toIsoDate(shiftDate(now, 42)),
    timestamp: createdTs,
  });
  const biochimie = makeNode({
    parentId: s4.id,
    type: 'subject',
    name: 'Biochimie',
    order: 1,
    color: '#8B5CF6',
    examDate: toIsoDate(shiftDate(now, 49)),
    timestamp: createdTs,
  });

  const equilibres = makeNode({
    parentId: chimieGen.id,
    type: 'chapter',
    name: 'Équilibres acido-basiques',
    order: 0,
    timestamp: createdTs,
  });
  const mecanismes = makeNode({
    parentId: chimieOrg.id,
    type: 'chapter',
    name: 'Mécanismes réactionnels',
    order: 0,
    timestamp: createdTs,
  });
  const sn1Sn2 = makeNode({
    parentId: mecanismes.id,
    type: 'subchapter',
    name: 'SN1 / SN2',
    order: 0,
    timestamp: createdTs,
  });
  const eliminations = makeNode({
    parentId: mecanismes.id,
    type: 'subchapter',
    name: 'Éliminations',
    order: 1,
    timestamp: createdTs,
  });
  const stereochimie = makeNode({
    parentId: chimieOrg.id,
    type: 'chapter',
    name: 'Stéréochimie',
    order: 1,
    timestamp: createdTs,
  });
  const enzymologie = makeNode({
    parentId: biochimie.id,
    type: 'chapter',
    name: 'Enzymologie',
    order: 0,
    timestamp: createdTs,
  });
  const metabolisme = makeNode({
    parentId: biochimie.id,
    type: 'chapter',
    name: 'Métabolisme glucidique',
    order: 1,
    timestamp: createdTs,
  });
  const glycolyse = makeNode({
    parentId: metabolisme.id,
    type: 'subchapter',
    name: 'Glycolyse',
    order: 0,
    seenInClass: false,
    timestamp: createdTs,
  });

  const nodes: HierarchyNode[] = [
    year,
    s3,
    s4,
    chimieGen,
    chimieOrg,
    biochimie,
    equilibres,
    mecanismes,
    sn1Sn2,
    eliminations,
    stereochimie,
    enzymologie,
    metabolisme,
    glycolyse,
  ];

  const energyMedia = svgToMediaItem(SN1_ENERGY_DIAGRAM_SVG);
  const media: MediaItem[] = [energyMedia];

  const c1 = makeCard({
    chapterId: equilibres.id,
    type: 'flashcard',
    tags: ['Acide-base', 'Annale 2024'],
    front:
      'Écrire la réaction d’autoprotolyse de l’eau $\\ce{2 H2O <=> H3O+ + OH-}$ et préciser la valeur de $pK_e$ à $25\\,^\\circ\\text{C}$.',
    back: '$$\\ce{2 H2O <=> H3O+ + OH-}$$ avec $K_e = [\\ce{H3O+}][\\ce{OH-}] = 10^{-14}$ à $25\\,^\\circ\\text{C}$, soit $pK_e = 14$.',
    hint: 'La réaction est endothermique : $K_e$ augmente avec la température.',
    timestamp: createdTs,
  });

  const c2 = makeCard({
    chapterId: equilibres.id,
    type: 'cloze',
    tags: ['Acide-base', 'Formule'],
    clozeText:
      'Pour le couple $\\ce{CH3COOH / CH3COO-}$, la relation de Henderson-Hasselbalch s’écrit $\\text{pH} = \\text{p}K_a + \\log\\left(\\frac{[\\ce{CH3COO-}]}{[\\ce{CH3COOH}]}\\right)$ ; à la demi-équivalence, $[\\ce{A-}] = [\\ce{AH}]$ donc $\\text{pH} = {{pKa}}$.',
    explanation:
      'Le pouvoir tampon est maximal lorsque $\\text{pH} = \\text{p}K_a$.',
    timestamp: createdTs,
  });

  const c3 = makeCard({
    chapterId: mecanismes.id,
    subchapterId: sn1Sn2.id,
    type: 'flashcard',
    tags: ['Mécanisme', 'Annale 2025'],
    front:
      'Dans la réaction $\\ce{CH3-CH2-Br + HO- -> CH3-CH2-OH + Br-}$ en solvant polaire aprotique, quel mécanisme domine et quelle est sa conséquence stéréochimique ?',
    back: 'Mécanisme **$\\text{S}_\\text{N}2$** concerté (cinétique d’ordre 2 : $v = k[\\text{R-X}][\\text{Nu}^-]$) procédant par attaque en *anti* avec **inversion de configuration** (inversion de Walden).',
    hint: 'Substrat primaire + nucléophile fort + solvant aprotique (DMSO, acétone).',
    timestamp: createdTs,
  });

  const c4 = makeCard({
    chapterId: mecanismes.id,
    subchapterId: sn1Sn2.id,
    type: 'qcm',
    tags: ['Mécanisme', 'Annale 2024'],
    front:
      'À propos de la substitution nucléophile monomoléculaire ($\\text{S}_\\text{N}1$), quelles propositions sont exactes ?',
    options: [
      {
        id: 'A',
        text: 'La vitesse dépend uniquement de la concentration du substrat : $v = k[\\text{R-X}]$.',
        isCorrect: true,
        explanation:
          'L’étape cinétiquement déterminante est la rupture hétérolytique lente de la liaison C-X.',
      },
      {
        id: 'B',
        text: 'Elle est favorisée par les halogénoalcanes primaires non substitués.',
        isCorrect: false,
        explanation:
          'Les carbocations primaires sont très instables ; la SN1 favorise les substrats tertiaires ou stabilisés par mésomérie.',
      },
      {
        id: 'C',
        text: 'Un solvant polaire protique stabilise le carbocation et le groupe partant.',
        isCorrect: true,
        explanation:
          'Les interactions dipolaires et liaisons hydrogène abaissent l’énergie de l’état de transition.',
      },
      {
        id: 'D',
        text: 'Elle conduit exclusivement à une rétention totale de configuration.',
        isCorrect: false,
        explanation:
          'Le carbocation plan ($sp^2$) est attaqué sur ses deux faces, entraînant une racémisation.',
      },
      {
        id: 'E',
        text: 'Un réarrangement du carbocation par migration d’hydrure ou de méthyle peut se produire.',
        isCorrect: true,
        explanation:
          'Un carbocation secondaire peut se transposer en carbocation tertiaire plus stable.',
      },
    ],
    explanation:
      'Retenir : $\\text{S}_\\text{N}1$ = ordre 1, carbocation plan, racémisation, solvant polaire protique et réarrangements possibles.',
    timestamp: createdTs,
  });

  const c5 = makeCard({
    chapterId: mecanismes.id,
    subchapterId: sn1Sn2.id,
    type: 'occlusion',
    tags: ['Schéma', 'Cinétique'],
    front:
      'Identifier les trois repères clés sur le profil énergétique d’une réaction $\\text{S}_\\text{N}1$.',
    occlusionImageId: energyMedia.id,
    occlusionRects: [
      {
        id: newId(),
        x: 28,
        y: 8,
        width: 26,
        height: 11,
        label: 'ET1 (étape cinétiquement déterminante)',
      },
      {
        id: newId(),
        x: 45,
        y: 48,
        width: 25,
        height: 12,
        label: 'Intermédiaire carbocation R+',
      },
      {
        id: newId(),
        x: 21,
        y: 36,
        width: 11,
        height: 12,
        label: 'Énergie d’activation Ea1',
      },
    ],
    occlusionMode: 'one_by_one',
    explanation:
      'Le premier état de transition possède l’énergie libre la plus élevée : il fixe la vitesse globale.',
    timestamp: createdTs,
  });

  const c6 = makeCard({
    chapterId: mecanismes.id,
    subchapterId: eliminations.id,
    type: 'qcs',
    tags: ['Mécanisme', 'Annale 2025'],
    front:
      'Lors d’une élimination $\\text{E}2$ sur un dérivé halogéné cyclohexanique, quelle géométrie est requise entre le proton $\\beta$ et le groupe partant ?',
    options: [
      {
        id: 'A',
        text: 'Disposition syn-périplanaire exclusivement',
        isCorrect: false,
        explanation:
          'La voie syn-périplanaire est fortement défavorisée par rapport à l’anti.',
      },
      {
        id: 'B',
        text: 'Orientation diéquatoriale des deux substituants',
        isCorrect: false,
        explanation:
          'En position diéquatoriale, les liaisons ne sont pas coplanaires à $180^\\circ$.',
      },
      {
        id: 'C',
        text: 'Coplanarité antipériplanaire (angle dièdre de $180^\\circ$, trans-diaxial)',
        isCorrect: true,
        explanation:
          'Cette géométrie assure le meilleur recouvrement entre $\\sigma_{\\text{C-H}}$ et $\\sigma^*_{\\text{C-X}}$.',
      },
      {
        id: 'D',
        text: 'Angle dièdre de $60^\\circ$ en conformation gauche',
        isCorrect: false,
        explanation:
          'Un angle de $60^\\circ$ ne permet pas le départ concerté du groupe partant.',
      },
      {
        id: 'E',
        text: 'Aucune contrainte car un carbocation plan se forme au préalable',
        isCorrect: false,
        explanation:
          'Un carbocation intervient en $\\text{E}1$, pas lors d’une $\\text{E}2$ concertée.',
      },
    ],
    explanation:
      'Une $\\text{E}2$ sur cyclohexane exige une conformation trans-diaxiale.',
    timestamp: createdTs,
  });

  const c7 = makeCard({
    chapterId: mecanismes.id,
    subchapterId: eliminations.id,
    type: 'guided',
    tags: ['Mécanisme', 'Compétition'],
    front:
      'Prédire le produit majoritaire de l’action de $\\ce{(CH3)3CO- K+}$ sur le 2-bromo-2-méthylbutane dans le tert-butanol à chaud.',
    guidedSteps: [
      {
        id: newId(),
        order: 0,
        prompt: 'Quel mécanisme est favorisé par une base forte très encombrée et le chauffage ?',
        solution:
          'L’encombrement stérique de $t\\text{-BuO}^-$ bloque la substitution et favorise une élimination $\\text{E}2$ (accentuée par $\\Delta$).',
      },
      {
        id: newId(),
        order: 1,
        prompt: 'Quels protons $\\beta$ la base arrache-t-elle préférentiellement ?',
        solution:
          'Les protons des groupes méthyles terminaux, moins encombrés que ceux du méthylène interne.',
      },
      {
        id: newId(),
        order: 2,
        prompt: 'Quel alcène se forme majoritairement (règle associée) ?',
        solution:
          'Le 2-méthylbut-1-ène, alcène le moins substitué (**produit de Hofmann**).',
      },
    ],
    back: 'Formation majoritaire du **2-méthylbut-1-ène** (élimination $\\text{E}2$ orientée Hofmann par encombrement stérique de la base).',
    timestamp: createdTs,
  });

  const c8 = makeCard({
    chapterId: stereochimie.id,
    type: 'flashcard',
    tags: ['Stéréochimie', 'Symétrie'],
    front:
      'Quelles conditions caractérisent un composé *méso* possédant plusieurs carbones asymétriques ?',
    back: 'Il possède au moins deux centres stéréogènes et un **plan (ou centre) de symétrie interne** : la molécule est superposable à son image dans un miroir, donc **achirale** et optiquement inactive.',
    timestamp: createdTs,
  });

  const c9 = makeCard({
    chapterId: stereochimie.id,
    type: 'cloze',
    tags: ['Stéréochimie', 'Annale 2024'],
    clozeText:
      'Deux stéréoisomères non superposables qui ne sont pas images l’un de l’autre dans un miroir sont des {{diastéréoisomères}} ; ils présentent des propriétés physiques {{différentes}}.',
    explanation:
      'Contrairement aux énantiomères, les diastéréoisomères ont des températures de fusion, solubilités et $R_f$ distincts.',
    timestamp: createdTs,
  });

  const c10 = makeCard({
    chapterId: enzymologie.id,
    type: 'qcm',
    tags: ['Enzymologie', 'Cinétique', 'Annale 2025'],
    front:
      'Concernant une enzyme michaélienne en présence d’inhibiteurs réversibles, quelles propositions sont exactes ?',
    options: [
      {
        id: 'A',
        text: 'Un inhibiteur compétitif augmente la constante apparente $K_m^{\\text{app}}$.',
        isCorrect: true,
        explanation:
          'L’affinité apparente diminue car l’inhibiteur entre en compétition avec le substrat au site actif.',
      },
      {
        id: 'B',
        text: 'Un inhibiteur compétitif diminue $V_{\\max}$ même à très forte concentration en substrat.',
        isCorrect: false,
        explanation:
          'Un large excès de substrat déplace l’inhibiteur : $V_{\\max}$ reste inchangée.',
      },
      {
        id: 'C',
        text: 'Un inhibiteur non compétitif pur diminue $V_{\\max}$ sans modifier $K_m$.',
        isCorrect: true,
        explanation:
          'Il se lie autant à l’enzyme libre qu’au complexe ES sur un site distinct.',
      },
      {
        id: 'D',
        text: 'Un inhibiteur incompétitif diminue à la fois $V_{\\max}$ et $K_m$ dans le même rapport.',
        isCorrect: true,
        explanation:
          'Sur la représentation de Lineweaver-Burk, les droites restent parallèles.',
      },
      {
        id: 'E',
        text: 'À $[S] = K_m$, la vitesse initiale vaut $V_{\\max} / 4$.',
        isCorrect: false,
        explanation:
          'Pour $[S] = K_m$, $v_0 = \\frac{V_{\\max} \\cdot K_m}{K_m + K_m} = \\frac{V_{\\max}}{2}$.',
      },
    ],
    explanation:
      'Compétitif : $K_m \\uparrow$, $V_{\\max}$ cte. Non compétitif pur : $K_m$ cte, $V_{\\max} \\downarrow$. Incompétitif : $K_m \\downarrow$ et $V_{\\max} \\downarrow$.',
    timestamp: createdTs,
  });

  const c11 = makeCard({
    chapterId: enzymologie.id,
    type: 'guided',
    tags: ['Enzymologie', 'Calcul'],
    front:
      'Une enzyme michaélienne possède $V_{\\max} = 120\\,\\mu\\text{mol}\\cdot\\text{min}^{-1}$ et $K_m = 4\\,\\text{mmol}\\cdot\\text{L}^{-1}$. Calculer $v_0$ pour $[S] = 12\\,\\text{mmol}\\cdot\\text{L}^{-1}$.',
    guidedSteps: [
      {
        id: newId(),
        order: 0,
        prompt: 'Rappeler l’équation de Michaelis-Menten.',
        solution: '$$v_0 = \\frac{V_{\\max} [S]}{K_m + [S]}$$',
      },
      {
        id: newId(),
        order: 1,
        prompt: 'Remplacer par les valeurs numériques en vérifiant l’homogénéité des unités.',
        solution:
          '$$v_0 = \\frac{120 \\times 12}{4 + 12} = 120 \\times \\frac{12}{16}$$',
      },
      {
        id: newId(),
        order: 2,
        prompt: 'Conclure avec l’unité appropriée.',
        solution:
          '$v_0 = 120 \\times 0{,}75 = 90\\,\\mu\\text{mol}\\cdot\\text{min}^{-1}$.',
      },
    ],
    back: '$v_0 = 90\\,\\mu\\text{mol}\\cdot\\text{min}^{-1}$ (soit $75\\,\\%$ de $V_{\\max}$).',
    timestamp: createdTs,
  });

  const c12 = makeCard({
    chapterId: enzymologie.id,
    type: 'qcs',
    tags: ['Enzymologie', 'Allostérie'],
    front:
      'Quelle allure présente la courbe $v_0 = f([S])$ d’une enzyme allostérique à coopérativité positive ?',
    options: [
      {
        id: 'A',
        text: 'Hyperbole équilatère passant par l’origine',
        isCorrect: false,
        explanation:
          'L’hyperbole caractérise une cinétique michaélienne sans coopérativité.',
      },
      {
        id: 'B',
        text: 'Sigmoïde (courbe en S)',
        isCorrect: true,
        explanation:
          'La fixation d’un premier substrat augmente l’affinité des autres sous-unités (transition $T \\to R$).',
      },
      {
        id: 'C',
        text: 'Droite linéaire de pente $V_{\\max} / K_m$',
        isCorrect: false,
        explanation:
          'La relation n’est linéaire qu’à très faible $[S]$ en cinétique michaélienne.',
      },
      {
        id: 'D',
        text: 'Courbe décroissante en cloche dès $[S] > 0$',
        isCorrect: false,
        explanation:
          'Une baisse aux fortes $[S]$ traduit une inhibition par excès de substrat.',
      },
      {
        id: 'E',
        text: 'Fonction en escalier discontinue',
        isCorrect: false,
        explanation: 'Les équilibres allostériques évoluent de façon continue.',
      },
    ],
    explanation:
      'Les enzymes allostériques multimériques suivent le modèle MWC ou KNF donnant une sigmoïde.',
    timestamp: createdTs,
  });

  const c13 = makeCard({
    chapterId: metabolisme.id,
    type: 'flashcard',
    tags: ['Métabolisme', 'Bioénergétique'],
    front:
      'Quel est le bilan net en ATP et en coenzymes réduits de la transformation d’une mole de glucose en deux moles de pyruvate ?',
    back: 'Bilan net : **2 ATP** (2 consommés en phase d’investissement, 4 produits en phase de restitution) et **2 $\\text{NADH},\\text{H}^+$**.',
    timestamp: createdTs,
  });

  const c14 = makeCard({
    chapterId: metabolisme.id,
    subchapterId: glycolyse.id,
    seenInClass: false,
    type: 'cloze',
    tags: ['Métabolisme', 'Régulation'],
    clozeText:
      'L’étape limitante de la glycolyse est catalysée par la {{phosphofructokinase-1 (PFK-1)}}, activée allostériquement par le {{fructose-2,6-bisphosphate}} et l’{{AMP}}.',
    explanation:
      'L’ATP et le citrate inhibent au contraire la PFK-1 lorsque la charge énergétique est élevée.',
    timestamp: createdTs,
  });

  const c15 = makeCard({
    chapterId: metabolisme.id,
    subchapterId: glycolyse.id,
    seenInClass: false,
    type: 'qcm',
    tags: ['Métabolisme', 'Annale 2024'],
    front:
      'Parmi ces enzymes de la glycolyse, lesquelles catalysent des réactions physiologiquement irréversibles ?',
    options: [
      {
        id: 'A',
        text: 'Hexokinase / Glucokinase',
        isCorrect: true,
        explanation:
          'Phosphorylation du glucose en glucose-6-phosphate fortement exergonique.',
      },
      {
        id: 'B',
        text: 'Phosphoglucose isomérase',
        isCorrect: false,
        explanation: 'Réaction d’isomérisation proche de l’équilibre ($\\Delta G \\approx 0$).',
      },
      {
        id: 'C',
        text: 'Phosphofructokinase-1 (PFK-1)',
        isCorrect: true,
        explanation: 'Point de contrôle majeur de la voie glycolytique.',
      },
      {
        id: 'D',
        text: 'Glycéraldéhyde-3-phosphate déshydrogénase',
        isCorrect: false,
        explanation: 'Réaction réversible couplée à la réduction du $\\text{NAD}^+$.',
      },
      {
        id: 'E',
        text: 'Pyruvate kinase',
        isCorrect: true,
        explanation:
          'Transfert irréversible du phosphoryle du phosphoénolpyruvate vers l’ADP.',
      },
    ],
    explanation:
      'Les trois étapes irréversibles sont hexokinase, PFK-1 et pyruvate kinase.',
    timestamp: createdTs,
  });

  const cards: Card[] = [
    c1,
    c2,
    c3,
    c4,
    c5,
    c6,
    c7,
    c8,
    c9,
    c10,
    c11,
    c12,
    c13,
    c14,
    c15,
  ];

  // 9 cartes sur 15 (60 %) avec suivi FSRS ; 6 cartes restent nouvelles.
  const progress: CardProgress[] = [
    makeProgress({
      cardId: c1.id,
      state: 2,
      stability: 8.5,
      difficulty: 4.2,
      elapsedDays: 3,
      scheduledDays: 7,
      reps: 4,
      lapses: 0,
      due: shiftDate(now, 4).toISOString(),
      lastReview: shiftDate(now, -3).toISOString(),
      totalAttempts: 4,
      correctAttempts: 4,
    }),
    makeProgress({
      cardId: c2.id,
      state: 2,
      stability: 5.1,
      difficulty: 5.4,
      elapsedDays: 8,
      scheduledDays: 6,
      reps: 3,
      lapses: 0,
      due: shiftDate(now, -2).toISOString(),
      lastReview: shiftDate(now, -8).toISOString(),
      totalAttempts: 3,
      correctAttempts: 3,
    }),
    makeProgress({
      cardId: c3.id,
      state: 3,
      stability: 1.4,
      difficulty: 7.9,
      elapsedDays: 1,
      scheduledDays: 1,
      learningSteps: 1,
      reps: 7,
      lapses: 4,
      due: nowIsoStr,
      lastReview: shiftDate(now, -1).toISOString(),
      totalAttempts: 9,
      correctAttempts: 5,
    }),
    makeProgress({
      cardId: c4.id,
      state: 2,
      stability: 3.2,
      difficulty: 6.1,
      elapsedDays: 2,
      scheduledDays: 2,
      reps: 3,
      lapses: 1,
      due: nowIsoStr,
      lastReview: shiftDate(now, -2).toISOString(),
      totalAttempts: 4,
      correctAttempts: 3,
    }),
    makeProgress({
      cardId: c5.id,
      state: 2,
      stability: 2.3,
      difficulty: 7.2,
      elapsedDays: 4,
      scheduledDays: 3,
      reps: 6,
      lapses: 3,
      due: shiftDate(now, -1).toISOString(),
      lastReview: shiftDate(now, -4).toISOString(),
      totalAttempts: 8,
      correctAttempts: 5,
    }),
    makeProgress({
      cardId: c6.id,
      state: 1,
      stability: 0.8,
      difficulty: 5.8,
      elapsedDays: 1,
      scheduledDays: 1,
      learningSteps: 1,
      reps: 2,
      lapses: 0,
      due: nowIsoStr,
      lastReview: shiftDate(now, -1).toISOString(),
      totalAttempts: 2,
      correctAttempts: 2,
    }),
    makeProgress({
      cardId: c10.id,
      state: 2,
      stability: 6.4,
      difficulty: 5.0,
      elapsedDays: 10,
      scheduledDays: 7,
      reps: 4,
      lapses: 0,
      due: shiftDate(now, -3).toISOString(),
      lastReview: shiftDate(now, -10).toISOString(),
      totalAttempts: 4,
      correctAttempts: 4,
    }),
    makeProgress({
      cardId: c11.id,
      state: 2,
      stability: 7.1,
      difficulty: 4.8,
      elapsedDays: 5,
      scheduledDays: 7,
      reps: 3,
      lapses: 0,
      due: shiftDate(now, 2).toISOString(),
      lastReview: shiftDate(now, -5).toISOString(),
      totalAttempts: 3,
      correctAttempts: 3,
    }),
    makeProgress({
      cardId: c13.id,
      state: 2,
      stability: 4.6,
      difficulty: 6.9,
      elapsedDays: 2,
      scheduledDays: 3,
      reps: 5,
      lapses: 3,
      due: shiftDate(now, 1).toISOString(),
      lastReview: shiftDate(now, -2).toISOString(),
      totalAttempts: 7,
      correctAttempts: 4,
    }),
  ];

  const activityPattern = [
    { cardsReviewed: 12, studySeconds: 1380 },
    { cardsReviewed: 8, studySeconds: 920 },
    { cardsReviewed: 18, studySeconds: 2100 },
    { cardsReviewed: 14, studySeconds: 1620 },
    { cardsReviewed: 6, studySeconds: 740 },
    { cardsReviewed: 21, studySeconds: 2450 },
    { cardsReviewed: 15, studySeconds: 1710 },
    { cardsReviewed: 11, studySeconds: 1290 },
    { cardsReviewed: 19, studySeconds: 2240 },
    { cardsReviewed: 9, studySeconds: 1050 },
  ];

  const dailyActivity: DailyActivity[] = activityPattern.map((entry, idx) => ({
    date: toIsoDate(shiftDate(now, idx - (activityPattern.length - 1))),
    cardsReviewed: entry.cardsReviewed,
    studySeconds: entry.studySeconds,
  }));

  return {
    nodes,
    cards,
    media,
    progress,
    dailyActivity,
    rootIds: [year.id],
  };
}
