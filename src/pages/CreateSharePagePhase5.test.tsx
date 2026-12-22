import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as backupModule from '../db/backup';
import { db } from '../db/database';
import { createNode } from '../db/hierarchy';
import { DEFAULT_SETTINGS } from '../db/settings';
import type { DeckManifest, RevisoDeckPackage } from '../engine/deckSchema';
import { LIBRARY_CACHE_KEY } from '../lib/deckLibrary';
import { renderApp } from '../test/renderApp';
import type { Card, CardProgress, MediaItem, StudySheet } from '../types';

const NOW = '2026-01-15T10:00:00.000Z';

function makeManifest(version: string, cardCount = 2): DeckManifest {
  return {
    schemaVersion: 1,
    updatedAt: NOW,
    decks: [
      {
        id: 'chimie-organique-bases',
        title: 'Chimie organique — Bases',
        description: 'Bases et mécanismes réactionnels.',
        subject: 'Chimie organique',
        version,
        cardCount,
        file: 'chimie-organique-bases.json',
        tags: ['PASS', 'Chimie'],
      },
    ],
  };
}

function makeOfficialPackage(
  version: string,
  card1Front = 'Géométrie du carbone sp3 ?',
  card2Front = 'Ordre global d’une SN2 ?',
): RevisoDeckPackage {
  return {
    kind: 'reviso-deck',
    schemaVersion: 1,
    exportedAt: NOW,
    meta: {
      deckId: 'chimie-organique-bases',
      title: 'Chimie organique — Bases',
      version,
      isOfficial: true,
    },
    hierarchyNodes: [
      {
        id: 'off-y',
        parentId: null,
        type: 'year',
        name: 'PASS',
        order: 0,
        seenInClass: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'off-s',
        parentId: 'off-y',
        type: 'semester',
        name: 'S1',
        order: 0,
        seenInClass: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'off-subj',
        parentId: 'off-s',
        type: 'subject',
        name: 'Chimie organique',
        order: 0,
        seenInClass: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'off-ch',
        parentId: 'off-subj',
        type: 'chapter',
        name: 'Bases',
        order: 0,
        seenInClass: true,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    cards: [
      {
        id: 'off-card-1',
        chapterId: 'off-ch',
        subchapterId: null,
        type: 'flashcard',
        seenInClass: true,
        tags: ['Hybridation'],
        front: card1Front,
        back: 'Tétraédrique (109,5°)',
        createdAt: NOW,
        updatedAt: NOW,
      },
      {
        id: 'off-card-2',
        chapterId: 'off-ch',
        subchapterId: null,
        type: 'flashcard',
        seenInClass: true,
        tags: ['SN2'],
        front: card2Front,
        back: 'Ordre 2',
        createdAt: NOW,
        updatedAt: NOW,
      },
    ],
    studySheets: [
      {
        id: 'off-sheet-1',
        chapterId: 'off-ch',
        subchapterId: null,
        title: 'Fiche Chimie organique',
        contentMarkdown: '# Résumé',
        mediaIds: [],
        updatedAt: NOW,
      },
    ],
  };
}

let capturedDownloads: Array<{ filename: string; text: string }> = [];
let originalCreateObjectURL: PropertyDescriptor | undefined;
let originalRevokeObjectURL: PropertyDescriptor | undefined;

beforeEach(() => {
  localStorage.clear();
  capturedDownloads = [];

  originalCreateObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    'createObjectURL',
  );
  originalRevokeObjectURL = Object.getOwnPropertyDescriptor(
    URL,
    'revokeObjectURL',
  );

  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn((blob: Blob) => {
      const idx = capturedDownloads.length;
      const entry = { filename: '', text: '' };
      capturedDownloads.push(entry);
      void blob.arrayBuffer().then((buf) => {
        entry.text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(buf);
      });
      return `blob:mock-${idx}`;
    }),
  });
  Object.defineProperty(URL, 'revokeObjectURL', {
    configurable: true,
    writable: true,
    value: vi.fn(),
  });

  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    const match = /^blob:mock-(\d+)$/.exec(this.href);
    if (match) {
      const idx = Number(match[1]);
      if (capturedDownloads[idx]) {
        capturedDownloads[idx].filename = this.download;
      }
    }
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalCreateObjectURL) {
    Object.defineProperty(URL, 'createObjectURL', originalCreateObjectURL);
  } else {
    delete (URL as unknown as Record<string, unknown>).createObjectURL;
  }
  if (originalRevokeObjectURL) {
    Object.defineProperty(URL, 'revokeObjectURL', originalRevokeObjectURL);
  } else {
    delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
  }
});

