import { describe, expect, test } from 'vitest';
import {
  NODE_TYPE_LABEL,
  NODE_TYPE_PLURAL,
  SUBJECT_COLORS,
  formatChildCount,
  formatDeletionImpact,
  formatExamDate,
} from './labels';

describe('labels', () => {
  test('NODE_TYPE_LABEL et NODE_TYPE_PLURAL couvrent les 5 niveaux', () => {
    expect(NODE_TYPE_LABEL).toEqual({
      year: 'Année',
      semester: 'Semestre',
      subject: 'Matière',
      chapter: 'Chapitre',
      subchapter: 'Sous-chapitre',
    });
    expect(NODE_TYPE_PLURAL).toEqual({
      year: 'années',
      semester: 'semestres',
      subject: 'matières',
      chapter: 'chapitres',
      subchapter: 'sous-chapitres',
    });
  });

  test('SUBJECT_COLORS contient 8 teintes hexadécimales', () => {
    expect(SUBJECT_COLORS).toHaveLength(8);
    for (const color of SUBJECT_COLORS) {
      expect(color).toMatch(/^#[0-9A-Fa-f]{6}$/);
    }
  });

  test('formatDeletionImpact pluriels et singuliers', () => {
    expect(
      formatDeletionImpact('Biochimie', {
        descendants: {
          year: 0,
          semester: 0,
          subject: 0,
          chapter: 4,
          subchapter: 12,
        },
        cards: 87,
        studySheets: 0,
        questions: 0,
      }),
    ).toBe(
      'Supprimer « Biochimie » ? 4 chapitres, 12 sous-chapitres, 87 cartes seront supprimés définitivement.',
    );
    expect(
      formatDeletionImpact('S3', {
        descendants: {
          year: 0,
          semester: 0,
          subject: 1,
          chapter: 1,
          subchapter: 0,
        },
        cards: 1,
        studySheets: 1,
        questions: 2,
      }),
    ).toBe(
      'Supprimer « S3 » ? 1 matière, 1 chapitre, 1 carte, 1 fiche de synthèse, 2 questions seront supprimés définitivement.',
    );
    expect(
      formatDeletionImpact('Vide', {
        descendants: {
          year: 0,
          semester: 0,
          subject: 0,
          chapter: 0,
          subchapter: 0,
        },
        cards: 0,
        studySheets: 0,
        questions: 0,
      }),
    ).toBe('Supprimer « Vide » définitivement ?');
  });

  test('formatChildCount abrège proprement les niveaux', () => {
    expect(formatChildCount('subchapter', 3)).toBe('3 sous-ch.');
    expect(formatChildCount('chapter', 2)).toBe('2 ch.');
    expect(formatChildCount('subject', 4)).toBe('4 mat.');
    expect(formatChildCount('semester', 2)).toBe('2 sem.');
  });

  test('formatExamDate formate J-XX pour une date future et date courte pour une date passée', () => {
    const today = new Date(2026, 11, 20);
    expect(formatExamDate('2026-12-25', today)).toBe('J-5');
    expect(formatExamDate('2026-12-20', today)).toBe('J-0');
    expect(formatExamDate('2026-10-14', today)).toMatch(/14\s+oct/i);
  });
});
