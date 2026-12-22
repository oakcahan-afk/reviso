import { describe, expect, test } from 'vitest';
import {
  compareVersions,
  deckManifestSchema,
  generateAiPrompt,
  mediaItemSchema,
  normalizeDeckPackage,
  parseDeckOrAiJson,
  revisoDeckPackageSchema,
  revisoFullBackupSchema,
  sanitizeImportedTags,
  stripMarkdownJsonFence,
  type RevisoDeckPackage,
  type RevisoFullBackup,
} from './deckSchema';

const VALID_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

describe('sanitizeImportedTags', () => {
  test('nettoie, dédoublonne (insensible à la casse) et retire les tags réservés', () => {
    const result = sanitizeImportedTags([
      '  Annale 2025 ',
      '',
      'annale 2025',
      'Points faibles',
      'points faibles',
      'sangsue',
      'SANGSUE',
      'Mécanisme',
    ]);

    expect(result.tags).toEqual(['Annale 2025', 'Mécanisme']);
    expect(result.strippedReservedCount).toBe(4);
  });
});

describe('stripMarkdownJsonFence', () => {
  test('retire les blocs ```json ... ``` et ``` ... ```', () => {
    expect(stripMarkdownJsonFence('```json\n{"a": 1}\n```')).toBe('{"a": 1}');
    expect(stripMarkdownJsonFence('  ```\n[1, 2]\n```  ')).toBe('[1, 2]');
    expect(stripMarkdownJsonFence('{"plain": true}')).toBe('{"plain": true}');
  });
});

describe('mediaItemSchema', () => {
  test('accepte une image data:image/* valide et rejette javascript: ou data:text/html', () => {
    expect(
      mediaItemSchema.safeParse({
        id: 'm-1',
        dataUrl: VALID_PNG_DATA_URL,
        mimeType: 'image/png',
        size: 68,
      }).success,
    ).toBe(true);

    expect(
      mediaItemSchema.safeParse({
        id: 'm-xss-1',
        dataUrl: 'javascript:alert(1)',
        mimeType: 'image/png',
        size: 10,
      }).success,
    ).toBe(false);

    expect(
      mediaItemSchema.safeParse({
        id: 'm-xss-2',
        dataUrl: 'data:text/html,<script>alert(1)</script>',
        mimeType: 'image/png',
        size: 10,
      }).success,
    ).toBe(false);

    expect(
      mediaItemSchema.safeParse({
        id: 'm-bad-mime',
        dataUrl: VALID_PNG_DATA_URL,
        mimeType: 'text/html',
        size: 10,
      }).success,
    ).toBe(false);

    expect(
      mediaItemSchema.safeParse({
        id: 'm-bad-size',
        dataUrl: VALID_PNG_DATA_URL,
        mimeType: 'image/png',
        size: -1,
      }).success,
    ).toBe(false);
  });
});