describe('CreateSharePage Phase 5 — CSV, Export sélectif & Bibliothèque', () => {
  test('Onglet Import CSV (?tab=csv) : télécharge le modèle CSV, détecte ; avec BOM, prévisualise erreurs par ligne et importe uniquement les cartes valides', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'PASS');
    const semester = await createNode(year.id, 'S1');
    const subject = await createNode(semester.id, 'Biologie');
    const chapter = await createNode(subject.id, 'Cellule');
    await db.appSettings.put({ ...DEFAULT_SETTINGS, cardsCreatedSinceBackup: 3 });

    renderApp('/creer?tab=csv');

    const tabCsv = await screen.findByRole('tab', { name: /import csv/i });
    expect(tabCsv).toHaveAttribute('aria-selected', 'true');

    // 1. Téléchargement du modèle CSV (BOM UTF-8 + ';')
    const templateBtn = await screen.findByRole('button', {
      name: /télécharger le modèle csv/i,
    });
    await user.click(templateBtn);

    await waitFor(() => {
      expect(capturedDownloads).toHaveLength(1);
      expect(capturedDownloads[0].filename).toBe('reviso-modele.csv');
      expect(capturedDownloads[0].text.startsWith('\uFEFF')).toBe(true);
      expect(capturedDownloads[0].text).toContain(';');
    });

    // 2. Collage CSV séparateur ';' avec BOM et 1 ligne invalide
    const csvInput = [
      '\uFEFFType;Question;Réponse;Cloze;Tags',
      'flashcard;Organite de la respiration ?;Mitochondrie;;Biologie|Points faibles',
      'cloze;;;La membrane est une bicouche {{lipidique}}.;Cours',
      'qcs;QCS sans réponse valide;;;',
    ].join('\n');

    const textarea = screen.getByLabelText(/coller un csv/i);
    fireEvent.change(textarea, { target: { value: csvInput } });

    expect(
      await screen.findByText(/séparateur détecté\s*:\s*;/i),
    ).toBeInTheDocument();
    expect(screen.getByText(/2 carte\(s\) valide\(s\)/i)).toBeInTheDocument();
    expect(screen.getByText(/ligne 4/i)).toBeInTheDocument();
    expect(
      screen.getByText(/points faibles.*retiré/i),
    ).toBeInTheDocument();

    // 3. Sélection du chapitre cible et import des 2 cartes valides
    await user.selectOptions(
      screen.getByLabelText(/chapitre de destination/i),
      chapter.id,
    );

    const importBtn = screen.getByRole('button', { name: /^importer$/i });
    expect(importBtn).toBeEnabled();
    await user.click(importBtn);

    expect(
      await screen.findByText(/2 carte\(s\) créée\(s\)/i),
    ).toBeInTheDocument();

    const storedCards = await db.cards.toArray();
    expect(storedCards).toHaveLength(2);
    for (const card of storedCards) {
      expect(card.chapterId).toBe(chapter.id);
      expect(card.seenInClass).toBe(true);
      expect(card.isOfficial).not.toBe(true);
      expect(card.sourceDeckId).toBeUndefined();
      expect(card.tags).not.toContain('Points faibles');
    }

    const updatedSettings = await db.appSettings.get('settings');
    expect(updatedSettings?.cardsCreatedSinceBackup).toBe(5);
  });

  test('Review Focus #1 : onglet Exporter (?tab=export) appelle exportSelectiveDeck avec périmètre + 3 cases exactes et télécharge un .json sans cardProgress ni Points faibles', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'PASS');
    const semester = await createNode(year.id, 'S1');
    const subject = await createNode(semester.id, 'Physique');
    const ch1 = await createNode(subject.id, 'Optique géométrique');
    const ch2 = await createNode(subject.id, 'Thermodynamique');

    const mediaCard: MediaItem = {
      id: 'media-opt-1',
      dataUrl: 'data:image/webp;base64,UklGRg==',
      mimeType: 'image/webp',
      size: 4,
    };
    const mediaSheet: MediaItem = {
      id: 'media-sheet-1',
      dataUrl: 'data:image/webp;base64,UklGRg==',
      mimeType: 'image/webp',
      size: 4,
    };
    await db.media.bulkPut([mediaCard, mediaSheet]);

    const cardCh1: Card = {
      id: 'card-opt-1',
      chapterId: ch1.id,
      subchapterId: null,
      type: 'flashcard',
      seenInClass: true,
      tags: ['Annale 2025', 'Points faibles'],
      hint: 'Indice optique secret',
      front: 'Loi de Snell-Descartes ?',
      back: '$n_1 \\sin i_1 = n_2 \\sin i_2$',
      frontMediaIds: [mediaCard.id],
      isOfficial: true,
      sourceDeckId: 'official-phys',
      locallyModified: true,
      createdAt: NOW,
      updatedAt: NOW,
    };
    const cardCh2: Card = {
      id: 'card-thermo-1',
      chapterId: ch2.id,
      subchapterId: null,
      type: 'flashcard',
      seenInClass: true,
      tags: ['Thermo'],
      front: 'Premier principe ?',
      back: '$\\Delta U = W + Q$',
      createdAt: NOW,
      updatedAt: NOW,
    };
    await db.cards.bulkPut([cardCh1, cardCh2]);

    const progress: CardProgress = {
      cardId: cardCh1.id,
      due: '2026-02-01T10:00:00.000Z',
      stability: 8,
      difficulty: 4,
      elapsed_days: 2,
      scheduled_days: 8,
      reps: 3,
      lapses: 0,
      state: 2,
      isWeakPoint: true,
      totalAttempts: 3,
      correctAttempts: 3,
    };
    await db.cardProgress.put(progress);

    const sheetCh1: StudySheet = {
      id: 'sheet-opt-1',
      chapterId: ch1.id,
      subchapterId: null,
      title: 'Fiche Optique',
      contentMarkdown: '# Lentilles',
      mediaIds: [mediaSheet.id],
      updatedAt: NOW,
    };
    await db.studySheets.put(sheetCh1);

    const exportSpy = vi.spyOn(backupModule, 'exportSelectiveDeck');

    renderApp('/creer?tab=export');

    const tabExport = await screen.findByRole('tab', { name: /exporter/i });
    expect(tabExport).toHaveAttribute('aria-selected', 'true');

    const hintCheckbox = await screen.findByRole('checkbox', {
      name: /inclure les indices/i,
    });
    const tagsCheckbox = screen.getByRole('checkbox', {
      name: /inclure les tags/i,
    });
    const sheetsCheckbox = screen.getByRole('checkbox', {
      name: /inclure les fiches de synthèse/i,
    });

    expect(hintCheckbox).toBeChecked();
    expect(tagsCheckbox).toBeChecked();
    expect(sheetsCheckbox).toBeChecked();

    // Compteurs initiaux pour tout le programme : 2 cartes, 1 fiche, 2 médias
    await waitFor(() => {
      expect(screen.getByTestId('export-count-cards')).toHaveTextContent('2');
      expect(screen.getByTestId('export-count-sheets')).toHaveTextContent('1');
      expect(screen.getByTestId('export-count-media')).toHaveTextContent('2');
    });

    // Sélectionner uniquement le chapitre Optique géométrique
    const scopeSelect = screen.getByLabelText(/périmètre/i);
    await user.selectOptions(scopeSelect, ch1.id);

    await waitFor(() => {
      expect(screen.getByTestId('export-count-cards')).toHaveTextContent('1');
      expect(screen.getByTestId('export-count-sheets')).toHaveTextContent('1');
      expect(screen.getByTestId('export-count-media')).toHaveTextContent('2');
    });

    // Décocher Indices et Fiches (garder Tags)
    await user.click(hintCheckbox);
    await user.click(sheetsCheckbox);

    expect(hintCheckbox).not.toBeChecked();
    expect(tagsCheckbox).toBeChecked();
    expect(sheetsCheckbox).not.toBeChecked();

    await waitFor(() => {
      expect(screen.getByTestId('export-count-sheets')).toHaveTextContent('0');
      expect(screen.getByTestId('export-count-media')).toHaveTextContent('1');
    });

    expect(
      screen.getByText(/progression fsrs.*jamais export/i),
    ).toBeInTheDocument();

    // Exporter
    await user.click(
      screen.getByRole('button', { name: /exporter le paquet \(\.json\)/i }),
    );

    await waitFor(() => {
      expect(exportSpy).toHaveBeenCalledWith({
        scopeNodeId: ch1.id,
        includeHints: false,
        includeTags: true,
        includeSheets: false,
      });
      expect(capturedDownloads).toHaveLength(1);
      expect(capturedDownloads[0].filename).toMatch(
        /^reviso-paquet-optique-geometrique-\d{4}-\d{2}-\d{2}\.json$/,
      );
      expect(capturedDownloads[0].text.length).toBeGreaterThan(0);
    });

    const exportedPkg = JSON.parse(
      capturedDownloads[0].text,
    ) as RevisoDeckPackage;
    expect(exportedPkg.kind).toBe('reviso-deck');
    expect(exportedPkg.cards).toHaveLength(1);
    expect(exportedPkg.cards[0].id).toBe(cardCh1.id);
    expect(exportedPkg.cards[0].hint).toBeUndefined();
    expect(exportedPkg.cards[0].tags).toEqual(['Annale 2025']);
    expect(exportedPkg.studySheets).toEqual([]);
    expect('cardProgress' in exportedPkg).toBe(false);
    expect('isOfficial' in exportedPkg.cards[0]).toBe(false);
    expect('sourceDeckId' in exportedPkg.cards[0]).toBe(false);
    expect(capturedDownloads[0].text).not.toContain('Points faibles');
  });

  test('Onglet Bibliothèque (?tab=library) : installe v1.0 avec isOfficial=true, puis met à jour vers v1.1 via ConflictResolutionModal', async () => {
    const user = userEvent.setup();
    const manifestV1 = makeManifest('1.0', 2);
    const deckV1 = makeOfficialPackage('1.0');

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/decks/manifest.json')) {
        return new Response(JSON.stringify(manifestV1), { status: 200 });
      }
      if (url.endsWith('/decks/chimie-organique-bases.json')) {
        return new Response(JSON.stringify(deckV1), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    const { unmount } = renderApp('/creer?tab=library');

    expect(
      await screen.findByText('Chimie organique — Bases'),
    ).toBeInTheDocument();
    expect(screen.getByText(/^officiel$/i)).toBeInTheDocument();
    expect(screen.getByText(/v1\.0/i)).toBeInTheDocument();

    const installBtn = await screen.findByRole('button', {
      name: /^installer$/i,
    });
    await user.click(installBtn);

    expect(await screen.findByText(/^installé$/i)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /réinstaller/i }),
    ).toBeInTheDocument();

    const installedCards = await db.cards.toArray();
    expect(installedCards).toHaveLength(2);
    for (const card of installedCards) {
      expect(card.isOfficial).toBe(true);
      expect(card.sourceDeckId).toBe('chimie-organique-bases');
      expect(card.locallyModified).toBe(false);
    }

    const installedDeck = await db.installedDecks.get('chimie-organique-bases');
    expect(installedDeck?.version).toBe('1.0');

    unmount();

    // Simuler une modification locale sur card-1 + progression FSRS existante
    await db.cards.update('off-card-1', {
      front: 'Ma question modifiée localement',
      locallyModified: true,
    });
    const progress: CardProgress = {
      cardId: 'off-card-1',
      due: '2026-02-10T10:00:00.000Z',
      stability: 12,
      difficulty: 3.5,
      elapsed_days: 4,
      scheduled_days: 12,
      reps: 6,
      lapses: 0,
      state: 2,
      isWeakPoint: false,
      totalAttempts: 6,
      correctAttempts: 6,
    };
    await db.cardProgress.put(progress);

    // Le manifeste passe à v1.1 et met à jour les 2 cartes
    const manifestV11 = makeManifest('1.1', 2);
    const deckV11 = makeOfficialPackage(
      '1.1',
      'Nouvelle question officielle v1.1',
      'Ordre global SN2 (v1.1)',
    );
    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/decks/manifest.json')) {
        return new Response(JSON.stringify(manifestV11), { status: 200 });
      }
      if (url.endsWith('/decks/chimie-organique-bases.json')) {
        return new Response(JSON.stringify(deckV11), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    });

    renderApp('/creer?tab=library');

    expect(
      await screen.findByText(/mise à jour dispo/i),
    ).toBeInTheDocument();
    const updateBtn = screen.getByRole('button', { name: /mettre à jour/i });
    await user.click(updateBtn);

    // ConflictResolutionModal doit s'ouvrir uniquement pour off-card-1 (locallyModified=true)
    const dialog = await screen.findByRole('dialog', {
      name: /résolution des conflits/i,
    });
    expect(
      within(dialog).getByText('Ma question modifiée localement'),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText('Nouvelle question officielle v1.1'),
    ).toBeInTheDocument();

    // Conserver la version locale sur off-card-1
    await user.click(
      within(dialog).getByRole('button', { name: /appliquer la sélection/i }),
    );

    await waitFor(async () => {
      const deckMeta = await db.installedDecks.get('chimie-organique-bases');
      expect(deckMeta?.version).toBe('1.1');
    });

    // off-card-1 conservée, off-card-2 mise à jour automatiquement, cardProgress préservé
    const card1 = await db.cards.get('off-card-1');
    expect(card1?.front).toBe('Ma question modifiée localement');
    expect(card1?.locallyModified).toBe(true);

    const card2 = await db.cards.get('off-card-2');
    expect(card2?.front).toBe('Ordre global SN2 (v1.1)');
    expect(card2?.isOfficial).toBe(true);
    expect(card2?.locallyModified).toBe(false);

    expect(await db.cardProgress.get('off-card-1')).toEqual(progress);
  });

  test('Onglet Bibliothèque (?tab=library) : affiche le bandeau cache hors-ligne si fromCache=true', async () => {
    const cachedManifest = makeManifest('1.0', 2);
    localStorage.setItem(
      LIBRARY_CACHE_KEY,
      JSON.stringify({
        manifest: cachedManifest,
        cachedAt: '2026-12-21T18:30:00.000Z',
      }),
    );

    vi.stubGlobal(
      'fetch',
      vi.fn().mockRejectedValue(new TypeError('Failed to fetch')),
    );

    renderApp('/creer?tab=library');

    expect(
      await screen.findByText(/cache hors-ligne/i),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Chimie organique — Bases'),
    ).toBeInTheDocument();
  });

  test('Onglet Import CSV (?tab=csv) : permet de remapper manuellement une colonne personnalisée vers Recto', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'PASS');
    const semester = await createNode(year.id, 'S1');
    const subject = await createNode(semester.id, 'Anatomie');
    const chapter = await createNode(subject.id, 'Ostéologie');

    renderApp('/creer?tab=csv');

    const csvCustom = [
      'ColonnePerso;Verso',
      'Combien de vertèbres cervicales ?;7 vertèbres',
    ].join('\n');

    const textarea = await screen.findByLabelText(/coller un csv/i);
    fireEvent.change(textarea, { target: { value: csvCustom } });

    const mappingSelect = await screen.findByLabelText(
      /champ cible pour ColonnePerso/i,
    );
    expect(mappingSelect).toHaveValue('ignore');

    await user.selectOptions(mappingSelect, 'front');
    expect(
      await screen.findByText(/1 carte\(s\) valide\(s\)/i),
    ).toBeInTheDocument();

    await user.selectOptions(
      screen.getByLabelText(/chapitre de destination/i),
      chapter.id,
    );
    await user.click(screen.getByRole('button', { name: /^importer$/i }));

    expect(
      await screen.findByText(/1 carte\(s\) créée\(s\)/i),
    ).toBeInTheDocument();
    const cards = await db.cards.toArray();
    expect(cards).toHaveLength(1);
    expect(cards[0].front).toBe('Combien de vertèbres cervicales ?');
    expect(cards[0].back).toBe('7 vertèbres');
  });

  test('Onglet Bibliothèque (?tab=library) : affiche une erreur hors-ligne sans cache et permet de réessayer', async () => {
    const user = userEvent.setup();
    const manifestV1 = makeManifest('1.0', 2);

    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(
        new Response(JSON.stringify(manifestV1), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetchMock);

    renderApp('/creer?tab=library');

    expect(
      await screen.findByRole('alert'),
    ).toHaveTextContent(/impossible de charger la bibliothèque officielle/i);

    await user.click(screen.getByRole('button', { name: /réessayer/i }));

    expect(
      await screen.findByText('Chimie organique — Bases'),
    ).toBeInTheDocument();
  });

  test('Review Focus #5 : Onglet Bibliothèque affiche l’alerte loadError lors d’un rafraîchissement manuel échoué même si un manifeste était déjà chargé, et attend installedDecks avant d’afficher Installer', async () => {
    const user = userEvent.setup();
    const manifestV1 = makeManifest('1.0', 2);

    await db.installedDecks.put({
      deckId: 'chimie-organique-bases',
      version: '1.0',
      installedAt: NOW,
    });

    let resolveInstalledQuery!: (
      value: Array<{ deckId: string; version: string; installedAt: string }>,
    ) => void;
    const installedPending = new Promise<
      Array<{ deckId: string; version: string; installedAt: string }>
    >((resolve) => {
      resolveInstalledQuery = resolve;
    });
    const installedSpy = vi
      .spyOn(db.installedDecks, 'toArray')
      .mockImplementationOnce(() => installedPending as never);

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(manifestV1), { status: 200 }),
      )
      .mockRejectedValueOnce(new TypeError('Failed to fetch'));
    vi.stubGlobal('fetch', fetchMock);

    renderApp('/creer?tab=library');

    expect(
      await screen.findByText('Chimie organique — Bases'),
    ).toBeInTheDocument();

    // Tant que installedDecks est undefined, le bouton "Installer" ne doit pas flasher
    expect(
      screen.queryByRole('button', { name: /^installer$/i }),
    ).not.toBeInTheDocument();

    resolveInstalledQuery([
      {
        deckId: 'chimie-organique-bases',
        version: '1.0',
        installedAt: NOW,
      },
    ]);
    installedSpy.mockRestore();

    expect(
      await screen.findByRole('button', { name: /réinstaller/i }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /^installer$/i }),
    ).not.toBeInTheDocument();

    // Supprimer le cache localStorage pour que le rafraîchissement manuel échoue franchement
    localStorage.removeItem(LIBRARY_CACHE_KEY);

    await user.click(screen.getByRole('button', { name: /actualiser/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      /impossible de charger la bibliothèque officielle/i,
    );
    expect(screen.getByText('Chimie organique — Bases')).toBeInTheDocument();
  });
});
