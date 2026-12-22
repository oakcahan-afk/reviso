import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test, vi } from 'vitest';
import { Modal } from './Modal';

function getBackdrop(dialog: HTMLElement): HTMLElement {
  const backdrop = dialog.parentElement;
  if (!backdrop) {
    throw new Error('Backdrop introuvable autour du dialogue.');
  }
  return backdrop;
}

describe('Modal', () => {
  test('applique la taille par défaut md et supporte lg / xl avec défilement', () => {
    const { rerender } = render(
      <Modal open onClose={() => {}} title="Taille">
        <p>Contenu</p>
      </Modal>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Taille' });
    expect(dialog).toHaveClass('max-w-md', 'max-h-[90dvh]', 'flex', 'flex-col');

    rerender(
      <Modal open size="lg" onClose={() => {}} title="Taille">
        <p>Contenu</p>
      </Modal>,
    );
    expect(dialog).toHaveClass('max-w-2xl');

    rerender(
      <Modal open size="xl" onClose={() => {}} title="Taille">
        <p>Contenu</p>
      </Modal>,
    );
    expect(dialog).toHaveClass('max-w-5xl');
  });

  test("ne ferme pas au clic fond si pointerdown a commencé à l'intérieur du dialogue", () => {
    const onClose = vi.fn();
    render(
      <Modal open onClose={onClose} title="Sélection texte">
        <p>Texte intérieur</p>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Sélection texte' });
    const backdrop = getBackdrop(dialog);
    const innerText = screen.getByText('Texte intérieur');

    fireEvent.pointerDown(innerText);
    fireEvent.click(backdrop);
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test("piège le focus clavier Tab / Shift+Tab à l'intérieur du dialogue", async () => {
    const user = userEvent.setup();
    render(
      <div>
        <button type="button">Hors modale</button>
        <Modal open onClose={() => {}} title="Piège focus">
          <input aria-label="Champ 1" type="text" />
          <button type="button" disabled>
            Désactivé
          </button>
          <button type="button">Action finale</button>
        </Modal>
      </div>,
    );

    const closeBtn = screen.getByRole('button', { name: 'Fermer' });
    const input = screen.getByLabelText('Champ 1');
    const finalBtn = screen.getByRole('button', { name: 'Action finale' });

    // Le premier champ focusable reçoit le focus à l'ouverture
    expect(input).toHaveFocus();

    await user.tab();
    expect(finalBtn).toHaveFocus();

    // Boucle vers le premier élément focusable (bouton Fermer)
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Shift+Tab depuis le premier élément boucle vers le dernier
    await user.tab({ shift: true });
    expect(finalBtn).toHaveFocus();

    await user.tab({ shift: true });
    expect(input).toHaveFocus();
  });

  test('ignore les éléments focusables dans un ancêtre display: none lors du piège Tab / Shift+Tab', async () => {
    const user = userEvent.setup();
    render(
      <Modal open onClose={() => {}} title="Ancêtre masqué">
        <button type="button">Premier visible</button>
        <button type="button">Dernier visible</button>
        <div style={{ display: 'none' }}>
          <button type="button">Bouton masqué</button>
        </div>
        <div style={{ visibility: 'hidden' }}>
          <button type="button">Bouton invisible</button>
        </div>
      </Modal>,
    );

    const closeBtn = screen.getByRole('button', { name: 'Fermer' });
    const firstVisible = screen.getByRole('button', { name: 'Premier visible' });
    const lastVisible = screen.getByRole('button', { name: 'Dernier visible' });

    closeBtn.focus();
    expect(closeBtn).toHaveFocus();

    await user.tab();
    expect(firstVisible).toHaveFocus();

    await user.tab();
    expect(lastVisible).toHaveFocus();

    // Tab depuis le dernier visible boucle vers Fermer (jamais le bouton masqué)
    await user.tab();
    expect(closeBtn).toHaveFocus();

    // Shift+Tab depuis Fermer boucle vers le dernier visible (jamais le bouton masqué)
    await user.tab({ shift: true });
    expect(lastVisible).toHaveFocus();
  });

  test('closeDisabled bloque Échap, le bouton Fermer et le clic fond', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      <Modal open closeDisabled onClose={onClose} title="Enregistrement">
        <p>Sauvegarde en cours…</p>
      </Modal>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Enregistrement' });
    const closeBtn = screen.getByRole('button', { name: 'Fermer' });
    const backdrop = getBackdrop(dialog);

    expect(closeBtn).toBeDisabled();

    await user.keyboard('{Escape}');
    fireEvent.pointerDown(backdrop);
    fireEvent.click(backdrop);
    await user.click(closeBtn);

    expect(onClose).not.toHaveBeenCalled();
  });
});
