import Papa from 'papaparse';
import { newId, nowIso } from '../lib/ids';
import type { Card, CardType, QcmOption } from '../types';
import {
  CardError,
  validateAndNormalizeCardPayload,
  type CardPayload,
} from './cardValidation';
import { sanitizeImportedTags } from './deckSchema';

export type CsvTargetField =
  | 'ignore'
  | 'type'
  | 'front'
  | 'back'
  | 'clozeText'
  | 'hint'
  | 'explanation'
  | 'tags'
  | 'optionA'
  | 'optionB'
  | 'optionC'
  | 'optionD'
  | 'optionE'
  | 'correctOptions';

export interface CsvParseResult {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: string;
  parseErrors: string[];
}

export interface CsvBuildResult {
  validCards: Card[];
  rowErrors: Array<{ rowNumber: number; message: string }>;
  warnings: string[];
}

export const CSV_TEMPLATE_CONTENT = [
  'type;front;back;clozeText;optionA;optionB;optionC;optionD;optionE;correctOptions;hint;explanation;tags',
  'flashcard;"Quelle est la constante d\'acidité $K_a$ de l\'eau à $25\\,^\\circ\\mathrm{C}$ ?";"$\\mathrm{p}K_a = 14$ pour $\\ce{H2O / HO-}$";;;;;;;;"Penser au produit ionique $K_e = 10^{-14}$";"À $25\\,^\\circ\\mathrm{C}$, $\\ce{2 H2O <=> H3O+ + HO-}$ avec $K_e = 10^{-14}$.";Chimie|Acides-Bases',
  'cloze;;;"Lors d\'une réaction acido-basique, l\'acide {{cède}} un proton $\\ce{H+}$ tandis que la base {{capte}} un proton.";;;;;;;"Définition de Brønsted";"Un couple acide/base vérifie $\\ce{AH <=> A- + H+}$.";Chimie|Définition',
  'qcm;"Parmi les espèces suivantes, lesquelles sont des acides forts dans l\'eau ?";;;$\\ce{HCl}$;$\\ce{CH3COOH}$;$\\ce{HNO3}$;$\\ce{NH4+}$;;A,C;"Un acide fort se dissocie totalement dans l\'eau";"$\\ce{HCl}$ et $\\ce{HNO3}$ ont un $\\mathrm{p}K_a < 0$ et sont totalement dissociés.";Annale 2025|QCM',
  'qcs;"Quel est le $\\mathrm{pH}$ d\'une solution aqueuse de $\\ce{HCl}$ à $10^{-2}\\ \\mathrm{mol\\cdot L^{-1}}$ ?";;;1;2;7;12;;B;"Acide fort : $\\mathrm{pH} = -\\log(C)$";"$-\\log(10^{-2}) = 2$.";Calcul|pH',
].join('\n');

const HEADER_ALIASES: Array<{ aliases: string[]; target: CsvTargetField }> = [
  {
    aliases: ['type', 'format', 'card type', 'type de carte'],
    target: 'type',
  },
  {
    aliases: ['front', 'recto', 'question', 'enonce'],
    target: 'front',
  },
  {
    aliases: ['back', 'verso', 'reponse', 'answer', 'solution'],
    target: 'back',
  },
  {
    aliases: ['cloze', 'clozetext', 'cloze text', 'texte a trous', 'trous'],
    target: 'clozeText',
  },
  {
    aliases: ['hint', 'indice'],
    target: 'hint',
  },
  {
    aliases: ['explanation', 'explication', 'correction', 'mnemotechnique'],
    target: 'explanation',
  },
  {
    aliases: ['tags', 'tag', 'etiquettes', 'etiquette'],
    target: 'tags',
  },
  {
    aliases: ['option a', 'optiona', 'prop a', 'proposition a', 'choix a', 'a'],
    target: 'optionA',
  },
  {
    aliases: ['option b', 'optionb', 'prop b', 'proposition b', 'choix b', 'b'],
    target: 'optionB',
  },
  {
    aliases: ['option c', 'optionc', 'prop c', 'proposition c', 'choix c', 'c'],
    target: 'optionC',
  },
  {
    aliases: ['option d', 'optiond', 'prop d', 'proposition d', 'choix d', 'd'],
    target: 'optionD',
  },
  {
    aliases: ['option e', 'optione', 'prop e', 'proposition e', 'choix e', 'e'],
    target: 'optionE',
  },
  {
    aliases: [
      'correctoptions',
      'correct options',
      'correct',
      'bonnes reponses',
      'bonne reponse',
      'reponses correctes',
      'reponse correcte',
      'reponses',
    ],
    target: 'correctOptions',
  },
];

