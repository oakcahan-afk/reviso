import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { db } from '../../db/database';
import { createNode, setArchived } from '../../db/hierarchy';
import { createCard } from '../../db/cards';
import * as imageCompress from '../../engine/imageCompress';
import { CardEditor } from './CardEditor';
import { CardEditorModal } from './CardEditorModal';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  vi.restoreAllMocks();
});

async function seedProgram() {
  const year = await createNode(null, 'PASS');
  const semester = await createNode(year.id, 'S1');
  const subject = await createNode(semester.id, 'Biochimie');
  const chapter1 = await createNode(subject.id, 'Acides aminés');
  const sub1 = await createNode(chapter1.id, 'Propriétés');
  const chapter2 = await createNode(subject.id, 'Enzymologie');
  return { year, semester, subject, chapter1, sub1, chapter2 };
}

function renderInRouter(ui: React.ReactElement) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

describe('CardEditor', () => {
  test('crée une flashcard et Enregistrer + ajouter une autre conserve le chapitre et le format', async () => {
    const user = userEvent.setup();
    const { chapter2 } = await seedProgram();
    const onSaved = vi.fn();

    renderInRouter(
      <CardEditor
        mode="create"
        defaultChapterId={chapter2.id}
        showSaveAndContinue
        onSaved={onSaved}
      />,
    );

    const chapterSelect = await screen.findByLabelText(/^chapitre$/i);
    expect(chapterSelect).toHaveValue(chapter2.id);

    const frontInput = screen.getByLabelText(/^recto$/i);
    const backInput = screen.getByLabelText(/^verso$/i);

    await user.type(frontInput, 'Qu’est-ce qu’un zwitterion ?');
    await user.type(backInput, 'Une molécule électriquement neutre portant + et -.');

    await user.click(
      screen.getByRole('button', { name: /enregistrer et ajouter une autre/i }),
    );

    expect(await screen.findByText(/carte enregistrée/i)).toBeInTheDocument();

    const cards = await db.cards.toArray();
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({
      chapterId: chapter2.id,
      type: 'flashcard',
      front: 'Qu’est-ce qu’un zwitterion ?',
      back: 'Une molécule électriquement neutre portant + et -.',
      seenInClass: true,
    });
    expect(onSaved).toHaveBeenCalledTimes(1);

    expect(screen.getByLabelText(/^recto$/i)).toHaveValue('');
    expect(screen.getByLabelText(/^verso$/i)).toHaveValue('');
    expect(screen.getByLabelText(/^chapitre$/i)).toHaveValue(chapter2.id);
    expect(
      screen.getByRole('button', { name: /^flashcard$/i }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('changer de format conserve le brouillon en mémoire avant enregistrement', async () => {
    const user = userEvent.setup();
    const { chapter1 } = await seedProgram();

    renderInRouter(
      <CardEditor mode="create" defaultChapterId={chapter1.id} />,
    );

    const frontInput = await screen.findByLabelText(/^recto$/i);
    const backInput = screen.getByLabelText(/^verso$/i);

    await user.type(frontInput, 'Énoncé conservé');
    await user.type(backInput, 'Verso conservé');

    await user.click(screen.getByRole('button', { name: /^qcm$/i }));
    expect(screen.getByLabelText(/^énoncé$/i)).toHaveValue('Énoncé conservé');

    await user.click(screen.getByRole('button', { name: /^flashcard$/i }));
    expect(screen.getByLabelText(/^recto$/i)).toHaveValue('Énoncé conservé');
    expect(screen.getByLabelText(/^verso$/i)).toHaveValue('Verso conservé');
  });

  test("basculer de QCM à QCS ne conserve qu'une seule bonne réponse", async () => {
    const user = userEvent.setup();
    const { chapter1 } = await seedProgram();

    renderInRouter(
      <CardEditor mode="create" defaultChapterId={chapter1.id} />,
    );

    await screen.findByLabelText(/^chapitre$/i);
    await user.click(screen.getByRole('button', { name: /^qcm$/i }));

    await user.click(screen.getByLabelText(/proposition a correcte/i));
    await user.click(screen.getByLabelText(/proposition b correcte/i));
    expect(screen.getByLabelText(/proposition a correcte/i)).toBeChecked();
    expect(screen.getByLabelText(/proposition b correcte/i)).toBeChecked();

    await user.click(screen.getByRole('button', { name: /^qcs$/i }));
    expect(screen.getByLabelText(/proposition a correcte/i)).toBeChecked();
    expect(screen.getByLabelText(/proposition b correcte/i)).not.toBeChecked();
  });

  test("coller une image puis annuler n'écrit rien dans db.media", async () => {
    const user = userEvent.setup();
    const { chapter1 } = await seedProgram();
    const onCancel = vi.fn();

    renderInRouter(
      <CardEditor
        mode="create"
        defaultChapterId={chapter1.id}
        onCancel={onCancel}
      />,
    );

    const frontInput = await screen.findByLabelText(/^recto$/i);
    const svgFile = new File(
      ['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'],
      'schema.svg',
      { type: 'image/svg+xml' },
    );

    fireEvent.paste(frontInput, {
      clipboardData: {
        items: [
          {
            kind: 'file',
            type: 'image/svg+xml',
            getAsFile: () => svgFile,
          },
        ],
        files: [svgFile],
      },
    });

    expect(
      await screen.findByRole('img', { name: /pièce jointe 1/i }),
    ).toBeInTheDocument();
    expect(await db.media.count()).toBe(0);

    await user.click(screen.getByRole('button', { name: /^annuler$/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(await db.media.count()).toBe(0);
    expect(await db.cards.count()).toBe(0);
  });

  test("coller une image puis enregistrer persiste l'image dans db.media", async () => {
    const user = userEvent.setup();
    const { chapter1 } = await seedProgram();

    renderInRouter(
      <CardEditor mode="create" defaultChapterId={chapter1.id} />,
    );

    const frontInput = await screen.findByLabelText(/^recto$/i);
    const backInput = screen.getByLabelText(/^verso$/i);
    const svgFile = new File(
      ['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'],
      'schema.svg',
      { type: 'image/svg+xml' },
    );

    fireEvent.paste(frontInput, {
      clipboardData: {
        items: [
          {
            kind: 'file',
            type: 'image/svg+xml',
            getAsFile: () => svgFile,
          },
        ],
        files: [svgFile],
      },
    });

    expect(
      await screen.findByRole('img', { name: /pièce jointe 1/i }),
    ).toBeInTheDocument();
    await user.type(backInput, 'Réponse illustrée');
    await user.click(screen.getByRole('button', { name: /^enregistrer$/i }));

    await waitFor(async () => {
      expect(await db.cards.count()).toBe(1);
    });
    expect(await db.media.count()).toBe(1);
    const [saved] = await db.cards.toArray();
    expect(saved.frontMediaIds).toHaveLength(1);
  });

  test('affiche un aperçu en direct via CardViewer avec rendu KaTeX', async () => {
    const { chapter1 } = await seedProgram();

    renderInRouter(
      <CardEditor mode="create" defaultChapterId={chapter1.id} />,
    );

    const frontInput = await screen.findByLabelText(/^recto$/i);
    fireEvent.change(frontInput, { target: { value: 'Formule : $\\ce{H2O}$' } });

    const preview = screen.getByTestId('card-editor-preview');
    expect(preview.querySelector('.katex')).not.toBeNull();
  });

  test("affiche un message et un lien vers Programme si aucun chapitre n'existe", async () => {
    renderInRouter(<CardEditor mode="create" />);

    expect(await screen.findByText(/aucun chapitre/i)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /aller au programme/i });
    expect(link).toHaveAttribute('href', '/programme');
  });

  test("inclut le chapitre archivé d'une carte existante en mode édition et insère via MathToolbar", async () => {
    const user = userEvent.setup();
    const { chapter1 } = await seedProgram();
    const card = await createCard({
      chapterId: chapter1.id,
      type: 'flashcard',
      front: 'Eau',
      back: 'H2O',
      tags: ['Chimie'],
    });
    await setArchived(chapter1.id, true);

    renderInRouter(
      <CardEditorModal
        open
        mode="edit"
        initialCard={card}
        onClose={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    const chapterSelect = await within(dialog).findByLabelText(/^chapitre$/i);
    expect(chapterSelect).toHaveValue(chapter1.id);

    const frontInput = within(dialog).getByLabelText(/^recto$/i);
    await user.click(frontInput);
    await user.click(
      within(dialog).getByRole('button', { name: /\\ce\{\}/i }),
    );
    expect(frontInput).toHaveValue('Eau$\\ce{}$');

    await user.click(
      within(dialog).getByRole('button', { name: /enregistrer/i }),
    );
    await waitFor(async () => {
      const updated = await db.cards.get(card.id);
      expect(updated?.front).toBe('Eau$\\ce{}$');
    });
  });

  test('affiche une erreur de validation si la carte est incomplète et gère le basculement Éditer/Aperçu en modale', async () => {
    const user = userEvent.setup();
    const { chapter1, sub1 } = await seedProgram();

    renderInRouter(
      <CardEditorModal
        open
        mode="create"
        defaultChapterId={chapter1.id}
        defaultSubchapterId={sub1.id}
        onClose={vi.fn()}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    await within(dialog).findByLabelText(/^chapitre$/i);
    expect(within(dialog).getByLabelText(/^sous-chapitre$/i)).toHaveValue(
      sub1.id,
    );

    await user.click(
      within(dialog).getByRole('button', { name: /^enregistrer$/i }),
    );
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(
      /recto/i,
    );

    fireEvent.change(within(dialog).getByLabelText(/^recto$/i), {
      target: { value: 'Question modale' },
    });
    await user.click(within(dialog).getByRole('button', { name: /^aperçu$/i }));
    expect(
      within(dialog).getByTestId('card-editor-preview'),
    ).toHaveTextContent('Question modale');
  });

  test("ignore la fin ou l'échec d'une compression recto/verso si Enregistrer et ajouter une autre a déjà réinitialisé le brouillon", async () => {
    const user = userEvent.setup();
    const { chapter1 } = await seedProgram();
    const frontDeferred = createDeferred<imageCompress.CompressedImage>();
    const backDeferred = createDeferred<imageCompress.CompressedImage>();

    const frontFile = new File(['front'], 'front.png', { type: 'image/png' });
    const backFile = new File(['back'], 'back.png', { type: 'image/png' });
    vi.spyOn(imageCompress, 'compressImageFile').mockImplementation((file) =>
      file === frontFile ? frontDeferred.promise : backDeferred.promise,
    );

    renderInRouter(
      <CardEditor
        mode="create"
        defaultChapterId={chapter1.id}
        showSaveAndContinue
      />,
    );

    const frontInput = await screen.findByLabelText(/^recto$/i);
    const backInput = screen.getByLabelText(/^verso$/i);
    await user.type(frontInput, 'Recto texte');
    await user.type(backInput, 'Verso texte');

    fireEvent.paste(frontInput, {
      clipboardData: {
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => frontFile }],
        files: [frontFile],
      },
    });
    fireEvent.paste(backInput, {
      clipboardData: {
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => backFile }],
        files: [backFile],
      },
    });

    await user.click(
      screen.getByRole('button', { name: /enregistrer et ajouter une autre/i }),
    );
    expect(await screen.findByText(/carte enregistrée/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^recto$/i)).toHaveValue('');

    await act(async () => {
      frontDeferred.resolve({
        dataUrl: 'data:image/webp;base64,UklGRg==',
        mimeType: 'image/webp',
        size: 4,
      });
      backDeferred.reject(
        new imageCompress.ImageCompressError('Échec de compression obsolète.'),
      );
      await Promise.allSettled([frontDeferred.promise, backDeferred.promise]);
    });

    expect(
      screen.queryByRole('img', { name: /pièce jointe/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await db.media.count()).toBe(0);
    expect(await db.cards.count()).toBe(1);
  });

  test("ignore la fin d'une compression d'occlusion lancée avant Enregistrer et ajouter une autre", async () => {
    const user = userEvent.setup();
    const { chapter1 } = await seedProgram();
    const occlusionDeferred = createDeferred<imageCompress.CompressedImage>();
    const occlusionFile = new File(['occ'], 'schema.png', { type: 'image/png' });

    vi.spyOn(imageCompress, 'compressImageFile').mockReturnValue(
      occlusionDeferred.promise,
    );

    renderInRouter(
      <CardEditor
        mode="create"
        defaultChapterId={chapter1.id}
        showSaveAndContinue
      />,
    );

    const frontInput = await screen.findByLabelText(/^recto$/i);
    await user.type(frontInput, 'Recto');
    await user.type(screen.getByLabelText(/^verso$/i), 'Verso');

    await user.click(screen.getByRole('button', { name: /occlusion d'image/i }));
    const dropzone = screen.getByTestId('occlusion-dropzone');
    fireEvent.paste(dropzone, {
      clipboardData: {
        items: [
          { kind: 'file', type: 'image/png', getAsFile: () => occlusionFile },
        ],
        files: [occlusionFile],
      },
    });

    await user.click(screen.getByRole('button', { name: /^flashcard$/i }));
    await user.click(
      screen.getByRole('button', { name: /enregistrer et ajouter une autre/i }),
    );
    expect(await screen.findByText(/carte enregistrée/i)).toBeInTheDocument();

    await act(async () => {
      occlusionDeferred.resolve({
        dataUrl: 'data:image/webp;base64,UklGRg==',
        mimeType: 'image/webp',
        size: 4,
      });
      await occlusionDeferred.promise;
    });

    await user.click(screen.getByRole('button', { name: /occlusion d'image/i }));
    expect(screen.getByTestId('occlusion-dropzone')).toBeInTheDocument();
    expect(screen.queryByTestId('occlusion-canvas')).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(await db.media.count()).toBe(0);
  });

  test("si onSaved lève une erreur, la carte reste persistée et l'erreur générique de sauvegarde n'est pas affichée", async () => {
    const user = userEvent.setup();
    const { chapter1 } = await seedProgram();
    const callbackError = new Error('Erreur callback parent');
    const capturedRejections: unknown[] = [];
    const nodeProcess = (
      globalThis as unknown as {
        process?: {
          on: (event: string, listener: (reason: unknown) => void) => void;
          off: (event: string, listener: (reason: unknown) => void) => void;
        };
      }
    ).process;
    const onUnhandledRejection = (reason: unknown) => {
      if (reason === callbackError) {
        capturedRejections.push(reason);
      }
    };
    nodeProcess?.on('unhandledRejection', onUnhandledRejection);

    try {
      renderInRouter(
        <CardEditor
          mode="create"
          defaultChapterId={chapter1.id}
          onSaved={() => {
            throw callbackError;
          }}
        />,
      );

      await user.type(await screen.findByLabelText(/^recto$/i), 'Question');
      await user.type(screen.getByLabelText(/^verso$/i), 'Réponse');
      await user.click(screen.getByRole('button', { name: /^enregistrer$/i }));

      await waitFor(async () => {
        expect(await db.cards.count()).toBe(1);
      });
      await waitFor(() => {
        expect(capturedRejections).toEqual([callbackError]);
      });

      expect(
        screen.queryByText(/impossible d'enregistrer la carte/i),
      ).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    } finally {
      nodeProcess?.off('unhandledRejection', onUnhandledRejection);
    }
  });
});
