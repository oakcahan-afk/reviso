import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { db } from '../../db/database';
import { createNode } from '../../db/hierarchy';
import { buildNodeIndex } from '../../engine/hierarchy';
import type { RevisoDeckPackage } from '../../engine/deckSchema';
import type { Card, CardProgress, StudySheet } from '../../types';
import { AiJsonImportTab } from './AiJsonImportTab';

const NOW = '2026-01-15T10:00:00.000Z';

async function seedProgram() {
  const year = await createNode(null, 'PASS');
  const semester = await createNode(year.id, 'S1');
  const subject = await createNode(semester.id, 'Chimie');
  const chapter = await createNode(subject.id, 'Acides et bases');
  const subchapter = await createNode(chapter.id, 'Tampons');
  const nodes = await db.hierarchyNodes.toArray();
  const index = buildNodeIndex(nodes);
  return { year, semester, subject, chapter, subchapter, index };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('AiJsonImportTab & ConflictResolutionModal', () => {
  test('copie le prompt prêt à l’emploi avec le chemin cible et affiche confirmation + aperçu dépliable', async () => {
    const user = userEvent.setup();
    const { chapter, index } = await seedProgram();

    const writeTextMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: writeTextMock },
    });

    render(<AiJsonImportTab index={index} />);

    const chapterSelect = screen.getByLabelText(/chapitre de destination/i);
    await user.selectOptions(chapterSelect, chapter.id);

    const copyBtn = screen.getByRole('button', {
      name: /copier le prompt prêt à l'emploi/i,
    });
    await user.click(copyBtn);

    expect(writeTextMock).toHaveBeenCalledTimes(1);
    const copiedPrompt = writeTextMock.mock.calls[0][0] as string;
    expect(copiedPrompt).toContain('Chimie');
    expect(copiedPrompt).toContain('Acides et bases');
    expect(copiedPrompt).toContain('"cards"');

    expect(
      await screen.findByText(/prompt copié dans le presse-papiers/i),
    ).toBeInTheDocument();

    const summary = screen.getByText(/aperçu du prompt/i);
    await user.click(summary);
    expect(screen.getByText(/Tu es un assistant pédagogique expert/i)).toBeInTheDocument();
  });

  test('affiche un repli clair si le presse-papiers échoue lors de la copie du prompt', async () => {
    const user = userEvent.setup();
    const { index } = await seedProgram();

    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn().mockRejectedValue(new Error('Permission denied')),
      },
    });

    render(<AiJsonImportTab index={index} />);

    await user.click(
      screen.getByRole('button', { name: /copier le prompt prêt à l'emploi/i }),
    );

    expect(
      await screen.findByText(/impossible de copier automatiquement/i),
    ).toBeInTheDocument();
  });

  test('importe un JSON IA encadré ```json``` sans path dans le chapitre sélectionné avec markAsOfficial=false', async () => {
    const user = userEvent.setup();
    const { chapter, subchapter, index } = await seedProgram();

    render(<AiJsonImportTab index={index} />);

    await user.selectOptions(
      screen.getByLabelText(/chapitre de destination/i),
      chapter.id,
    );
    await user.selectOptions(
      screen.getByLabelText(/sous-chapitre de destination/i),
      subchapter.id,
    );

    const rawAiOutput = [
      '```json',
      JSON.stringify(
        {
          cards: [
            {
              type: 'flashcard',
              front: 'Définition d’un acide selon Brønsted ?',
              back: 'Espèce capable de céder un proton $H^+$.',
              hint: 'Pensez au transfert de proton',
              tags: ['Cours', 'Points faibles'],
            },
            {
              type: 'cloze',
              clozeText: 'Une solution de pH = 2 est {{acide}}.',
            },
            {
              type: 'qcs',
              front: 'Quel est le pH de l’eau pure à 25 °C ?',
              options: [
                { text: '5', isCorrect: false },
                { text: '7', isCorrect: true },
              ],
            },
          ],
        },
        null,
        2,
      ),
      '```',
    ].join('\n');

    const textarea = screen.getByLabelText(/coller le json/i);
    fireEvent.change(textarea, { target: { value: rawAiOutput } });

    await user.click(screen.getByRole('button', { name: /^analyser$/i }));

    expect(await screen.findByText(/flashcard\s*:\s*1/i)).toBeInTheDocument();
    expect(screen.getByText(/texte à trous\s*:\s*1/i)).toBeInTheDocument();
    expect(screen.getByText(/qcs\s*:\s*1/i)).toBeInTheDocument();
    expect(screen.getByText(/3 carte\(s\) à créer/i)).toBeInTheDocument();
    expect(
      screen.getByText(/tag\(s\) réservé\(s\).*Points faibles.*retiré/i),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^importer$/i }));

    expect(
      await screen.findByText(/import terminé avec succès/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/3 carte\(s\) créée\(s\)/i)).toBeInTheDocument();

    const storedCards = await db.cards.toArray();
    expect(storedCards).toHaveLength(3);
    for (const card of storedCards) {
      expect(card.chapterId).toBe(chapter.id);
      expect(card.subchapterId).toBe(subchapter.id);
      expect(card.isOfficial).not.toBe(true);
      expect(card.sourceDeckId).toBeUndefined();
      expect(card.tags).not.toContain('Points faibles');
    }

    const installed = await db.installedDecks.toArray();
    expect(installed).toHaveLength(0);
  });

  test('Review Focus #3 : paquet .json avec carte modifiée localement et fiche locale différente ouvre ConflictResolutionModal côte à côte et préserve cardProgress', async () => {
    const user = userEvent.setup();
    const { chapter, index } = await seedProgram();

    const cardKeepId = 'card-keep-local';
    const cardReplaceId = 'card-replace-incoming';
    const sheetId = 'sheet-local-1';

    const localCards: Card[] = [
      {
        id: cardKeepId,
        chapterId: chapter.id,
        subchapterId: null,
        type: 'flashcard',
        seenInClass: true,
        tags: ['Perso'],
        front: 'Ma question locale gardée',
        back: 'Ma réponse locale gardée',
        hint: 'Indice local',
        isOfficial: true,
        sourceDeckId: 'official-deck-1',
        locallyModified: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: cardReplaceId,
        chapterId: chapter.id,
        subchapterId: null,
        type: 'qcm',
        seenInClass: true,
        tags: ['AncienTag'],
        front: 'Ancien énoncé QCM local',
        options: [
          { id: 'A', text: 'Ancienne option A', isCorrect: true },
          { id: 'B', text: 'Ancienne option B', isCorrect: false },
        ],
        locallyModified: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ];
    await db.cards.bulkPut(localCards);

    const progressKeep: CardProgress = {
      cardId: cardKeepId,
      due: '2026-02-01T10:00:00.000Z',
      stability: 9.2,
      difficulty: 4.1,
      elapsed_days: 3,
      scheduled_days: 12,
      reps: 5,
      lapses: 1,
      state: 2,
      last_review: NOW,
      firstReviewedAt: NOW,
      isWeakPoint: true,
      totalAttempts: 6,
      correctAttempts: 5,
    };
    const progressReplace: CardProgress = {
      ...progressKeep,
      cardId: cardReplaceId,
      stability: 14.5,
      reps: 7,
    };
    await db.cardProgress.bulkPut([progressKeep, progressReplace]);

    const localSheet: StudySheet = {
      id: sheetId,
      chapterId: chapter.id,
      subchapterId: null,
      title: 'Ma fiche locale',
      contentMarkdown: 'Mes notes personnelles importantes.',
      mediaIds: [],
      updatedAt: NOW,
    };
    await db.studySheets.put(localSheet);

    const incomingPackage: RevisoDeckPackage = {
      kind: 'reviso-deck',
      schemaVersion: 1,
      exportedAt: '2026-02-01T12:00:00.000Z',
      meta: {
        deckId: 'friend-deck',
        title: 'Paquet partagé',
        version: '1.2',
        isOfficial: true, // doit être ignoré côté AiJsonImportTab (markAsOfficial=false)
      },
      hierarchyNodes: [
        {
          id: 'imp-y',
          parentId: null,
          type: 'year',
          name: 'PASS',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 'imp-s',
          parentId: 'imp-y',
          type: 'semester',
          name: 'S1',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 'imp-subj',
          parentId: 'imp-s',
          type: 'subject',
          name: 'Chimie',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 'imp-ch',
          parentId: 'imp-subj',
          type: 'chapter',
          name: 'Acides et bases',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      cards: [
        {
          id: cardKeepId,
          chapterId: 'imp-ch',
          subchapterId: null,
          type: 'flashcard',
          seenInClass: true,
          tags: ['Partagé'],
          front: 'Question importée concurrente',
          back: 'Réponse importée concurrente',
          explanation: 'Nouvelle explication',
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: cardReplaceId,
          chapterId: 'imp-ch',
          subchapterId: null,
          type: 'qcm',
          seenInClass: true,
          tags: ['NouveauTag'],
          front: 'Nouvel énoncé QCM importé',
          options: [
            { id: 'A', text: 'Nouvelle option A', isCorrect: true },
            { id: 'B', text: 'Nouvelle option B', isCorrect: true },
          ],
          explanation: 'Explication mise à jour',
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      studySheets: [
        {
          id: sheetId,
          chapterId: 'imp-ch',
          subchapterId: null,
          title: 'Nouvelle fiche partagée',
          contentMarkdown: 'Contenu mis à jour de la fiche.',
          mediaIds: [],
          updatedAt: '2026-02-01T12:00:00.000Z',
        },
      ],
    };

    render(<AiJsonImportTab index={index} />);

    // Charger via input fichier .json
    const fileInput = screen.getByLabelText(/charger un fichier \.json/i);
    const jsonFile = new File(
      [JSON.stringify(incomingPackage)],
      'paquet-chimie.json',
      { type: 'application/json' },
    );
    await user.upload(fileInput, jsonFile);

    await waitFor(() => {
      expect(
        (screen.getByLabelText(/coller le json/i) as HTMLTextAreaElement).value,
      ).toContain('reviso-deck');
    });

    // Vérifier stratégie 'ask' par défaut
    expect(
      screen.getByRole('radio', { name: /me demander en cas de conflit/i }),
    ).toBeChecked();

    await user.click(screen.getByRole('button', { name: /^analyser$/i }));

    expect(await screen.findByText(/2 carte\(s\) en conflit/i)).toBeInTheDocument();
    expect(screen.getByText(/1 fiche\(s\) en conflit/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^importer$/i }));

    const dialog = await screen.findByRole('dialog', {
      name: /résolution des conflits/i,
    });

    // Vérifier affichage côte à côte ("Ma version" vs "Nouvelle version", "Ma fiche" vs "Nouvelle fiche")
    expect(within(dialog).getAllByText(/^ma version$/i).length).toBeGreaterThanOrEqual(2);
    expect(within(dialog).getAllByText(/^nouvelle version$/i).length).toBeGreaterThanOrEqual(2);
    expect(within(dialog).getByText(/^ma fiche$/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/^nouvelle fiche$/i)).toBeInTheDocument();

    expect(within(dialog).getByText('Ma question locale gardée')).toBeInTheDocument();
    expect(within(dialog).getByText('Question importée concurrente')).toBeInTheDocument();
    expect(within(dialog).getByText('Ma fiche locale')).toBeInTheDocument();
    expect(within(dialog).getByText('Nouvelle fiche partagée')).toBeInTheDocument();

    // Par défaut tout est sur "Garder ma version" / "Garder ma fiche"
    const keepCardRadios = within(dialog).getAllByRole('radio', {
      name: /garder ma version/i,
    });
    const replaceCardRadios = within(dialog).getAllByRole('radio', {
      name: /remplacer par la nouvelle/i,
    });
    expect(keepCardRadios[0]).toBeChecked();
    expect(keepCardRadios[1]).toBeChecked();

    // Remplacer uniquement la 2e carte (cardReplaceId) et la fiche (3e radio "Remplacer par la nouvelle")
    await user.click(replaceCardRadios[1]);
    await user.click(replaceCardRadios[2]);

    await user.click(
      within(dialog).getByRole('button', { name: /appliquer la sélection/i }),
    );

    expect(
      await screen.findByText(/import terminé/i),
    ).toBeInTheDocument();

    // Vérifier résultats en base :
    // 1. cardKeepId conservée
    const savedKeep = await db.cards.get(cardKeepId);
    expect(savedKeep?.front).toBe('Ma question locale gardée');
    expect(savedKeep?.locallyModified).toBe(true);

    // 2. cardReplaceId remplacée, sans toucher cardProgress
    const savedReplace = await db.cards.get(cardReplaceId);
    expect(savedReplace?.front).toBe('Nouvel énoncé QCM importé');
    expect(savedReplace?.tags).toEqual(['NouveauTag']);
    expect(savedReplace?.isOfficial).not.toBe(true);

    const savedProgressReplace = await db.cardProgress.get(cardReplaceId);
    expect(savedProgressReplace).toEqual(progressReplace);
    const savedProgressKeep = await db.cardProgress.get(cardKeepId);
    expect(savedProgressKeep).toEqual(progressKeep);

    // 3. Fiche remplacée
    const savedSheet = await db.studySheets.get(sheetId);
    expect(savedSheet?.title).toBe('Nouvelle fiche partagée');
    expect(savedSheet?.contentMarkdown).toBe('Contenu mis à jour de la fiche.');

    // 4. Jamais installé dans installedDecks même si meta.isOfficial était true
    expect(await db.installedDecks.toArray()).toHaveLength(0);
  });

  test('actions de lot Tout remplacer / Tout garder dans ConflictResolutionModal fonctionnent', async () => {
    const user = userEvent.setup();
    const { chapter, index } = await seedProgram();

    await db.cards.put({
      id: 'c-batch',
      chapterId: chapter.id,
      subchapterId: null,
      type: 'flashcard',
      seenInClass: true,
      tags: [],
      front: 'Local',
      back: 'Local back',
      createdAt: NOW,
      updatedAt: NOW,
    });

    render(<AiJsonImportTab index={index} />);
    await user.selectOptions(
      screen.getByLabelText(/chapitre de destination/i),
      chapter.id,
    );

    const textarea = screen.getByLabelText(/coller le json/i);
    fireEvent.change(textarea, {
      target: {
        value: JSON.stringify([
          {
            id: 'c-batch',
            type: 'flashcard',
            front: 'Nouveau lot',
            back: 'Nouveau back',
          },
        ]),
      },
    });

    await user.click(screen.getByRole('button', { name: /^analyser$/i }));
    await user.click(screen.getByRole('button', { name: /^importer$/i }));

    const dialog = await screen.findByRole('dialog', {
      name: /résolution des conflits/i,
    });

    await user.click(within(dialog).getByRole('button', { name: /tout remplacer/i }));
    expect(
      within(dialog).getByRole('radio', { name: /remplacer par la nouvelle/i }),
    ).toBeChecked();

    await user.click(within(dialog).getByRole('button', { name: /tout garder/i }));
    expect(
      within(dialog).getByRole('radio', { name: /garder ma version/i }),
    ).toBeChecked();

    await user.click(within(dialog).getByRole('button', { name: /tout remplacer/i }));
    await user.click(
      within(dialog).getByRole('button', { name: /appliquer la sélection/i }),
    );

    await screen.findByText(/import terminé/i);
    expect((await db.cards.get('c-batch'))?.front).toBe('Nouveau lot');
  });

  test('affiche des erreurs claires et bloque l’import pour JSON invalide, reviso-backup ou chapitre manquant', async () => {
    const user = userEvent.setup();
    const { index } = await seedProgram();

    render(<AiJsonImportTab index={index} />);

    const textarea = screen.getByLabelText(/coller le json/i);

    // 1. JSON syntaxiquement invalide
    fireEvent.change(textarea, { target: { value: '{ mauvais json' } });
    await user.click(screen.getByRole('button', { name: /^analyser$/i }));
    expect(await screen.findByText(/json invalide/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^importer$/i })).toBeDisabled();

    // 2. Sauvegarde complète reviso-backup refusée avec redirection claire
    fireEvent.change(textarea, {
      target: {
        value: JSON.stringify({
          kind: 'reviso-backup',
          schemaVersion: 1,
          exportedAt: NOW,
          data: {},
        }),
      },
    });
    await user.click(screen.getByRole('button', { name: /^analyser$/i }));
    expect(
      await screen.findByText(/outils › paramètres › restaurer une sauvegarde/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^importer$/i })).toBeDisabled();

    // 3. JSON IA sans path et sans chapitre sélectionné
    fireEvent.change(textarea, {
      target: {
        value: JSON.stringify([
          { type: 'flashcard', front: 'Question', back: 'Réponse' },
        ]),
      },
    });
    await user.click(screen.getByRole('button', { name: /^analyser$/i }));
    expect(
      await screen.findByText(/veuillez sélectionner un chapitre de destination/i),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^importer$/i })).toBeDisabled();
    expect(await db.cards.count()).toBe(0);
  });

  test('accessibilité : le label d’upload .json expose focus-within:ring-2 et chaque <legend> de ConflictResolutionModal est enfant direct de son <fieldset>', async () => {
    const user = userEvent.setup();
    const { chapter, index } = await seedProgram();

    await db.cards.put({
      id: 'c-a11y',
      chapterId: chapter.id,
      subchapterId: null,
      type: 'flashcard',
      seenInClass: true,
      tags: [],
      front: 'Question locale',
      back: 'Réponse locale',
      locallyModified: true,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await db.studySheets.put({
      id: 'sh-a11y',
      chapterId: chapter.id,
      subchapterId: null,
      title: 'Fiche locale',
      contentMarkdown: 'Contenu local',
      mediaIds: [],
      updatedAt: NOW,
    });

    render(<AiJsonImportTab index={index} />);

    const fileInput = screen.getByLabelText(/charger un fichier \.json/i);
    const uploadLabel = fileInput.closest('label');
    expect(uploadLabel).not.toBeNull();
    expect(uploadLabel).toHaveClass(
      'focus-within:ring-2',
      'focus-within:ring-neutral-400',
    );

    const pkg: RevisoDeckPackage = {
      kind: 'reviso-deck',
      schemaVersion: 1,
      exportedAt: NOW,
      hierarchyNodes: [
        {
          id: 'y',
          parentId: null,
          type: 'year',
          name: 'PASS',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 's',
          parentId: 'y',
          type: 'semester',
          name: 'S1',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 'subj',
          parentId: 's',
          type: 'subject',
          name: 'Chimie',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
        {
          id: 'ch',
          parentId: 'subj',
          type: 'chapter',
          name: 'Acides et bases',
          order: 0,
          seenInClass: true,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      cards: [
        {
          id: 'c-a11y',
          chapterId: 'ch',
          subchapterId: null,
          type: 'flashcard',
          seenInClass: true,
          tags: [],
          front: 'Question importée',
          back: 'Réponse importée',
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
      studySheets: [
        {
          id: 'sh-a11y',
          chapterId: 'ch',
          subchapterId: null,
          title: 'Fiche importée',
          contentMarkdown: 'Contenu importé',
          mediaIds: [],
          updatedAt: NOW,
        },
      ],
    };

    const textarea = screen.getByLabelText(/coller le json/i);
    fireEvent.change(textarea, { target: { value: JSON.stringify(pkg) } });
    await user.click(screen.getByRole('button', { name: /^analyser$/i }));
    await user.click(screen.getByRole('button', { name: /^importer$/i }));

    const dialog = await screen.findByRole('dialog', {
      name: /résolution des conflits/i,
    });
    const legends = Array.from(dialog.querySelectorAll('legend'));
    expect(legends).toHaveLength(2);
    for (const legend of legends) {
      expect(legend.parentElement?.tagName).toBe('FIELDSET');
    }
  });
});