const OPTION_LETTERS: Array<{
  letter: 'A' | 'B' | 'C' | 'D' | 'E';
  field: 'optionA' | 'optionB' | 'optionC' | 'optionD' | 'optionE';
}> = [
  { letter: 'A', field: 'optionA' },
  { letter: 'B', field: 'optionB' },
  { letter: 'C', field: 'optionC' },
  { letter: 'D', field: 'optionD' },
  { letter: 'E', field: 'optionE' },
];

function stripAccentsAndLower(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Parse un texte CSV (Excel/Numbers FR `;`, `,` ou `\t`) après retrait du BOM UTF-8.
 */
export function parseCsvText(rawText: string): CsvParseResult {
  const clean = rawText.replace(/^\uFEFF/, '');
  if (clean.trim().length === 0) {
    return {
      headers: [],
      rows: [],
      delimiter: ',',
      parseErrors: [],
    };
  }

  const parsed = Papa.parse<Record<string, unknown>>(clean, {
    header: true,
    skipEmptyLines: 'greedy',
    delimitersToGuess: [',', ';', '\t'],
    transformHeader: (header) => header.replace(/^\uFEFF/, '').trim(),
  });

  const headers = (parsed.meta.fields ?? [])
    .map((h) => h.trim())
    .filter((h) => h.length > 0);

  const rows: Record<string, string>[] = parsed.data.map((rawRow) => {
    const normalized: Record<string, string> = {};
    for (const header of headers) {
      const value = rawRow[header];
      normalized[header] =
        typeof value === 'string'
          ? value
          : value === null || value === undefined
            ? ''
            : String(value);
    }
    return normalized;
  });

  const parseErrors = parsed.errors.map((err) => {
    const lineLabel = typeof err.row === 'number' ? `Ligne ${err.row + 2} : ` : '';
    return `${lineLabel}${err.message}`;
  });

  return {
    headers,
    rows,
    delimiter: parsed.meta.delimiter || ',',
    parseErrors,
  };
}

/**
 * Suggère un mappage automatique des en-têtes CSV (FR/EN, insensible à la casse et aux accents).
 */
export function suggestCsvMapping(
  headers: string[],
): Record<string, CsvTargetField> {
  const mapping: Record<string, CsvTargetField> = {};
  const assignedTargets = new Set<CsvTargetField>();

  for (const header of headers) {
    const normalized = stripAccentsAndLower(header);
    let matched: CsvTargetField = 'ignore';

    for (const rule of HEADER_ALIASES) {
      if (rule.aliases.includes(normalized) && !assignedTargets.has(rule.target)) {
        matched = rule.target;
        assignedTargets.add(rule.target);
        break;
      }
    }

    mapping[header] = matched;
  }

  return mapping;
}

function parseCardType(rawValue: string): CardType {
  const normalized = stripAccentsAndLower(rawValue);
  if (normalized.length === 0) return 'flashcard';
  if (
    normalized === 'flashcard' ||
    normalized === 'recto verso' ||
    normalized === 'carte'
  ) {
    return 'flashcard';
  }
  if (
    normalized === 'cloze' ||
    normalized === 'texte a trous' ||
    normalized === 'trous'
  ) {
    return 'cloze';
  }
  if (normalized === 'qcm') return 'qcm';
  if (normalized === 'qcs') return 'qcs';

  throw new CardError(
    `Format non pris en charge en import CSV : « ${rawValue.trim()} » (attendu : flashcard, cloze, qcm ou qcs).`,
  );
}

function parseCorrectOptionLetters(rawValue: string): Set<string> {
  const upper = rawValue.trim().toUpperCase();
  if (upper.length === 0) return new Set();

  const letters = new Set<string>();
  const tokens = upper.split(/[,;\s|/]+/).filter((t) => t.length > 0);
  for (const token of tokens) {
    if (/^[A-E]+$/.test(token)) {
      for (const char of token) {
        letters.add(char);
      }
    } else {
      throw new CardError(
        `Colonne bonnes réponses invalide : « ${token} » (lettres A à E attendues).`,
      );
    }
  }
  return letters;
}

function parseTagsCell(rawTags: string, delimiter?: string): string[] {
  const trimmed = rawTags.trim();
  if (trimmed.length === 0) return [];
  const separatorPattern = delimiter === ',' ? /[|;]/ : /[|,]/;
  return trimmed.split(separatorPattern).map((tag) => tag.trim());
}

/**
 * Construit et valide des cartes Reviso ligne par ligne à partir d'un CSV mappé,
 * en isolant les erreurs par numéro de ligne (2-indexed avec en-tête en ligne 1).
 */
export function buildCardsFromCsvRows(params: {
  rows: Record<string, string>[];
  mapping: Record<string, CsvTargetField>;
  chapterId: string;
  subchapterId?: string | null;
  delimiter?: string;
}): CsvBuildResult {
  const validCards: Card[] = [];
  const rowErrors: Array<{ rowNumber: number; message: string }> = [];
  const warnings: string[] = [];
  let strippedReservedTotal = 0;
  const timestamp = nowIso();

  for (let i = 0; i < params.rows.length; i += 1) {
    const row = params.rows[i];
    const rowNumber = i + 2;

    const fields: Partial<Record<CsvTargetField, string>> = {};
    for (const [header, target] of Object.entries(params.mapping)) {
      if (target === 'ignore') continue;
      const cell = (row[header] ?? '').trim();
      if (cell.length > 0 || fields[target] === undefined) {
        fields[target] = cell;
      }
    }

    try {
      const type = parseCardType(fields.type ?? '');
      const rawTags = parseTagsCell(fields.tags ?? '', params.delimiter);
      const { tags, strippedReservedCount } = sanitizeImportedTags(rawTags);
      strippedReservedTotal += strippedReservedCount;

      const draft: CardPayload = {
        chapterId: params.chapterId,
        subchapterId: params.subchapterId ?? null,
        type,
        seenInClass: true,
        tags,
        hint: fields.hint,
        explanation: fields.explanation,
      };

      if (type === 'flashcard') {
        draft.front = fields.front;
        draft.back = fields.back;
      } else if (type === 'cloze') {
        draft.clozeText = fields.clozeText;
      } else if (type === 'qcm' || type === 'qcs') {
        draft.front = fields.front;
        const correctLetters = parseCorrectOptionLetters(
          fields.correctOptions ?? '',
        );

        const options: QcmOption[] = [];
        const presentLetters = new Set<string>();
        for (const { letter, field } of OPTION_LETTERS) {
          const text = (fields[field] ?? '').trim();
          if (text.length === 0) continue;
          presentLetters.add(letter);
          options.push({
            id: letter,
            text,
            isCorrect: correctLetters.has(letter),
          });
        }

        for (const letter of correctLetters) {
          if (!presentLetters.has(letter)) {
            throw new CardError(
              `La bonne réponse « ${letter} » correspond à une proposition vide.`,
            );
          }
        }

        draft.options = options;
      }

      const normalized = validateAndNormalizeCardPayload(draft);
      validCards.push({
        ...normalized,
        id: newId(),
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    } catch (err) {
      const message =
        err instanceof Error ? err.message : 'Ligne CSV invalide.';
      rowErrors.push({ rowNumber, message });
    }
  }

  if (strippedReservedTotal > 0) {
    warnings.push(
      `${strippedReservedTotal} tag(s) réservé(s) (« Points faibles ») retiré(s) automatiquement à l'import.`,
    );
  }

  return {
    validCards,
    rowErrors,
    warnings,
  };
}
