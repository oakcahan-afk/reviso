import { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import type { QcmOption } from '../../types';
import { QcmOptionsEditor, type FocusFieldHandler } from './QcmOptionsEditor';

function Harness({
  mode = 'qcm',
  initialOptions,
  onFocusField,
  onOptionsSpy,
}: {
  mode?: 'qcm' | 'qcs';
  initialOptions: QcmOption[];
  onFocusField?: FocusFieldHandler;
  onOptionsSpy?: (options: QcmOption[]) => void;
}) {
  const [options, setOptions] = useState<QcmOption[]>(initialOptions);

  return (
    <QcmOptionsEditor
      mode={mode}
      options={options}
      onChange={(next) => {
        setOptions(next);
        onOptionsSpy?.(next);
      }}
      onFocusField={onFocusField ?? vi.fn()}
    />
  );
}

describe('QcmOptionsEditor', () => {
  test('permet de replier et réouvrir une explication non vide avec un indicateur visuel', async () => {
    const user = userEvent.setup();
    render(
      <Harness
        initialOptions={[
          {
            id: 'A',
            text: 'Option A',
            isCorrect: true,
            explanation: 'Justification détaillée',
          },
          {
            id: 'B',
            text: 'Option B',
            isCorrect: false,
          },
        ]}
      />,
    );

    const toggleA = screen.getByRole('button', {
      name: /explication de la proposition a/i,
    });
    expect(toggleA).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByLabelText(/justification de la proposition a/i),
    ).toHaveValue('Justification détaillée');
    expect(
      screen.queryByTestId('explanation-indicator-A'),
    ).not.toBeInTheDocument();

    await user.click(toggleA);
    expect(toggleA).toHaveAttribute('aria-expanded', 'false');
    expect(
      screen.queryByLabelText(/justification de la proposition a/i),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('explanation-indicator-A')).toBeInTheDocument();

    await user.click(toggleA);
    expect(toggleA).toHaveAttribute('aria-expanded', 'true');
    expect(
      screen.getByLabelText(/justification de la proposition a/i),
    ).toHaveValue('Justification détaillée');
    expect(
      screen.queryByTestId('explanation-indicator-A'),
    ).not.toBeInTheDocument();
  });

  test('conserve l’identité des lignes et la cible de apply après suppression d’une option précédente', async () => {
    const user = userEvent.setup();
    const capturedApplies: Array<(nextValue: string) => void> = [];
    const onFocusField: FocusFieldHandler = (_el, apply) => {
      capturedApplies.push(apply);
    };
    const onOptionsSpy = vi.fn();

    render(
      <Harness
        initialOptions={[
          { id: 'A', text: 'Alpha', isCorrect: false },
          { id: 'B', text: 'Beta', isCorrect: true, explanation: 'Note Beta' },
          { id: 'C', text: 'Gamma', isCorrect: false },
        ]}
        onFocusField={onFocusField}
        onOptionsSpy={onOptionsSpy}
      />,
    );

    // Focalise B (anciennement index 1) et capture son callback apply
    const inputB = screen.getByLabelText(/texte de la proposition b/i);
    await user.click(inputB);
    expect(capturedApplies).toHaveLength(1);
    const applyToBeta = capturedApplies[0];

    // Supprime A (index 0) : Beta devient A et Gamma devient B
    await user.click(
      screen.getByRole('button', { name: /supprimer la proposition a/i }),
    );

    const newInputA = screen.getByLabelText(/texte de la proposition a/i);
    const newInputB = screen.getByLabelText(/texte de la proposition b/i);
    expect(newInputA).toBe(inputB);
    expect(newInputA).toHaveValue('Beta');
    expect(newInputB).toHaveValue('Gamma');
    // L'explication ouverte suit Beta (maintenant A) et non Gamma (maintenant B)
    expect(
      screen.getByLabelText(/justification de la proposition a/i),
    ).toHaveValue('Note Beta');
    expect(
      screen.queryByLabelText(/justification de la proposition b/i),
    ).not.toBeInTheDocument();

    // Appeler applyToBeta doit mettre à jour Beta (devenue A), pas Gamma (devenue B)
    act(() => {
      applyToBeta('Beta $\\ce{H2O}$');
    });

    expect(newInputA).toHaveValue('Beta $\\ce{H2O}$');
    expect(newInputB).toHaveValue('Gamma');
    const latest = onOptionsSpy.mock.calls.at(-1)?.[0] as QcmOption[];
    expect(latest).toEqual([
      {
        id: 'A',
        text: 'Beta $\\ce{H2O}$',
        isCorrect: true,
        explanation: 'Note Beta',
      },
      { id: 'B', text: 'Gamma', isCorrect: false },
    ]);
  });
});
