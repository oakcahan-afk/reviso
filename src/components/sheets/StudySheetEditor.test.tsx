import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { db } from '../../db/database';
import { createNode } from '../../db/hierarchy';
import { upsertStudySheet } from '../../db/studySheets';
import * as imageCompress from '../../engine/imageCompress';
import type { MediaItem } from '../../types';
import { MarkdownMathPreview } from './MarkdownMathPreview';
import { StudySheetEditor } from './StudySheetEditor';
import { StudySheetModal } from './StudySheetModal';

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
  const subject = await createNode(semester.id, 'Chimie');
  const chapter = await createNode(subject.id, 'Thermodynamique');
  const subchapter = await createNode(chapter.id, 'Enthalpie libre');
  return { year, semester, subject, chapter, subchapter };
}

describe('MarkdownMathPreview', () => {
  test('rend titres, listes, citations, blocs code, formules KaTeX / \\ce{} et images attachées', () => {
    const media: MediaItem = {
      id: 'media-1',
      dataUrl: 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
      mimeType: 'image/svg+xml',
      size: 15,
    };
    const mediaMap = new Map<string, MediaItem>([[media.id, media]]);

    const content = [
      '# Principe',
      '## Détails',
      '### Réaction',
      '',
      'Formule : $\\ce{H2O}$ et **énergie**.',
      '',
      '$$',
      '\\Delta G = \\Delta H - T\\Delta S',
      '$$',
      '',
      '> Retenir le signe de ΔG.',
      '',
      '- Point 1',
      '- Point 2',
      '',
      '1. Étape une',
      '2. Étape deux',
      '',
      '```python',
      'delta_g = dh - t * ds',
      '```',
      '',
      '---',
    ].join('\n');

    const { container } = render(
      <MarkdownMathPreview
        content={content}
        mediaIds={[media.id]}
        mediaMap={mediaMap}
      />,
    );

    expect(screen.getByRole('heading', { level: 1, name: 'Principe' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2, name: 'Détails' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Réaction' })).toBeInTheDocument();
    expect(screen.getByText('Retenir le signe de ΔG.')).toBeInTheDocument();
    expect(screen.getByText('Point 1')).toBeInTheDocument();
    expect(screen.getByText('Étape une')).toBeInTheDocument();
    expect(screen.getByText('delta_g = dh - t * ds')).toBeInTheDocument();
    expect(container.querySelector('blockquote')).not.toBeNull();
    expect(container.querySelector('pre code')).not.toBeNull();
    expect(container.querySelector('hr')).not.toBeNull();
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2);
    expect(screen.getByRole('img', { name: /illustration/i })).toHaveAttribute(
      'src',
      media.dataUrl,
    );
  });

  test('Review Focus #3 : affiche <img src=x onerror=alert(1)> et <script> en texte échappé sans balise dangereuse en DOM', () => {
    const payload = [
      '<img src=x onerror=alert(1)>',
      '',
      '<script>alert(1)</script>',
      '',
      '```html',
      '<img src=y onerror=alert(2)>',
      '```',
    ].join('\n');

    const { container } = render(<MarkdownMathPreview content={payload} />);

    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
    expect(screen.getByText('<img src=y onerror=alert(2)>')).toBeInTheDocument();
    expect(container.querySelectorAll('script')).toHaveLength(0);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.querySelectorAll('[onerror]')).toHaveLength(0);
  });
});

describe('StudySheetEditor', () => {
  test('crée une fiche avec Markdown + MathToolbar puis la rouvre en mode Lecture et permet la mise à jour', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedProgram();
    const onSaved = vi.fn();

    const { unmount } = render(
      <StudySheetEditor
        chapterId={chapter.id}
        defaultTitle="Thermodynamique"
        onSaved={onSaved}
      />,
    );

    const titleInput = screen.getByLabelText(/titre/i);
    expect(titleInput).toHaveValue('Thermodynamique');

    const textarea = screen.getByLabelText(/contenu markdown/i) as HTMLTextAreaElement;
    await user.type(textarea, '# Synthèse\nRéaction : ');
    await user.click(screen.getByRole('button', { name: /\\ce\{\}/i }));
    await waitFor(() => {
      expect(document.activeElement).toBe(textarea);
      expect(textarea.selectionStart).toBe('# Synthèse\nRéaction : $\\ce{'.length);
    });
    await user.keyboard('A + B');

    expect(textarea).toHaveValue('# Synthèse\nRéaction : $\\ce{A + B}$');

    await user.click(screen.getByRole('button', { name: /^enregistrer$/i }));

    await waitFor(async () => {
      expect(await db.studySheets.count()).toBe(1);
    });
    expect(onSaved).toHaveBeenCalledTimes(1);

    const [created] = await db.studySheets.toArray();
    expect(created).toMatchObject({
      chapterId: chapter.id,
      subchapterId: null,
      title: 'Thermodynamique',
      contentMarkdown: '# Synthèse\nRéaction : $\\ce{A + B}$',
    });

    unmount();

    // Rouverture avec une fiche existante -> mode Lecture par défaut
    render(
      <StudySheetEditor
        chapterId={chapter.id}
        defaultTitle="Thermodynamique"
        sheet={created}
      />,
    );

    expect(
      screen.getByRole('heading', { level: 1, name: 'Synthèse' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/contenu markdown/i)).not.toBeInTheDocument();

    // Passage en mode Édition
    await user.click(screen.getByRole('button', { name: /modifier/i }));
    const editTitle = screen.getByLabelText(/titre/i);
    const editArea = screen.getByLabelText(/contenu markdown/i);

    await user.clear(editTitle);
    await user.type(editTitle, 'Thermo v2');
    await user.type(editArea, '\n\nAjout important');

    await user.click(screen.getByRole('button', { name: /^enregistrer$/i }));

    await waitFor(async () => {
      const updated = await db.studySheets.get(created.id);
      expect(updated?.title).toBe('Thermo v2');
      expect(updated?.contentMarkdown).toContain('Ajout important');
    });

    // Revient en mode Lecture après enregistrement
    expect(
      await screen.findByRole('heading', { level: 2, name: 'Thermo v2' }),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText(/contenu markdown/i)).not.toBeInTheDocument();
  });

  test('bascule Éditer / Aperçu en mode compact et affiche une erreur si la fiche est vide', async () => {
    const user = userEvent.setup();
    const { chapter } = await seedProgram();

    render(
      <StudySheetEditor
        chapterId={chapter.id}
        defaultTitle="Thermodynamique"
        compact
      />,
    );

    await user.click(screen.getByRole('button', { name: /^enregistrer$/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/texte/i);
    expect(await db.studySheets.count()).toBe(0);

    const textarea = screen.getByLabelText(/contenu markdown/i);
    await user.type(textarea, '## Aperçu compact');
    await user.click(screen.getByRole('button', { name: /^aperçu$/i }));

    expect(
      screen.getByRole('heading', { level: 2, name: 'Aperçu compact' }),
    ).toBeInTheDocument();
  });

  test("Review Focus #2 : coller une image puis Annuler n'écrit rien dans db.media ; enregistrer persiste ; supprimer nettoie fiche et média", async () => {
    const user = userEvent.setup();
    const { chapter } = await seedProgram();
    const onCancel = vi.fn();
    const onDeleted = vi.fn();

    const { unmount } = render(
      <StudySheetEditor
        chapterId={chapter.id}
        defaultTitle="Thermodynamique"
        onCancel={onCancel}
      />,
    );

    const textarea = screen.getByLabelText(/contenu markdown/i);
    const svgFile = new File(
      ['<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"></svg>'],
      'diagram.svg',
      { type: 'image/svg+xml' },
    );

    fireEvent.paste(textarea, {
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
    expect(await db.studySheets.count()).toBe(0);

    unmount();

    // Nouvelle session : coller l'image + enregistrer -> persiste fiche et média
    render(
      <StudySheetEditor
        chapterId={chapter.id}
        defaultTitle="Thermodynamique"
        onDeleted={onDeleted}
      />,
    );

    const textarea2 = screen.getByLabelText(/contenu markdown/i);
    fireEvent.paste(textarea2, {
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

    await user.click(screen.getByRole('button', { name: /^enregistrer$/i }));

    await waitFor(async () => {
      expect(await db.studySheets.count()).toBe(1);
      expect(await db.media.count()).toBe(1);
    });

    // Suppression confirmée -> fiche et média supprimés
    await user.click(screen.getByRole('button', { name: /supprimer/i }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(
      within(confirmDialog).getByRole('button', { name: /^supprimer$/i }),
    );

    await waitFor(async () => {
      expect(await db.studySheets.count()).toBe(0);
      expect(await db.media.count()).toBe(0);
    });
    expect(onDeleted).toHaveBeenCalledTimes(1);
  });

  test("ignore la fin d'une compression d'image obsolète après Annuler", async () => {
    const user = userEvent.setup();
    const { chapter } = await seedProgram();
    const deferred = createDeferred<imageCompress.CompressedImage>();
    const imgFile = new File(['png'], 'schema.png', { type: 'image/png' });

    vi.spyOn(imageCompress, 'compressImageFile').mockReturnValue(deferred.promise);

    render(
      <StudySheetEditor
        chapterId={chapter.id}
        defaultTitle="Thermodynamique"
        onCancel={vi.fn()}
      />,
    );

    const textarea = screen.getByLabelText(/contenu markdown/i);
    fireEvent.paste(textarea, {
      clipboardData: {
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => imgFile }],
        files: [imgFile],
      },
    });

    await user.click(screen.getByRole('button', { name: /^annuler$/i }));

    await act(async () => {
      deferred.resolve({
        dataUrl: 'data:image/webp;base64,UklGRg==',
        mimeType: 'image/webp',
        size: 4,
      });
      await deferred.promise;
    });

    expect(
      screen.queryByRole('img', { name: /pièce jointe/i }),
    ).not.toBeInTheDocument();
    expect(await db.media.count()).toBe(0);
  });
});

describe('StudySheetModal', () => {
  test('charge la fiche correspondante pour (chapterId, subchapterId) et permet de créer/modifier', async () => {
    const user = userEvent.setup();
    const { chapter, subchapter } = await seedProgram();

    await upsertStudySheet({
      chapterId: chapter.id,
      subchapterId: null,
      title: 'Fiche chapitre',
      contentMarkdown: '# Contenu chapitre',
      existingMediaIds: [],
    });

    const onClose = vi.fn();
    const { rerender } = render(
      <StudySheetModal
        open
        chapterId={chapter.id}
        subchapterId={null}
        nodeName="Thermodynamique"
        onClose={onClose}
      />,
    );

    const dialog = await screen.findByRole('dialog');
    expect(
      await within(dialog).findByRole('heading', {
        level: 1,
        name: 'Contenu chapitre',
      }),
    ).toBeInTheDocument();

    // Bascule sur le sous-chapitre (aucune fiche encore -> mode Édition direct)
    rerender(
      <StudySheetModal
        open
        chapterId={chapter.id}
        subchapterId={subchapter.id}
        nodeName="Enthalpie libre"
        onClose={onClose}
      />,
    );

    const subTitleInput = await within(dialog).findByLabelText(/titre/i);
    expect(subTitleInput).toHaveValue('Enthalpie libre');

    await user.type(
      within(dialog).getByLabelText(/contenu markdown/i),
      'Notes sous-chapitre',
    );
    const subImg = new File(
      ['<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"></svg>'],
      'sub.svg',
      { type: 'image/svg+xml' },
    );
    fireEvent.paste(within(dialog).getByLabelText(/contenu markdown/i), {
      clipboardData: {
        items: [{ kind: 'file', type: 'image/svg+xml', getAsFile: () => subImg }],
        files: [subImg],
      },
    });
    expect(
      await within(dialog).findByRole('img', { name: /pièce jointe 1/i }),
    ).toBeInTheDocument();

    await user.click(
      within(dialog).getByRole('button', { name: /^enregistrer$/i }),
    );

    await waitFor(async () => {
      expect(await db.studySheets.count()).toBe(2);
      expect(await db.media.count()).toBe(1);
    });

    // Après création en modale, reste en mode Lecture interactif (bouton Fermer actif + image affichée)
    expect(within(dialog).getByRole('button', { name: /^fermer$/i })).toBeEnabled();
    expect(within(dialog).getByRole('img', { name: /illustration/i })).toBeInTheDocument();

    // Modifier puis Annuler sur une fiche existante revient en mode Lecture sans polluer db.media
    await user.click(within(dialog).getByRole('button', { name: /modifier/i }));
    const editArea = within(dialog).getByLabelText(/contenu markdown/i);
    const extraImg = new File(
      ['<svg xmlns="http://www.w3.org/2000/svg" width="5" height="5"></svg>'],
      'extra.svg',
      { type: 'image/svg+xml' },
    );
    fireEvent.paste(editArea, {
      clipboardData: {
        items: [
          { kind: 'file', type: 'image/svg+xml', getAsFile: () => extraImg },
        ],
        files: [extraImg],
      },
    });
    expect(
      await within(dialog).findByRole('img', { name: /pièce jointe 2/i }),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /^annuler$/i }));
    expect(onClose).not.toHaveBeenCalled();
    expect(await db.media.count()).toBe(1);
    expect(within(dialog).getByText('Notes sous-chapitre')).toBeInTheDocument();

    // Suppression depuis la modale -> appelle onClose et nettoie le média orphelin
    await user.click(within(dialog).getByRole('button', { name: /supprimer/i }));
    const confirmDialogs = await screen.findAllByRole('dialog');
    const confirmDialog = confirmDialogs[confirmDialogs.length - 1];
    await user.click(
      within(confirmDialog).getByRole('button', { name: /^supprimer$/i }),
    );

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(await db.studySheets.count()).toBe(1);
    expect(await db.media.count()).toBe(0);
  });
});
