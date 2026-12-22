import { describe, expect, test } from 'vitest';
import { CardError } from '../engine/cardValidation';
import type { Card } from '../types';
import { db } from './database';
import { deleteTagGlobally, listAllTags, renameOrMergeTag } from './tags';

const NOW = '2026-01-10T10:00:00.000Z';

function makeCard(id: string, tags: string[]): Card {
  return {
    id,
    chapterId: 'ch1',
    subchapterId: null,
    type: 'flashcard',
    seenInClass: true,
    tags,
    front: `Q ${id}`,
    back: `R ${id}`,
    createdAt: NOW,
    updatedAt: NOW,
  };
}

describe('src/db/tags', () => {
  test('listAllTags compte et trie les tags par fréquence décroissante', async () => {
    await db.cards.bulkPut([
      makeCard('c1', ['Chimie', 'Annale 2025']),
      makeCard('c2', ['chimie', 'Mécanisme']),
      makeCard('c3', ['Chimie', 'Zéro']),
      makeCard('c4', ['Mécanisme']),
    ]);

    const tags = await listAllTags();
    expect(tags).toEqual([
      { tag: 'Chimie', count: 3 },
      { tag: 'Mécanisme', count: 2 },
      { tag: 'Annale 2025', count: 1 },
      { tag: 'Zéro', count: 1 },
    ]);
  });

  test('renameOrMergeTag renomme, fusionne sans doublon (insensible à la casse) et rejette les tags réservés ou vides', async () => {
    await db.cards.bulkPut([
      makeCard('c1', ['Ancien', 'Autre']),
      makeCard('c2', ['ancien', 'Cible']),
      makeCard('c3', ['Cible']),
      makeCard('c4', ['SansRapport']),
    ]);

    await expect(renameOrMergeTag('', 'Nouveau')).rejects.toBeInstanceOf(
      CardError,
    );
    await expect(renameOrMergeTag('Ancien', '   ')).rejects.toBeInstanceOf(
      CardError,
    );
    await expect(
      renameOrMergeTag('Ancien', 'Points faibles'),
    ).rejects.toBeInstanceOf(CardError);
    await expect(renameOrMergeTag('Ancien', 'sangsue')).rejects.toBeInstanceOf(
      CardError,
    );

    // Fusion de "Ancien" vers "Cible" qui existe déjà
    const mergeRes = await renameOrMergeTag('Ancien', 'Cible');
    expect(mergeRes).toEqual({ updatedCards: 2, merged: true });
    expect((await db.cards.get('c1'))?.tags).toEqual(['Cible', 'Autre']);
    expect((await db.cards.get('c2'))?.tags).toEqual(['Cible']);
    expect((await db.cards.get('c3'))?.tags).toEqual(['Cible']);
    expect((await db.cards.get('c4'))?.tags).toEqual(['SansRapport']);

    // Renommage simple vers un tag inexistant
    const renameRes = await renameOrMergeTag('cible', 'Annales');
    expect(renameRes).toEqual({ updatedCards: 3, merged: false });
    expect((await db.cards.get('c1'))?.tags).toEqual(['Annales', 'Autre']);
    expect((await db.cards.get('c2'))?.tags).toEqual(['Annales']);
    expect((await db.cards.get('c3'))?.tags).toEqual(['Annales']);
  });

  test('deleteTagGlobally retire un tag (insensible à la casse) et retourne le nombre de cartes modifiées', async () => {
    await db.cards.bulkPut([
      makeCard('c1', ['Obsolète', 'Gardé']),
      makeCard('c2', ['obsolète']),
      makeCard('c3', ['Gardé']),
    ]);

    const updatedCount = await deleteTagGlobally('OBSOLÈTE');
    expect(updatedCount).toBe(2);
    expect((await db.cards.get('c1'))?.tags).toEqual(['Gardé']);
    expect((await db.cards.get('c2'))?.tags).toEqual([]);
    expect((await db.cards.get('c3'))?.tags).toEqual(['Gardé']);
  });

  test('renameOrMergeTag et deleteTagGlobally marquent les cartes officielles locallyModified=true sans toucher les cartes personnelles', async () => {
    await db.cards.bulkPut([
      {
        ...makeCard('official-rename', ['Ancien', 'Commun']),
        isOfficial: true,
        sourceDeckId: 'deck-officiel',
        locallyModified: false,
      },
      {
        ...makeCard('official-delete', ['ÀSupprimer', 'Commun']),
        sourceDeckId: 'deck-officiel',
        locallyModified: false,
      },
      makeCard('personal-card', ['Ancien', 'ÀSupprimer']),
    ]);

    await renameOrMergeTag('Ancien', 'Renommé');

    const officialAfterRename = await db.cards.get('official-rename');
    expect(officialAfterRename?.tags).toEqual(['Renommé', 'Commun']);
    expect(officialAfterRename?.locallyModified).toBe(true);

    const personalAfterRename = await db.cards.get('personal-card');
    expect(personalAfterRename?.tags).toEqual(['Renommé', 'ÀSupprimer']);
    expect(personalAfterRename && 'locallyModified' in personalAfterRename).toBe(false);

    // Une carte officielle non touchée par le renommage garde locallyModified=false
    expect((await db.cards.get('official-delete'))?.locallyModified).toBe(false);

    await deleteTagGlobally('ÀSupprimer');

    const officialAfterDelete = await db.cards.get('official-delete');
    expect(officialAfterDelete?.tags).toEqual(['Commun']);
    expect(officialAfterDelete?.locallyModified).toBe(true);

    const personalAfterDelete = await db.cards.get('personal-card');
    expect(personalAfterDelete?.tags).toEqual(['Renommé']);
    expect(personalAfterDelete && 'locallyModified' in personalAfterDelete).toBe(false);
  });
});
