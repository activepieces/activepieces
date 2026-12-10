import { isNil, tryCatchSync } from '@activepieces/core-utils';
import { TABLE_V2_SORT_LIMITS, TableV2SortKey } from '@activepieces/shared';
import { z } from 'zod';

import { ApStorage } from '@/lib/ap-browser-storage';
import { authenticationSession } from '@/lib/authentication-session';

import { TableV2ViewFilters } from './table-v2-filters';

function readViewSettings({
  tableExternalId,
}: {
  tableExternalId: string;
}): TableV2ViewSettings {
  const { data } = tryCatchSync(() =>
    JSON.parse(
      ApStorage.getInstance().getItem(storageKey({ tableExternalId })) ??
        'null',
    ),
  );
  const viewSettings = TableV2ViewSettings.parse(data ?? {});
  return { ...viewSettings, sort: toValidSort({ sort: viewSettings.sort }) };
}

function saveViewSettings({
  tableExternalId,
  viewSettings,
}: {
  tableExternalId: string;
  viewSettings: TableV2ViewSettings;
}): void {
  tryCatchSync(() =>
    ApStorage.getInstance().setItem(
      storageKey({ tableExternalId }),
      JSON.stringify(viewSettings),
    ),
  );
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
    ...(changes.hiddenFieldIds !== undefined && {
      hiddenFieldIds: viewSettings.hiddenFieldIds,
    }),
    ...(changes.pinnedFieldIds !== undefined && {
      pinnedFieldIds: viewSettings.pinnedFieldIds,
    }),
    ...(changes.unwrappedFieldIds !== undefined && {
      unwrappedFieldIds: viewSettings.unwrappedFieldIds,
    }),
    ...(changes.fieldWidths !== undefined && {
      fieldWidths: viewSettings.fieldWidths,
    }),
  };
}

function toValidSort({
  sort,
  fieldIds,
}: {
  sort: TableV2SortKey[];
  fieldIds?: string[];
}): TableV2SortKey[] {
  const sortOnFields = isNil(fieldIds)
    ? sort
    : sort.filter((sortKey) => fieldIds.includes(sortKey.fieldExternalId));
  const uniqueSortByFieldId = new Map(
    sortOnFields.map((sortKey) => [sortKey.fieldExternalId, sortKey]),
  );
  return [...uniqueSortByFieldId.values()].slice(
    0,
    TABLE_V2_SORT_LIMITS.maxKeys,
  );
}

function withOneFieldShown({
  hiddenFieldIds,
  fieldIds,
}: {
  hiddenFieldIds: string[];
  fieldIds: string[];
}): string[] {
  const isEveryFieldHidden =
    fieldIds.length > 0 &&
    fieldIds.every((fieldId) => hiddenFieldIds.includes(fieldId));
  return isEveryFieldHidden
    ? hiddenFieldIds.filter((fieldId) => fieldId !== fieldIds[0])
    : hiddenFieldIds;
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

const PinnedFieldIds = z.object({
  start: z.array(z.string()).catch([]),
  end: z.array(z.string()).catch([]),
});

export type TableV2ViewSettings = z.infer<typeof TableV2ViewSettings>;
export const TableV2ViewSettings = z
  .object({
    sort: z.array(TableV2SortKey).catch([]),
    filters: TableV2ViewFilters.catch({ simple: [], advanced: null }),
    hiddenFieldIds: z.array(z.string()).catch([]),
    pinnedFieldIds: PinnedFieldIds.catch({ start: [], end: [] }),
    unwrappedFieldIds: z.array(z.string()).catch([]),
    fieldWidths: z.record(z.string(), z.number()).catch({}),
  })
  .catch({
    sort: [],
    filters: { simple: [], advanced: null },
    hiddenFieldIds: [],
    pinnedFieldIds: { start: [], end: [] },
    unwrappedFieldIds: [],
    fieldWidths: {},
  });
