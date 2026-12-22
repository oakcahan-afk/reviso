import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createCard } from '../db/cards';
import { db } from '../db/database';
import { createNode } from '../db/hierarchy';
import { getSettings, updateSettings } from '../db/settings';
import { toLocalDateKey } from '../engine/fsrs';
import * as backupLib from '../db/backup';
import * as downloadLib from '../lib/download';
import { renderApp } from '../test/renderApp';
import type { RevisoDeckPackage, RevisoFullBackup } from '../engine/deckSchema';

async function seedBasicProgram() {
  const year = await createNode(null, 'L2 Santé');
  const semester = await createNode(year.id, 'Semestre 3');
  const subject = await createNode(semester.id, 'Biochimie');
  const chapter = await createNode(subject.id, 'Enzymologie');
  return { year, semester, subject, chapter };
}

function makeFile(name: string, content: string, type = 'application/json') {
  const file = new File([content], name, { type });
  if (typeof file.text !== 'function') {
    Object.defineProperty(file, 'text', {
      value: async () => content,
    });
  }
  return file;
}

let originalStorage: StorageManager | undefined;

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
  originalStorage = navigator.storage;
});

afterEach(() => {
  vi.restoreAllMocks();
  if (originalStorage !== undefined) {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: originalStorage,
    });
  }
});