describe('parseDeckOrAiJson', () => {
  test('parse un RevisoDeckPackage complet et conserve sourceChapterId / sourceSubchapterId', () => {
    const pkg: RevisoDeckPackage = {
      kind: 'reviso-deck',
      schemaVersion: 1,
      exportedAt: '2026-12-22T09:00:00.000Z',
      meta: {
        deckId: 'deck-chimie',
        title: 'Chimie organique',
        version: 'v1.0',
        isOfficial: true,
      },
      hierarchyNodes: [
        {
          id: 'y-1',
          parentId: null,
          type: 'year',
          name: 'L1',
          order: 0,
          seenInClass: true,
          createdAt: '2026-12-22T09:00:00.000Z',
          updatedAt: '2026-12-22T09:00:00.000Z',
        },
        {
          id: 'ch-1',
          parentId: 'sub-1',
          type: 'chapter',
          name: 'Alcènes',
          order: 0,
          seenInClass: true,
          examDate: '2027-01-15',
          createdAt: '2026-12-22T09:00:00.000Z',
          updatedAt: '2026-12-22T09:00:00.000Z',
        },
      ],
      cards: [
        {
          id: 'c-1',
          chapterId: 'ch-1',
          subchapterId: null,
          type: 'flashcard',
          seenInClass: true,
          tags: ['Annale 2025', 'Points faibles'],
          hint: 'Penser à Markovnikov',
          front: 'Hydratation des alcènes',
          back: 'Addition électrophile',
          createdAt: '2026-12-22T09:00:00.000Z',
          updatedAt: '2026-12-22T09:00:00.000Z',
        },
      ],
      studySheets: [
        {
          id: 'sh-1',
          chapterId: 'ch-1',
          subchapterId: null,
          title: 'Fiche Alcènes',
          contentMarkdown: '# Alcènes',
          mediaIds: ['m-1'],
          updatedAt: '2026-12-22T09:00:00.000Z',
        },
      ],
      media: [
        {
          id: 'm-1',
          dataUrl: VALID_PNG_DATA_URL,
          mimeType: 'image/png',
          size: 68,
        },
      ],
    };

    expect(revisoDeckPackageSchema.safeParse(pkg).success).toBe(true);
    const parsed = parseDeckOrAiJson(JSON.stringify(pkg));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.bundle.sourceKind).toBe('deck');
    expect(parsed.bundle.cards).toHaveLength(1);
    expect(parsed.bundle.cards[0].sourceChapterId).toBe('ch-1');
    expect(parsed.bundle.cards[0].sourceSubchapterId).toBeNull();
    expect(parsed.bundle.cards[0].payload.tags).toEqual(['Annale 2025']);
    expect(parsed.bundle.warnings.length).toBeGreaterThan(0);
    expect(parsed.bundle.warnings[0]).toContain('Points faibles');
    expect(parsed.bundle.warnings[0].toLowerCase()).not.toContain('sangsue');
  });

  test('parse un JSON IA avec path encadré par ```json ... ``` (PF-1: chapterId vide et sourceChapterId undefined)', () => {
    const aiText = [
      '```json',
      JSON.stringify({
        path: {
          year: 'PASS',
          semester: 'S1',
          subject: 'Chimie',
          chapter: 'Acides-Bases',
          subchapter: 'pH',
        },
        cards: [
          {
            type: 'cloze',
            clozeText: 'Le pH est {{acide}} en dessous de 7.',
            tags: ['Points faibles', 'Cours'],
            hint: 'Échelle de 0 à 14',
          },
          {
            type: 'qcs',
            front: 'Quel est le pKa de l’eau ?',
            options: [
              { id: 'A', text: '14', isCorrect: true },
              { id: 'B', text: '7', isCorrect: false },
            ],
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseDeckOrAiJson(aiText);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.bundle.sourceKind).toBe('ai');
    expect(parsed.bundle.cards).toHaveLength(2);
    expect(parsed.bundle.cards[0].id.length).toBeGreaterThan(0);
    expect(parsed.bundle.cards[0].sourceChapterId).toBeUndefined();
    expect(parsed.bundle.cards[0].payload.chapterId).toBe('');
    expect(parsed.bundle.cards[0].payload.tags).toEqual(['Cours']);
    expect(parsed.bundle.cards[0].path).toEqual({
      year: 'PASS',
      semester: 'S1',
      subject: 'Chimie',
      chapter: 'Acides-Bases',
      subchapter: 'pH',
    });
    expect(parsed.bundle.warnings).toHaveLength(1);
  });

  test('parse un tableau nu de cartes IA (sans path)', () => {
    const rawArray = JSON.stringify([
      {
        type: 'qcm',
        front: 'Affirmations exactes ?',
        options: [
          { text: 'Prop 1', isCorrect: true },
          { text: 'Prop 2', isCorrect: true },
          { text: 'Prop 3', isCorrect: false },
        ],
      },
      {
        type: 'guided',
        front: 'Calculer la concentration',
        back: '0.1 mol/L',
        guidedSteps: [
          { prompt: 'Identifier n', solution: 'n = 0.01 mol' },
        ],
      },
    ]);

    const parsed = parseDeckOrAiJson(rawArray);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    expect(parsed.bundle.sourceKind).toBe('ai');
    expect(parsed.bundle.cards).toHaveLength(2);
    expect(parsed.bundle.cards[0].path).toBeUndefined();
    expect(parsed.bundle.cards[0].payload.chapterId).toBe('');
    expect(parsed.bundle.cards[1].payload.guidedSteps).toHaveLength(1);
  });

  test('renvoie une erreur explicite orientant vers Outils › Paramètres si kind === "reviso-backup"', () => {
    const parsed = parseDeckOrAiJson(
      JSON.stringify({
        kind: 'reviso-backup',
        schemaVersion: 1,
        exportedAt: '2026-12-22T09:00:00.000Z',
        data: {},
      }),
    );

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors.join(' ')).toContain('Outils');
    expect(parsed.errors.join(' ')).toContain('Paramètres');
  });

  test('signale les erreurs de validation par carte (ex. QCS à 2 réponses vraies)', () => {
    const parsed = parseDeckOrAiJson(
      JSON.stringify([
        {
          type: 'qcs',
          front: 'Question invalide',
          options: [
            { id: 'A', text: 'Rep A', isCorrect: true },
            { id: 'B', text: 'Rep B', isCorrect: true },
          ],
        },
      ]),
    );

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors[0]).toContain('1');
    expect(parsed.errors[0]).toContain('exactement une réponse correcte');
  });

  test('conserve le chemin exact des erreurs Zod imbriquées dans { cards: [...] } au lieu d’une erreur générique d’union', () => {
    const parsed = parseDeckOrAiJson(
      JSON.stringify({
        cards: [
          {
            type: 'qcm',
            front: 'Question QCM',
            options: [
              { text: 'Prop A', isCorrect: true },
              { text: 'Prop B', isCorrect: 'oui' },
            ],
          },
        ],
      }),
    );

    expect(parsed.ok).toBe(false);
    if (parsed.ok) return;
    expect(parsed.errors[0]).toContain('cards');
    expect(parsed.errors[0]).toContain('isCorrect');
    expect(parsed.errors[0]).toContain('cards.0.options.1.isCorrect');
  });
});

describe('normalizeDeckPackage', () => {
  test('normalise directement un RevisoDeckPackage valide sans sérialisation JSON et rejette une carte invalide', () => {
    const validPkg: RevisoDeckPackage = {
      kind: 'reviso-deck',
      schemaVersion: 1,
      exportedAt: '2026-12-22T09:00:00.000Z',
      meta: {
        deckId: 'deck-direct',
        title: 'Paquet direct',
        version: '1.0',
      },
      hierarchyNodes: [
        {
          id: 'ch-1',
          parentId: null,
          type: 'chapter',
          name: 'Chapitre 1',
          order: 0,
          seenInClass: true,
          createdAt: '2026-12-22T09:00:00.000Z',
          updatedAt: '2026-12-22T09:00:00.000Z',
        },
      ],
      cards: [
        {
          id: 'c-1',
          chapterId: 'ch-1',
          subchapterId: null,
          type: 'flashcard',
          seenInClass: true,
          tags: ['Cours', 'Points faibles'],
          front: 'Question directe',
          back: 'Réponse directe',
          createdAt: '2026-12-22T09:00:00.000Z',
          updatedAt: '2026-12-22T09:00:00.000Z',
        },
      ],
    };

    const okResult = normalizeDeckPackage(validPkg);
    expect(okResult.ok).toBe(true);
    if (okResult.ok) {
      expect(okResult.bundle.sourceKind).toBe('deck');
      expect(okResult.bundle.meta?.deckId).toBe('deck-direct');
      expect(okResult.bundle.cards).toHaveLength(1);
      expect(okResult.bundle.cards[0].payload.tags).toEqual(['Cours']);
      expect(okResult.bundle.warnings[0]).toContain('Points faibles');
    }

    const invalidPkg: RevisoDeckPackage = {
      ...validPkg,
      cards: [
        {
          id: 'c-bad-qcs',
          chapterId: 'ch-1',
          subchapterId: null,
          type: 'qcs',
          seenInClass: true,
          tags: [],
          front: 'QCS invalide',
          options: [
            { id: 'A', text: 'Rep A', isCorrect: true },
            { id: 'B', text: 'Rep B', isCorrect: true },
          ],
          createdAt: '2026-12-22T09:00:00.000Z',
          updatedAt: '2026-12-22T09:00:00.000Z',
        },
      ],
    };

    const errResult = normalizeDeckPackage(invalidPkg);
    expect(errResult.ok).toBe(false);
    if (!errResult.ok) {
      expect(errResult.errors[0]).toContain('exactement une réponse correcte');
    }
  });
});

describe('revisoFullBackupSchema & deckManifestSchema', () => {
  test('valide les 10 tables de RevisoFullBackup et rejette un objet incomplet ou reviso-deck', () => {
    const fullBackup: RevisoFullBackup = {
      kind: 'reviso-backup',
      schemaVersion: 1,
      exportedAt: '2026-12-22T09:00:00.000Z',
      data: {
        hierarchyNodes: [
          {
            id: 'ch-1',
            parentId: 'sub-1',
            type: 'chapter',
            name: 'Chapitre 1',
            order: 0,
            seenInClass: true,
            manualMastery: 3,
            offAnkiTasks: {
              courseRead: true,
              tdDone: false,
              paperAnnalesDone: false,
              lastUpdated: '2026-12-22T09:00:00.000Z',
            },
            examDate: '2027-01-20',
            customGradingScale: {
              zeroErrors: 1,
              oneError: 0.5,
              twoErrors: 0.2,
              threeOrMore: 0,
            },
            createdAt: '2026-12-22T09:00:00.000Z',
            updatedAt: '2026-12-22T09:00:00.000Z',
          },
        ],
        cards: [
          {
            id: 'c-1',
            chapterId: 'ch-1',
            type: 'flashcard',
            seenInClass: true,
            tags: [],
            front: 'Q',
            back: 'R',
            sourceDeckId: 'deck-1',
            isOfficial: true,
            locallyModified: false,
            createdAt: '2026-12-22T09:00:00.000Z',
            updatedAt: '2026-12-22T09:00:00.000Z',
          },
        ],
        media: [],
        cardProgress: [
          {
            cardId: 'c-1',
            due: '2026-12-23T09:00:00.000Z',
            stability: 1.5,
            difficulty: 5.0,
            elapsed_days: 0,
            scheduled_days: 1,
            learning_steps: 0,
            reps: 1,
            lapses: 0,
            state: 2,
            last_review: '2026-12-22T09:00:00.000Z',
            firstReviewedAt: '2026-12-22T09:00:00.000Z',
            isWeakPoint: false,
            totalAttempts: 1,
            correctAttempts: 1,
          },
        ],
        studySheets: [],
        questions: [],
        studySessions: [],
        dailyActivity: [],
        installedDecks: [],
        appSettings: [
          {
            id: 'settings',
            theme: 'system',
            fsrsRetention: 0.9,
            dailyNewCardLimit: 20,
            subjectNewCardLimits: { 'sub-1': 10 },
            overdueSmoothingThreshold: 20,
            defaultQcmGradingScale: {
              zeroErrors: 1,
              oneError: 0.5,
              twoErrors: 0.2,
              threeOrMore: 0,
            },
            lastBackupDate: null,
            cardsCreatedSinceBackup: 0,
            demoRootIds: ['y-demo'],
          },
        ],
      },
    };

    const parsed = revisoFullBackupSchema.safeParse(fullBackup);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.data.hierarchyNodes[0].manualMastery).toBe(3);
      expect(parsed.data.data.hierarchyNodes[0].offAnkiTasks?.courseRead).toBe(true);
      expect(parsed.data.data.cardProgress[0].firstReviewedAt).toBe(
        '2026-12-22T09:00:00.000Z',
      );
      expect(parsed.data.data.appSettings[0].subjectNewCardLimits).toEqual({
        'sub-1': 10,
      });
      expect(parsed.data.data.appSettings[0].demoRootIds).toEqual(['y-demo']);
    }

    expect(
      revisoFullBackupSchema.safeParse({
        kind: 'reviso-deck',
        schemaVersion: 1,
        exportedAt: '2026-12-22T09:00:00.000Z',
        hierarchyNodes: [],
        cards: [],
      }).success,
    ).toBe(false);

    expect(
      revisoFullBackupSchema.safeParse({
        kind: 'reviso-backup',
        schemaVersion: 1,
        exportedAt: '2026-12-22T09:00:00.000Z',
        data: { hierarchyNodes: [] },
      }).success,
    ).toBe(false);

    expect(
      deckManifestSchema.safeParse({
        schemaVersion: 1,
        updatedAt: '2026-12-22T09:00:00.000Z',
        decks: [
          {
            id: 'chimie-organique-bases',
            title: 'Chimie organique — Bases',
            description: 'Paquet officiel',
            version: 'v1.0',
            cardCount: 8,
            file: 'chimie-organique-bases.json',
          },
        ],
      }).success,
    ).toBe(true);
  });
});

