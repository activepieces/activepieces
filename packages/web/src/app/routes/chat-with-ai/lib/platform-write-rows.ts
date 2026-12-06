import { isObject } from '@activepieces/core-utils';
import { t } from 'i18next';

import { platformWriteRoutes } from './platform-write-routes';

const HIDDEN_KEYS = new Set(['auth', 'config']);
const MAX_DEPTH = 3;
const ITEM_LABEL_KEYS = ['modelId', 'title', 'name', 'builtinTab', 'id'];

function ownerLabels(): Record<string, string> {
  return { 'piece-sets': t('Piece set'), projects: t('Project') };
}

function labels(): Record<string, string> {
  return {
    name: t('Name'),
    displayName: t('Name'),
    primaryColor: t('Primary color'),
    themeColors: t('Theme colors'),
    pinnedPieces: t('Pinned pieces'),
    pieceSelectorConfig: t('Piece selector'),
    autoCreatePersonalProjects: t('Personal projects'),
    isProductTelemetryEnabled: t('Product telemetry'),
    isInfraSetupTelemetryEnabled: t('Infrastructure telemetry'),
    maxBarrierSignals: t('Max barrier signals'),
    aiSpecificModelsVisible: t('Show AI-specific models'),
    defaultChatModel: t('Default chat model'),
    maxConcurrentJobs: t('Concurrent jobs'),
    icon: t('Icon'),
    releasesEnabled: t('Releases'),
    notifyFlowOwnerOnFailure: t('Notify owner on failure'),
    plan: t('Plan'),
    modelScope: t('Model scope'),
    modelIds: t('Models'),
    emoji: t('Emoji'),
    description: t('Description'),
    entries: t('Models'),
    thinkingBudget: t('Thinking budget'),
    isDefault: t('Default tier'),
    isFast: t('Fast tier'),
    tierIds: t('Tiers'),
    replacedBy: t('Moves users to'),
    enabled: t('Enabled'),
    key: t('Key'),
    pieces: t('Pieces'),
    piecesFilterType: t('Piece filter'),
    actions: t('Actions'),
    triggers: t('Triggers'),
    requiredActions: t('Required actions'),
    projectIds: t('Projects'),
    projects: t('Projects'),
    workerGroupId: t('Worker group'),
    flows: t('Flows'),
    from: t('From'),
    to: t('To'),
    scope: t('Scope'),
  };
}

const plain = (text: string) => text.replace(/[\p{Cc}\p{Cf}]/gu, '');

function labelOf(names: Record<string, string>, key: string): string {
  return Object.hasOwn(names, key) ? names[key] : key;
}

function show(value: unknown, depth: number): string {
  if (value === true) return t('On');
  if (value === false) return t('Off');
  if (value === null || value === undefined) return t('None');
  if (Array.isArray(value)) return list(value, depth);
  if (isObject(value)) {
    return depth >= MAX_DEPTH ? JSON.stringify(value) : pairs(value, depth);
  }
  return plain(String(value));
}

function item(value: unknown, depth: number): string {
  const label = isObject(value)
    ? ITEM_LABEL_KEYS.map((key) => value[key]).find(
        (found) => typeof found === 'string',
      )
    : undefined;
  if (typeof label !== 'string' || !isObject(value)) return show(value, depth);
  const kinds: Record<string, string> = {
    CUSTOM: t('Custom'),
    BUILTIN: t('Built-in'),
  };
  const kind = String(value['kind']);
  const details = [
    Object.hasOwn(kinds, kind) ? kinds[kind] : null,
    typeof value['builtinTab'] === 'string' && value['builtinTab'] !== label
      ? value['builtinTab']
      : null,
    typeof value['icon'] === 'string' ? `${t('Icon')}: ${value['icon']}` : null,
    value['hidden'] === true ? t('Hidden') : null,
    typeof value['configId'] === 'string' ? value['configId'] : null,
    typeof value['id'] === 'string' && value['id'] !== label
      ? value['id']
      : null,
    Array.isArray(value['pieceNames']) && value['pieceNames'].length > 0
      ? list(value['pieceNames'], depth + 1)
      : null,
    Array.isArray(value['sections']) && value['sections'].length > 0
      ? `${t('Sections')}: ${list(value['sections'], depth + 1)}`
      : null,
  ].filter((detail) => detail !== null);
  return details.length > 0 ? `${label} (${details.join(', ')})` : label;
}

function list(items: unknown[], depth: number): string {
  if (items.length === 0) return t('None');
  return items.map((entry) => item(entry, depth + 1)).join(', ');
}

function pairs(value: Record<string, unknown>, depth: number): string {
  const names = labels();
  const text = Object.entries(value)
    .filter(([, entry]) => entry !== undefined)
    .map(([key, entry]) => {
      const shown = show(entry, depth + 1);
      return `${labelOf(names, key)}: ${
        isObject(entry) && depth + 1 < MAX_DEPTH ? `(${shown})` : shown
      }`;
    })
    .join(', ');
  return text === '' ? t('None') : text;
}

function valueOf(key: string, value: unknown): unknown {
  if (value === null && key === 'maxConcurrentJobs') return t('Unlimited');
  if (typeof value === 'string') return plain(value);
  return typeof value === 'number' ? value : show(value, 0);
}

function entriesOf(source: unknown): Array<[string, unknown]> {
  return isObject(source)
    ? Object.entries(source).filter(
        ([key, value]) => value !== undefined && !HIDDEN_KEYS.has(key),
      )
    : [];
}

function of(input: unknown): Array<[string, unknown]> {
  if (!isObject(input)) return [];
  const route = platformWriteRoutes.match(input);
  const names = labels();
  const owners = ownerLabels();
  const identity: Array<[string, unknown]> = route.matched
    ? route.targets.map(({ owner, id }) => [
        route.targets.length > 1 ? owners[owner] ?? t('Target') : t('Target'),
        id,
      ])
    : [
        [t('Method'), input['method']],
        [t('Path'), input['path']],
      ];
  return [
    ...identity,
    ...[...entriesOf(input['body']), ...entriesOf(input['query'])].map(
      ([key, value]): [string, unknown] => [
        labelOf(names, key),
        valueOf(key, value),
      ],
    ),
  ];
}

export const platformWriteRows = { of };