describe('Phase 5 — Rappels de sauvegarde, Sauvegarde complète & Stockage, Gestionnaire de tags', () => {
  test('BackupReminderBanner : absent sur base vide, affiché sur Accueil dès 100+ cartes ou 7+ jours, disparaît après sauvegarde en 1 clic', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadLib, 'downloadJsonFile')
      .mockImplementation(() => {});

    // 1. Base vide : même avec cardsCreatedSinceBackup >= 100, aucun rappel sur Accueil ni Paramètres
    await updateSettings({ cardsCreatedSinceBackup: 120 });
    const emptyDash = renderApp('/');
    await screen.findByRole('heading', { name: 'Accueil' });
    expect(
      screen.queryByRole('button', { name: /sauvegarder maintenant/i }),
    ).not.toBeInTheDocument();
    emptyDash.unmount();

    const emptySettings = renderApp('/outils?tab=settings');
    await screen.findByRole('heading', { name: 'Outils' });
    expect(
      screen.queryByRole('button', { name: /sauvegarder maintenant/i }),
    ).not.toBeInTheDocument();
    emptySettings.unmount();

    // 2. Programme non vide avec carte récente et < 100 cartes créées : pas de rappel
    const { chapter } = await seedBasicProgram();
    const card = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'Km ?',
      back: 'Constante de Michaelis',
      tags: ['Enzymes'],
    });
    await updateSettings({
      cardsCreatedSinceBackup: 5,
      lastBackupDate: new Date().toISOString(),
    });

    const calmDash = renderApp('/');
    await screen.findByRole('heading', { name: 'Session du jour' });
    expect(
      screen.queryByRole('button', { name: /sauvegarder maintenant/i }),
    ).not.toBeInTheDocument();
    calmDash.unmount();

    // 3. Seuil >= 100 cartes créées depuis la dernière sauvegarde : bannière visible sur Accueil
    await updateSettings({ cardsCreatedSinceBackup: 104 });
    const cardsDash = renderApp('/');
    expect(
      await screen.findByText(/104 cartes créées depuis votre dernière sauvegarde/i),
    ).toBeInTheDocument();

    const saveNowBtn = screen.getByRole('button', {
      name: /sauvegarder maintenant/i,
    });
    await user.click(saveNowBtn);

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    const [filename, exportedPayload] = downloadSpy.mock.calls[0]!;
    expect(filename).toBe(
      `reviso-backup-${toLocalDateKey(new Date())}.reviso-backup.json`,
    );
    expect((exportedPayload as RevisoFullBackup).kind).toBe('reviso-backup');

    await waitFor(async () => {
      const saved = await getSettings();
      expect(saved.cardsCreatedSinceBackup).toBe(0);
      expect(saved.lastBackupDate).not.toBeNull();
    });
    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: /sauvegarder maintenant/i }),
      ).not.toBeInTheDocument();
    });
    cardsDash.unmount();

    // 4. Seuil >= 7 jours sans sauvegarde : bannière visible avec nombre de jours
    const nineDaysAgo = new Date(Date.now() - 9 * 24 * 60 * 60 * 1000).toISOString();
    await updateSettings({
      cardsCreatedSinceBackup: 0,
      lastBackupDate: nineDaysAgo,
    });
    await db.cards.update(card.id, { createdAt: nineDaysAgo });

    renderApp('/');
    expect(
      await screen.findByText(/dernière sauvegarde il y a 9 jours/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /sauvegarder maintenant/i }),
    ).toBeInTheDocument();
  });

  test('BackupReminderBanner : si downloadJsonFile échoue, reste visible, affiche une alerte et ne remet pas cardsCreatedSinceBackup à 0', async () => {
    const user = userEvent.setup();
    vi.spyOn(downloadLib, 'downloadJsonFile').mockImplementation(() => {
      throw new Error('Échec du téléchargement disque plein');
    });

    const { chapter } = await seedBasicProgram();
    await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'Question',
      back: 'Réponse',
      tags: [],
    });
    await updateSettings({
      cardsCreatedSinceBackup: 105,
      lastBackupDate: null,
    });

    renderApp('/');
    const saveNowBtn = await screen.findByRole('button', {
      name: /sauvegarder maintenant/i,
    });
    await user.click(saveNowBtn);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/échec du téléchargement disque plein/i);
    expect(
      screen.getByRole('button', { name: /sauvegarder maintenant/i }),
    ).toBeInTheDocument();

    const saved = await getSettings();
    expect(saved.cardsCreatedSinceBackup).toBe(105);
    expect(saved.lastBackupDate).toBeNull();
  });

  test('BackupReminderBanner sur /outils?tab=settings (raison combinée) + fallback stockage indisponible + état vide TagManagerCard', async () => {
    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: undefined,
    });

    const { chapter } = await seedBasicProgram();
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();
    const card = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'Question test',
      back: 'Réponse test',
      tags: [],
    });
    await db.cards.update(card.id, { createdAt: tenDaysAgo });
    await updateSettings({
      cardsCreatedSinceBackup: 112,
      lastBackupDate: tenDaysAgo,
    });

    renderApp('/outils?tab=settings');

    expect(
      await screen.findByText(
        /112 cartes créées depuis votre dernière sauvegarde · dernière sauvegarde il y a 10 jours/i,
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        /estimation de l'espace de stockage indisponible/i,
      ),
    ).toBeInTheDocument();
    expect(
      await screen.findByText(
        /aucun tag utilisé sur vos cartes pour le moment/i,
      ),
    ).toBeInTheDocument();
  });

  test('BackupStorageCard : estimation stockage, export complet, rejet fichier invalide/paquet, et restauration 10 tables après confirmation destructive', async () => {
    const user = userEvent.setup();
    const downloadSpy = vi
      .spyOn(downloadLib, 'downloadJsonFile')
      .mockImplementation(() => {});

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: vi.fn().mockResolvedValue({
          usage: 2_500_000,
          quota: 500_000_000,
        }),
      },
    });

    const { chapter, subject } = await seedBasicProgram();
    const card = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'ATP ?',
      back: 'Adénosine triphosphate',
      tags: ['Métabolisme'],
    });
    await db.studySheets.put({
      id: 'sheet-1',
      chapterId: chapter.id,
      title: 'Fiche Métabolisme',
      contentMarkdown: '# Énergie cellulaire',
      mediaIds: [],
      updatedAt: new Date().toISOString(),
    });
    await db.questions.put({
      id: 'q-1',
      subjectId: subject.id,
      chapterId: chapter.id,
      text: 'Combien de cycles ?',
      resolved: false,
      createdAt: new Date().toISOString(),
    });
    await updateSettings({ cardsCreatedSinceBackup: 3, lastBackupDate: null });

    renderApp('/outils?tab=settings');

    const heading = await screen.findByRole('heading', {
      name: /sauvegarde & stockage/i,
    });
    const section = heading.closest('section') as HTMLElement;

    // Estimation stockage + infos sauvegarde
    await waitFor(() => {
      expect(within(section).getByText(/Mo/i)).toBeInTheDocument();
    });
    expect(
      await within(section).findByText(/jamais sauvegardé/i),
    ).toBeInTheDocument();
    expect(await within(section).findByText('3')).toBeInTheDocument();

    // Export complet
    await user.click(
      within(section).getByRole('button', {
        name: /exporter une sauvegarde complète/i,
      }),
    );

    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledTimes(1);
    });
    const [backupFilename, backupData] = downloadSpy.mock.calls[0]!;
    expect(backupFilename).toBe(
      `reviso-backup-${toLocalDateKey(new Date())}.reviso-backup.json`,
    );
    const snapshot = backupData as RevisoFullBackup;
    expect(snapshot.kind).toBe('reviso-backup');
    expect(snapshot.data.cards).toHaveLength(1);
    expect(snapshot.data.studySheets).toHaveLength(1);
    expect(snapshot.data.questions).toHaveLength(1);

    await waitFor(() => {
      expect(
        within(section).queryByText(/jamais sauvegardé/i),
      ).not.toBeInTheDocument();
    });

    // Rejet d'un fichier invalide / paquet reviso-deck sans toucher la base ni ouvrir ConfirmDialog
    const fileInput = within(section).getByLabelText(/restaurer une sauvegarde/i);
    await user.upload(
      fileInput,
      makeFile('bad.json', '{ invalid json'),
    );
    expect(await within(section).findByRole('alert')).toHaveTextContent(
      /json valide/i,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const deckPkg: RevisoDeckPackage = {
      kind: 'reviso-deck',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      hierarchyNodes: [],
      cards: [],
    };
    await user.upload(
      fileInput,
      makeFile('deck.json', JSON.stringify(deckPkg)),
    );
    expect(await within(section).findByRole('alert')).toHaveTextContent(
      /paquet de cartes/i,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Modification locale après sauvegarde pour vérifier que la restauration remplace les 10 tables
    await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'Carte temporaire à écraser',
      back: 'Doit disparaître',
      tags: [],
    });
    expect(await db.cards.count()).toBe(2);

    // Upload d'un backup valide -> ConfirmDialog destructif avec résumé
    await user.upload(
      fileInput,
      makeFile('backup.reviso-backup.json', JSON.stringify(snapshot)),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(
        /remplacer toutes vos données locales par cette sauvegarde/i,
      ),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(/1 carte/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/4 nœud/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 fiche/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/1 question/i)).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: /remplacer|confirmer|restaurer/i }),
    );

    await waitFor(async () => {
      expect(await db.cards.count()).toBe(1);
    });
    expect(await db.cards.get(card.id)).toBeDefined();
    expect(await db.studySheets.count()).toBe(1);
    expect(await db.questions.count()).toBe(1);
    expect(await within(section).findByRole('status')).toHaveTextContent(
      /sauvegarde restaurée/i,
    );
  });

  test('TagManagerCard : liste les tags avec compteurs, renomme, fusionne sans doublon, bloque "Points faibles", supprime globalement après confirmation', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedBasicProgram();

    const c1 = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'C1',
      back: 'R1',
      tags: ['Annale 2024', 'Anat'],
    });
    await db.cards.update(c1.id, {
      tags: ['Annale 2024', 'Anat', 'Points faibles'],
    });
    const c2 = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'C2',
      back: 'R2',
      tags: ['Annale 2024', 'Anatomie'],
    });
    const c3 = await createCard({
      chapterId: chapter.id,
      type: 'flashcard',
      front: 'C3',
      back: 'R3',
      tags: ['Anat', 'Anatomie'],
    });

    renderApp('/outils?tab=settings');

    const heading = await screen.findByRole('heading', {
      name: /gestionnaire de tags/i,
    });
    const section = heading.closest('section') as HTMLElement;

    // Liste triée sans le tag réservé "Points faibles"
    expect(await within(section).findByText('Anat')).toBeInTheDocument();
    expect(within(section).getByText('Anatomie')).toBeInTheDocument();
    expect(within(section).getByText('Annale 2024')).toBeInTheDocument();
    expect(within(section).queryByText('Points faibles')).not.toBeInTheDocument();
    expect(within(section).getAllByText('2 cartes')).toHaveLength(3);

    // Tentative de renommage vers "Points faibles" bloquée avec alerte dans le formulaire inline
    const anatRow = within(section).getByText('Anat').closest('li') as HTMLElement;
    await user.click(
      within(anatRow).getByRole('button', { name: /renommer/i }),
    );
    const renameInput = within(section).getByLabelText(/nouveau nom/i);
    const renameForm = renameInput.closest('form') as HTMLFormElement;
    expect(renameForm).not.toBeNull();
    await user.clear(renameInput);
    await user.type(renameInput, 'Points faibles');
    await user.click(within(renameForm).getByRole('button', { name: /valider/i }));

    expect(await within(renameForm).findByRole('alert')).toHaveTextContent(
      /points faibles/i,
    );

    // Fusion de "Anat" dans "Anatomie" (avec avis de fusion)
    await user.clear(renameInput);
    await user.type(renameInput, 'anatomie');
    expect(
      within(section).getByText(/fusionnera avec le tag existant « Anatomie »/i),
    ).toBeInTheDocument();
    await user.click(within(section).getByRole('button', { name: /valider/i }));

    await waitFor(async () => {
      const updatedC3 = await db.cards.get(c3.id);
      expect(updatedC3?.tags).toEqual(['anatomie']);
    });
    const updatedC1 = await db.cards.get(c1.id);
    expect(updatedC1?.tags).toContain('anatomie');
    expect(updatedC1?.tags).toContain('Points faibles');

    // Renommage simple de "Annale 2024" -> "Annale 2025"
    const annaleLabel = await within(section).findByText('Annale 2024');
    const annaleRow = annaleLabel.closest('li') as HTMLElement;
    await user.click(
      within(annaleRow).getByRole('button', { name: /renommer/i }),
    );
    const renameAnnaleInput = within(section).getByLabelText(/nouveau nom/i);
    await user.clear(renameAnnaleInput);
    await user.type(renameAnnaleInput, 'Annale 2025');
    await user.click(within(section).getByRole('button', { name: /valider/i }));

    await waitFor(async () => {
      const updatedC2 = await db.cards.get(c2.id);
      expect(updatedC2?.tags).toContain('Annale 2025');
    });

    // Suppression globale de "Annale 2025" après ConfirmDialog destructif
    const annale2025Label = await within(section).findByText('Annale 2025');
    const annale2025Row = annale2025Label.closest('li') as HTMLElement;
    await user.click(
      within(annale2025Row).getByRole('button', { name: /supprimer/i }),
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      within(dialog).getByText(/supprimer ce tag de toutes les cartes/i),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByRole('button', { name: /confirmer|supprimer/i }),
    );

    await waitFor(async () => {
      const afterC1 = await db.cards.get(c1.id);
      const afterC2 = await db.cards.get(c2.id);
      expect(afterC1?.tags).not.toContain('Annale 2025');
      expect(afterC2?.tags).not.toContain('Annale 2025');
    });
    await waitFor(() => {
      expect(within(section).queryByText('Annale 2025')).not.toBeInTheDocument();
    });
  });

  test('BackupStorageCard : désactive l’input de restauration et applique opacity-50 pointer-events-none sur son label pendant exporting', async () => {
    const user = userEvent.setup();
    let resolveBackup!: (value: RevisoFullBackup) => void;
    const pendingSnapshot = new Promise<RevisoFullBackup>((resolve) => {
      resolveBackup = resolve;
    });

    vi.spyOn(backupLib, 'buildFullBackupSnapshot').mockReturnValue(
      pendingSnapshot,
    );
    vi.spyOn(downloadLib, 'downloadJsonFile').mockImplementation(() => {});

    renderApp('/outils?tab=settings');

    const heading = await screen.findByRole('heading', {
      name: /sauvegarde & stockage/i,
    });
    const section = heading.closest('section') as HTMLElement;

    const exportBtn = within(section).getByRole('button', {
      name: /exporter une sauvegarde complète/i,
    });
    const restoreInput = within(section).getByLabelText(
      /restaurer une sauvegarde/i,
    );
    const restoreLabel = restoreInput.closest('label') as HTMLLabelElement;

    expect(restoreInput).toBeEnabled();
    expect(restoreLabel).not.toHaveClass('opacity-50', 'pointer-events-none');

    await user.click(exportBtn);

    expect(restoreInput).toBeDisabled();
    expect(restoreLabel).toHaveClass('opacity-50', 'pointer-events-none');

    resolveBackup({
      kind: 'reviso-backup',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      data: {
        hierarchyNodes: [],
        cards: [],
        media: [],
        cardProgress: [],
        studySheets: [],
        questions: [],
        studySessions: [],
        dailyActivity: [],
        installedDecks: [],
        appSettings: [],
      },
    });

    await waitFor(() => {
      expect(restoreInput).toBeEnabled();
    });
    expect(restoreLabel).not.toHaveClass('opacity-50', 'pointer-events-none');
  });
});
