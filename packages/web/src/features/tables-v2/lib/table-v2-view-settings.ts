import { isNil } from '@activepieces/core-utils';
import { TABLE_V2_SORT_LIMITS, TableV2SortKey } from '@activepieces/shared';
import { z } from 'zod';

import { authenticationSession } from '@/lib/authentication-session';
import { safeStorage } from '@/lib/safe-storage';

import { TableV2ViewFilters } from './table-v2-filters';

function readViewSettings({
  tableExternalId,
}: {
  tableExternalId: string;
}): TableV2ViewSettings {
  const viewSettings = TableV2ViewSettings.parse(
    safeStorage.readJson({
      area: 'local',
      key: storageKey({ tableExternalId }),
    }) ?? {},
  );
  return { ...viewSettings, sort: toValidSort({ sort: viewSettings.sort }) };
}

function saveViewSettings({
  tableExternalId,
  viewSettings,
}: {
  tableExternalId: string;
  viewSettings: TableV2ViewSettings;
}): void {
  safeStorage.writeJson({
    area: 'local',
    key: storageKey({ tableExternalId }),
    value: viewSettings,
  });
}

function pickChangedSettings({
  viewSettings,
  changes,
}: {
  viewSettings: TableV2ViewSettings;
  changes: Partial<TableV2ViewSettings>;
}): Partial<TableV2ViewSettings> {
  return {
    ...(changes.sort !== undefined && { sort: viewSettings.sort }),
    ...(changes.filters !== undefined && { filters: viewSettings.filters }),
    ...(changes.hiddenFieldExternalIds !== undefined && {
      hiddenFieldExternalIds: viewSettings.hiddenFieldExternalIds,
    }),
    ...(changes.pinnedFieldExternalIds !== undefined && {
      pinnedFieldExternalIds: viewSettings.pinnedFieldExternalIds,
    }),
    ...(changes.unwrappedFieldExternalIds !== undefined && {
      unwrappedFieldExternalIds: viewSettings.unwrappedFieldExternalIds,
    }),
    ...(changes.fieldWidths !== undefined && {
      fieldWidths: viewSettings.fieldWidths,
    }),
  };
}

function toValidSort({
  sort,
  fieldExternalIds,
}: {
  sort: TableV2SortKey[];
  fieldExternalIds?: string[];
}): TableV2SortKey[] {
  const sortOnFields = isNil(fieldExternalIds)
    ? sort
    : sort.filter((sortKey) =>
        fieldExternalIds.includes(sortKey.fieldExternalId),
      );
  const uniqueSortByFieldExternalId = new Map(
    sortOnFields.map((sortKey) => [sortKey.fieldExternalId, sortKey]),
  );
  return [...uniqueSortByFieldExternalId.values()].slice(
    0,
    TABLE_V2_SORT_LIMITS.maxKeys,
  );
}

function withOneFieldShown({
  hiddenFieldExternalIds,
  fieldExternalIds,
}: {
  hiddenFieldExternalIds: string[];
  fieldExternalIds: string[];
}): string[] {
  const isEveryFieldHidden =
    fieldExternalIds.length > 0 &&
    fieldExternalIds.every((fieldExternalId) =>
      hiddenFieldExternalIds.includes(fieldExternalId),
    );
  return isEveryFieldHidden
    ? hiddenFieldExternalIds.filter(
        (fieldExternalId) => fieldExternalId !== fieldExternalIds[0],
      )
    : hiddenFieldExternalIds;
}

function storageKey({ tableExternalId }: { tableExternalId: string }): string {
  return [
    'tables-v2',
    'view-settings',
    authenticationSession.getProjectId(),
    tableExternalId,
  ].join(':');
}

export const tableV2ViewSettings = {
  readViewSettings,
  saveViewSettings,
  pickChangedSettings,
  toValidSort,
  withOneFieldShown,
};

const PinnedFieldExternalIds = z.object({
  start: z.array(z.string()).catch([]),
  end: z.array(z.string()).catch([]),
});

export type TableV2ViewSettings = z.infer<typeof TableV2ViewSettings>;
export const TableV2ViewSettings = z
  .object({
    sort: z.array(TableV2SortKey).catch([]),
    filters: TableV2ViewFilters.catch({ simple: [], advanced: null }),
    hiddenFieldExternalIds: z.array(z.string()).catch([]),
    pinnedFieldExternalIds: PinnedFieldExternalIds.catch({
      start: [],
      end: [],
    }),
    unwrappedFieldExternalIds: z.array(z.string()).catch([]),
    fieldWidths: z.record(z.string(), z.number()).catch({}),
  })
  .catch({
    sort: [],
    filters: { simple: [], advanced: null },
    hiddenFieldExternalIds: [],
    pinnedFieldExternalIds: { start: [], end: [] },
    unwrappedFieldExternalIds: [],
    fieldWidths: {},
  });