describe('compareVersions', () => {
  test('compare les versions avec préfixe v/V et segments numériques', () => {
    expect(compareVersions('v1.0', 'v1.1')).toBe(-1);
    expect(compareVersions('v1.1', 'v1.10')).toBe(-1);
    expect(compareVersions('v1.10', '2.0.0')).toBe(-1);
    expect(compareVersions('1.0', 'v1.0.0')).toBe(0);
    expect(compareVersions('V2.1.0', 'v2.0.9')).toBe(1);
  });
});

describe('generateAiPrompt', () => {
  test('inclut les 5 formats textuels, \\ce{}, {{...}} et ne contient jamais le terme interdit', () => {
    const prompt = generateAiPrompt({
      targetPathLabel: 'PASS > S1 > Chimie > Stéréochimie',
    });

    expect(prompt).toContain('flashcard');
    expect(prompt).toContain('cloze');
    expect(prompt).toContain('qcm');
    expect(prompt).toContain('qcs');
    expect(prompt).toContain('guided');
    expect(prompt).toContain('\\ce{}');
    expect(prompt).toContain('{{');
    expect(prompt).toContain('Points faibles');
    expect(prompt).toContain('PASS > S1 > Chimie > Stéréochimie');
    expect(prompt.toLowerCase()).not.toContain('sangsue');
  });
});
