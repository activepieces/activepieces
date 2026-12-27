import {
  ColorName,
  FieldType,
  isNil,
  TableV2FieldResponse,
  TableV2SortKey,
  UpdateTableV2FieldRequest,
} from '@activepieces/shared';
import { z } from 'zod';

import { OptionNameChanges } from './table-v2-filters';

const SortedView = z.object({ sort: z.array(TableV2SortKey) });

function reorderFields({
  fields,
  field,
  position,
}: FieldMove & { fields: TableV2FieldResponse[] }): TableV2FieldResponse[] {
  const others = fields.filter((candidate) => candidate.id !== field.id);
  return [...others.slice(0, position), field, ...others.slice(position)].map(
    (candidate, index) => ({ ...candidate, position: index }),
  );
}

function isStaticDropdownFieldRequest(
  fieldUpdate: FieldUpdate,
): fieldUpdate is StaticDropdownFieldUpdate {
  const { field, request } = fieldUpdate;
  return (
    field.type === FieldType.STATIC_DROPDOWN &&
    request.type === FieldType.STATIC_DROPDOWN &&
    !isNil(request.settings?.options)
  );
}

function reordersOptions(fieldUpdate: FieldUpdate): boolean {
  if (!isStaticDropdownFieldRequest(fieldUpdate)) {
    return false;
  }
  const { field, request } = fieldUpdate;
  const keptIds = new Set(
    request.settings.options.flatMap((option) =>
      isNil(option.id) ? [] : [option.id],
    ),
  );
  const orderBefore = field.options
    .map((option) => option.id)
    .filter((id) => keptIds.has(id));
  const orderAfter = request.settings.options.flatMap((option) =>
    isNil(option.id) || !orderBefore.includes(option.id) ? [] : [option.id],
  );
  return orderBefore.some((id, index) => orderAfter[index] !== id);
}

function isSortedBy({ queryKey, fieldExternalId }: IsSortedByParams): boolean {
  const view = SortedView.safeParse(queryKey[3]);
  return (
    view.success &&
    view.data.sort.some(
      (sortKey) => sortKey.fieldExternalId === fieldExternalId,
    )
  );
}

function didOptionsGetAddedDeletedOrRenamed(fieldUpdate: FieldUpdate): boolean {
  if (!isStaticDropdownFieldRequest(fieldUpdate)) {
    return false;
  }
  const { field, request } = fieldUpdate;
  const currentNameById = new Map(
    field.options.map((option) => [option.id, option.value]),
  );
  return (
    request.settings.options.length !== field.options.length ||
    request.settings.options.some(
      (option) =>
        isNil(option.id) || currentNameById.get(option.id) !== option.value,
    )
  );
}

function findRenamedOrDeletedOptionNames(
  fieldUpdate: FieldUpdate,
): OptionNameChanges | null {
  if (!isStaticDropdownFieldRequest(fieldUpdate)) {
    return null;
  }
  const { field, request } = fieldUpdate;
  const requestOptionsNamesByIdMap = new Map(
    request.settings.options.flatMap((option) =>
      isNil(option.id) ? [] : [[option.id, option.value]],
    ),
  );
  const renamedOptionNames = new Map(
    field.options.flatMap((option) => {
      const requestName = requestOptionsNamesByIdMap.get(option.id);
      return isNil(requestName) || requestName === option.value
        ? []
        : [[option.value, requestName]];
    }),
  );
  const deletedOptionNames = new Set(
    field.options
      .filter((option) => !requestOptionsNamesByIdMap.has(option.id))
      .map((option) => option.value),
  );
  if (renamedOptionNames.size === 0 && deletedOptionNames.size === 0) {
    return null;
  }
  return {
    fieldExternalId: field.externalId,
    renamedOptionNames,
    deletedOptionNames,
  };
}

function applyFieldUpdateRequest(
  fieldUpdate: FieldUpdate,
): TableV2FieldResponse {
  const nameAndDescription = {
    ...(isNil(fieldUpdate.request.name)
      ? {}
      : { name: fieldUpdate.request.name }),
    ...(fieldUpdate.request.description === undefined
      ? {}
      : { description: fieldUpdate.request.description }),
  };
  if (!isStaticDropdownFieldRequest(fieldUpdate)) {
    return { ...fieldUpdate.field, ...nameAndDescription };
  }
  const { field, request } = fieldUpdate;
  const currentColorById = new Map(
    field.options.map((option) => [option.id, option.color]),
  );
  return {
    ...field,
    ...nameAndDescription,
    options: request.settings.options.flatMap((option) =>
      isNil(option.id)
        ? []
        : [
            {
              id: option.id,
              value: option.value,
              color:
                option.color === undefined
                  ? currentColorById.get(option.id) ?? null
                  : option.color,
            },
          ],
    ),
  };
}

function buildUndoFieldUpdateRequest({
  field,
  request,
}: FieldUpdate): UpdateTableV2FieldRequest {
  const name = isNil(request.name) ? {} : { name: field.name };
  const description =
    request.description === undefined
      ? {}
      : { description: field.description ?? null };
  switch (field.type) {
    case FieldType.STATIC_DROPDOWN: {
      const settings =
        request.type === FieldType.STATIC_DROPDOWN &&
        !isNil(request.settings?.options)
          ? { settings: { options: field.options } }
          : {};
      return { type: field.type, ...name, ...description, ...settings };
    }
    case FieldType.TEXT:
    case FieldType.NUMBER:
    case FieldType.DATE:
    case FieldType.DATETIME:
      return { type: field.type, ...name, ...description };
  }
}

export const tableV2FieldUpdates = {
  reorderFields,
  reordersOptions,
  isSortedBy,
  didOptionsGetAddedDeletedOrRenamed,
  findRenamedOrDeletedOptionNames,
  applyFieldUpdateRequest,
  buildUndoFieldUpdateRequest,
};

export type OptionDraft = {
  id: string;
  value: string;
  color?: ColorName | null;
};

export type FieldUpdate = {
  field: TableV2FieldResponse;
  request: UpdateTableV2FieldRequest;
};

export type FieldMove = {
  field: TableV2FieldResponse;
  position: number;
};

type StaticDropdownFieldUpdate = {
  field: Extract<TableV2FieldResponse, { type: FieldType.STATIC_DROPDOWN }>;
  request: StaticDropdownFieldUpdateRequest & {
    settings: {
      options: NonNullable<
        NonNullable<StaticDropdownFieldUpdateRequest['settings']>['options']
      >;
    };
  };
};

type StaticDropdownFieldUpdateRequest = Extract<
  UpdateTableV2FieldRequest,
  { type: FieldType.STATIC_DROPDOWN }
>;

type IsSortedByParams = {
  queryKey: readonly unknown[];
  fieldExternalId: string;
};
