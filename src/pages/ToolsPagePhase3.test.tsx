import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, test } from 'vitest';
import { createNode, setArchived } from '../db/hierarchy';
import { getSettings } from '../db/settings';
import { DEFAULT_QCM_GRADING_SCALE } from '../engine/grading';
import { renderApp } from '../test/renderApp';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.classList.remove('dark');
});

describe('ToolsPage — Phase 3 settings', () => {
  test('modifie fsrsRetention, dailyNewCardLimit, overdueSmoothingThreshold et subjectNewCardLimits dans db.appSettings', async () => {
    const user = userEvent.setup();
    const year = await createNode(null, 'L2');
    const semester = await createNode(year.id, 'S3');
    const activeSubject = await createNode(semester.id, 'Biochimie');
    const archivedSubject = await createNode(semester.id, 'Ancien cours');
    await setArchived(archivedSubject.id, true);

    renderApp('/outils');

    const fsrsHeading = await screen.findByRole('heading', {
      name: 'Répétition espacée (FSRS)',
    });
    const fsrsSection = fsrsHeading.closest('section') as HTMLElement;

    const retentionInput = within(fsrsSection).getByLabelText(/rétention cible/i);
    const globalLimitInput = within(fsrsSection).getByLabelText(
      /plafond quotidien global/i,
    );
    const thresholdInput = within(fsrsSection).getByLabelText(
      /lisser mon retard/i,
    );
    const subjectLimitInput = within(fsrsSection).getByLabelText(
      new RegExp(`Plafond.*${activeSubject.name}`, 'i'),
    );

    expect(
      within(fsrsSection).queryByText(archivedSubject.name),
    ).not.toBeInTheDocument();

    await user.clear(retentionInput);
    await user.type(retentionInput, '0.85');
    await user.clear(globalLimitInput);
    await user.type(globalLimitInput, '35');
    await user.clear(thresholdInput);
    await user.type(thresholdInput, '15');
    await user.clear(subjectLimitInput);
    await user.type(subjectLimitInput, '12');

    await user.click(
      within(fsrsSection).getByRole('button', { name: /enregistrer/i }),
    );

    await waitFor(async () => {
      const saved = await getSettings();
      expect(saved.fsrsRetention).toBe(0.85);
      expect(saved.dailyNewCardLimit).toBe(35);
      expect(saved.overdueSmoothingThreshold).toBe(15);
      expect(saved.subjectNewCardLimits).toEqual({
        [activeSubject.id]: 12,
      });
    });

    // Effacer le plafond personnalisé d'une matière retire la clé
    await user.clear(subjectLimitInput);
    await user.click(
      within(fsrsSection).getByRole('button', { name: /enregistrer/i }),
    );

    await waitFor(async () => {
      const saved = await getSettings();
      expect(saved.subjectNewCardLimits).toEqual({});
    });
  });

  test('modifie defaultQcmGradingScale, rejette un barème non décroissant et réinitialise aux valeurs par défaut', async () => {
    const user = userEvent.setup();
    renderApp('/outils');

    const gradingHeading = await screen.findByRole('heading', {
      name: 'Barème QCM par défaut',
    });
    const gradingSection = gradingHeading.closest('section') as HTMLElement;

    const zeroInput = within(gradingSection).getByLabelText('0 faute');
    const oneInput = within(gradingSection).getByLabelText('1 faute');
    const twoInput = within(gradingSection).getByLabelText('2 fautes');
    const threeInput = within(gradingSection).getByLabelText('3+ fautes');

    // Rejet si non décroissant (1 / 0.3 / 0.6 / 0)
    await user.clear(oneInput);
    await user.type(oneInput, '0.3');
    await user.clear(twoInput);
    await user.type(twoInput, '0.6');
    await user.click(
      within(gradingSection).getByRole('button', { name: /enregistrer/i }),
    );

    expect(await within(gradingSection).findByRole('alert')).toHaveTextContent(
      /décroissant/i,
    );
    expect((await getSettings()).defaultQcmGradingScale).toEqual(
      DEFAULT_QCM_GRADING_SCALE,
    );

    // Sauvegarde valide
    await user.clear(zeroInput);
    await user.type(zeroInput, '1');
    await user.clear(oneInput);
    await user.type(oneInput, '0.6');
    await user.clear(twoInput);
    await user.type(twoInput, '0.3');
    await user.clear(threeInput);
    await user.type(threeInput, '0');
    await user.click(
      within(gradingSection).getByRole('button', { name: /enregistrer/i }),
    );

    await waitFor(async () => {
      const saved = await getSettings();
      expect(saved.defaultQcmGradingScale).toEqual({
        zeroErrors: 1,
        oneError: 0.6,
        twoErrors: 0.3,
        threeOrMore: 0,
      });
    });

    // Réinitialisation aux valeurs par défaut (1 / 0.5 / 0.2 / 0)
    await user.click(
      within(gradingSection).getByRole('button', {
        name: /rétablir les valeurs par défaut/i,
      }),
    );

    await waitFor(async () => {
      const saved = await getSettings();
      expect(saved.defaultQcmGradingScale).toEqual(DEFAULT_QCM_GRADING_SCALE);
    });
    expect(Number((oneInput as HTMLInputElement).value)).toBe(0.5);
    expect(Number((twoInput as HTMLInputElement).value)).toBe(0.2);
  });
});
