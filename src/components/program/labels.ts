import type { DeletionImpact } from '../../db/hierarchy';
import type { NodeType } from '../../types';

export const NODE_TYPE_LABEL: Record<NodeType, string> = {
  year: 'Année',
  semester: 'Semestre',
  subject: 'Matière',
  chapter: 'Chapitre',
  subchapter: 'Sous-chapitre',
};

export const NODE_TYPE_PLURAL: Record<NodeType, string> = {
  year: 'années',
  semester: 'semestres',
  subject: 'matières',
  chapter: 'chapitres',
  subchapter: 'sous-chapitres',
};

export const SUBJECT_COLORS: string[] = [
  '#3B82F6',
  '#10B981',
  '#8B5CF6',
  '#F59E0B',
  '#EF4444',
  '#06B6D4',
  '#6366F1',
  '#64748B',
];

const NODE_TYPE_ORDER: NodeType[] = [
  'year',
  'semester',
  'subject',
  'chapter',
  'subchapter',
];

const NODE_TYPE_SINGULAR_LOWER: Record<NodeType, string> = {
  year: 'année',
  semester: 'semestre',
  subject: 'matière',
  chapter: 'chapitre',
  subchapter: 'sous-chapitre',
};

function pluralize(count: number, singular: string, plural: string): string {
  return `${count} ${count > 1 ? plural : singular}`;
}

export function formatDeletionImpact(
  name: string,
  impact: DeletionImpact,
): string {
  const parts: string[] = [];

  for (const type of NODE_TYPE_ORDER) {
    const count = impact.descendants[type];
    if (count > 0) {
      parts.push(
        pluralize(count, NODE_TYPE_SINGULAR_LOWER[type], NODE_TYPE_PLURAL[type]),
      );
    }
  }

  if (impact.cards > 0) {
    parts.push(pluralize(impact.cards, 'carte', 'cartes'));
  }
  if (impact.studySheets > 0) {
    parts.push(
      pluralize(impact.studySheets, 'fiche de synthèse', 'fiches de synthèse'),
    );
  }
  if (impact.questions > 0) {
    parts.push(pluralize(impact.questions, 'question', 'questions'));
  }

  if (parts.length === 0) {
    return `Supprimer « ${name} » définitivement ?`;
  }

  return `Supprimer « ${name} » ? ${parts.join(', ')} seront supprimés définitivement.`;
}

export function formatChildCount(childType: NodeType, count: number): string {
  switch (childType) {
    case 'subchapter':
      return `${count} sous-ch.`;
    case 'chapter':
      return `${count} ch.`;
    case 'subject':
      return `${count} mat.`;
    case 'semester':
      return `${count} sem.`;
    case 'year':
      return pluralize(count, 'année', 'années');
  }
}

const MS_PER_DAY = 86_400_000;
const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
});

export function formatExamDate(isoDate: string, today: Date = new Date()): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!match) return isoDate;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const target = new Date(year, month - 1, day);
  if (Number.isNaN(target.getTime())) return isoDate;

  const startOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const diffDays = Math.round(
    (target.getTime() - startOfToday.getTime()) / MS_PER_DAY,
  );

  if (diffDays >= 0) {
    return `J-${diffDays}`;
  }
  return SHORT_DATE_FORMATTER.format(target);
}
