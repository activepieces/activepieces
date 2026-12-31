import { common } from './index';

const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';
const SEARCH_TEXT_EMPTY =
  'Search Text is empty. Enter the name, text or type to look for.';

export function buildDriveSearchQuery({
  queryTerm,
  operator,
  query,
  parentFolder,
  type,
  includeTrashed = false,
}: {
  queryTerm: string;
  operator: string;
  query: string | undefined;
  parentFolder: string | undefined;
  type: string;
  includeTrashed?: boolean;
}): string {
  const field = allowedValue({
    value: queryTerm,
    allowed: DRIVE_SEARCH_FIELDS,
    kind: 'search field',
  });
  const match = allowedValue({
    value: operator,
    allowed: DRIVE_SEARCH_OPERATORS,
    kind: 'match operator',
  });
  const clauses = [matchClause({ field, match, query })];
  if (parentFolder) {
    clauses.push(
      `'${common.escapeDriveQueryLiteral(parentFolder)}' in parents`
    );
  }
  if (type === 'file') {
    clauses.push(`mimeType!='${FOLDER_MIME_TYPE}'`);
  }
  if (type === 'folder') {
    clauses.push(`mimeType='${FOLDER_MIME_TYPE}'`);
  }
  if (!includeTrashed && field !== 'trashed') {
    clauses.push('trashed = false');
  }
  return clauses.join(' and ');
}

function matchClause({
  field,
  match,
  query,
}: {
  field: DriveSearchField;
  match: DriveSearchOperator;
  query: string | undefined;
}): string {
  const text = query ?? '';
  if (text.trim().length === 0) {
    throw new Error(SEARCH_TEXT_EMPTY);
  }
  if (field !== 'fullText' || match === 'contains') {
    return `${field} ${match} '${common.escapeDriveQueryLiteral(text)}'`;
  }
  if (match !== '=') {
    throw new Error(
      `Google Drive cannot use '${match}' on the text inside a file. Use Contains or Equals.`
    );
  }
  const phrase = text.replace(/"/g, ' ').trim();
  if (phrase.length === 0) {
    throw new Error(SEARCH_TEXT_EMPTY);
  }
  return `fullText contains '"${common.escapeDriveQueryLiteral(phrase)}"'`;
}

function allowedValue<T extends string>({
  value,
  allowed,
  kind,
}: {
  value: string;
  allowed: readonly T[];
  kind: string;
}): T {
  const match = allowed.find((candidate) => candidate === value);
  if (match === undefined) {
    throw new Error(
      `Unsupported ${kind} '${value}'. Use one of: ${allowed.join(', ')}.`
    );
  }
  return match;
}

export const DRIVE_SEARCH_FIELD_CHOICES: readonly DriveSearchFieldChoice[] = [
  'name',
  'fullText',
  'mimeType',
];
export const DRIVE_SEARCH_OPERATOR_CHOICES: readonly DriveSearchOperatorChoice[] =
  ['contains', '='];
export const DRIVE_SEARCH_FIELDS: readonly DriveSearchField[] = [
  ...DRIVE_SEARCH_FIELD_CHOICES,
  'modifiedTime',
  'viewedByMeTime',
  'createdTime',
  'sharedWithMeTime',
  'trashed',
  'starred',
  'sharedWithMe',
  'visibility',
  'shortcutDetails.targetId',
];
export const DRIVE_SEARCH_OPERATORS: readonly DriveSearchOperator[] = [
  ...DRIVE_SEARCH_OPERATOR_CHOICES,
  '!=',
  '<',
  '<=',
  '>',
  '>=',
];

export type DriveSearchFieldChoice = 'name' | 'fullText' | 'mimeType';
export type DriveSearchOperatorChoice = 'contains' | '=';
export type DriveSearchField =
  | DriveSearchFieldChoice
  | 'modifiedTime'
  | 'viewedByMeTime'
  | 'createdTime'
  | 'sharedWithMeTime'
  | 'trashed'
  | 'starred'
  | 'sharedWithMe'
  | 'visibility'
  | 'shortcutDetails.targetId';
export type DriveSearchOperator =
  | DriveSearchOperatorChoice
  | '!='
  | '<'
  | '<='
  | '>'
  | '>=';
