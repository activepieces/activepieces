import { chunk, SeekPage } from '@activepieces/core-utils';
import {
  TableV2FieldResponse,
  TableV2Record,
  TableV2SortKey,
} from '@activepieces/shared';
import {
  InfiniteData,
  keepPreviousData,
  QueryKey,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';

import { CellChange } from '@/components/custom/data-grid/lib/data-grid-types';
import { internalErrorToast } from '@/components/ui/sonner';

import { tablesV2Api } from '../api/tables-v2-api';

export const tablesV2Hooks = {
  useTable: ({ tableExternalId }: TableRef) =>
    useQuery({
      queryKey: tablesV2QueryKeys.table({ tableExternalId }),
      queryFn: () => tablesV2Api.get({ tableExternalId }),
      refetchOnMount: 'always',
    }),

  useFields: ({ tableExternalId }: TableRef) =>
    useQuery({
      queryKey: tablesV2QueryKeys.fields({ tableExternalId }),
      queryFn: () => tablesV2Api.listFields({ tableExternalId }),
      refetchOnMount: 'always',
    }),

  useRecordPages: ({ tableExternalId, sort }: RecordsRef) =>
    useInfiniteQuery<
      SeekPage<TableV2Record>,
      Error,
      RecordPages,
      QueryKey,
      string | undefined
    >({
      queryKey: tablesV2QueryKeys.sortedRecords({ tableExternalId, sort }),
      initialPageParam: undefined,
      getNextPageParam: (lastPage) => lastPage.next ?? undefined,
      queryFn: ({ pageParam }) =>
        tablesV2Api.listRecords({
          tableExternalId,
          request: {
            limit: RECORDS_PAGE_SIZE,
            cursor: pageParam,
            sort: sort.length > 0 ? sort : undefined,
          },
        }),
      placeholderData: keepPreviousData,
      refetchOnMount: 'always',
    }),

  useMoveField: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    const fieldsKey = tablesV2QueryKeys.fields({ tableExternalId });
    return useMutation({
      scope: { id: `tables-v2-move-field-${tableExternalId}` },
      mutationFn: ({ field, position }: FieldMove) =>
        tablesV2Api.updateField({
          tableExternalId,
          fieldExternalId: field.externalId,
          request: { type: field.type, position },
        }),
      onMutate: ({ field, position }) => {
        queryClient.setQueryData<TableV2FieldResponse[]>(fieldsKey, (fields) =>
          fields ? reorderFields({ fields, field, position }) : fields,
        );
      },
      onError: () => {
        internalErrorToast();
        queryClient
          .invalidateQueries({ queryKey: fieldsKey })
          .catch(() => undefined);
      },
    });
  },

  useSaveCellChanges: ({ tableExternalId }: TableRef) => {
    const queryClient = useQueryClient();
    const recordsKey = tablesV2QueryKeys.records({ tableExternalId });

    const writeCellValuesToQueryData = ({
      changes,
      pickValue,
    }: {
      changes: CellChange[];
      pickValue: (change: CellChange) => unknown;
    }) =>
      queryClient.setQueriesData<RecordPages>(
        { queryKey: recordsKey },
        (recordPages) =>
          recordPages
            ? applyCellChanges({ recordPages, changes, pickValue })
            : recordPages,
      );

    return useMutation({
      scope: { id: `tables-v2-save-cells-${tableExternalId}` },
      mutationFn: async (changes: CellChange[]) => {
        for (const records of chunk(
          toUpdatedRecords(changes),
          MAX_RECORDS_PER_UPDATE,
        )) {
          await tablesV2Api.updateRecords({
            tableExternalId,
            request: { records },
          });
        }
      },
      onMutate: (changes) => {
        writeCellValuesToQueryData({
          changes,
          pickValue: (change) => change.newValue,
        });
      },
      onError: (_error, changes) => {
        writeCellValuesToQueryData({
          changes,
          pickValue: (change) => change.previousValue,
        });
        internalErrorToast();
      },
    });
  },
};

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

function toUpdatedRecords(changes: CellChange[]): UpdatedRecord[] {
  return [...Map.groupBy(changes, (change) => change.rowId)].map(
    ([id, recordChanges]) => ({
      id,
      fields: Object.fromEntries(
        recordChanges.map((change) => [change.columnId, change.newValue]),
      ),
    }),
  );
}

function applyCellChanges({
  recordPages,
  changes,
  pickValue,
}: {
  recordPages: RecordPages;
  changes: CellChange[];
  pickValue: (change: CellChange) => unknown;
}): RecordPages {
  const changesByRecordId = Map.groupBy(changes, (change) => change.rowId);
  return {
    ...recordPages,
    pages: recordPages.pages.map((page) => ({
      ...page,
      data: page.data.map((record) => {
        const recordChanges = changesByRecordId.get(record.id);
        if (!recordChanges) {
          return record;
        }
        return {
          ...record,
          fields: {
            ...record.fields,
            ...Object.fromEntries(
              recordChanges.map((change) => [
                change.columnId,
                pickValue(change),
              ]),
            ),
          },
        };
      }),
    })),
  };
}

const tablesV2QueryKeys = {
  table: ({ tableExternalId }: TableRef) => ['tables-v2', tableExternalId],
  fields: ({ tableExternalId }: TableRef) => [
    'tables-v2',
    tableExternalId,
    'fields',
  ],
  records: ({ tableExternalId }: TableRef) => [
    'tables-v2',
    tableExternalId,
    'records',
  ],
  sortedRecords: ({ tableExternalId, sort }: RecordsRef) => [
    'tables-v2',
    tableExternalId,
    'records',
    sort,
  ],
};

const RECORDS_PAGE_SIZE = 200;
const MAX_RECORDS_PER_UPDATE = 200;

type TableRef = {
  tableExternalId: string;
};

type RecordsRef = TableRef & {
  sort: TableV2SortKey[];
};

type RecordPages = InfiniteData<SeekPage<TableV2Record>>;

type FieldMove = {
  field: TableV2FieldResponse;
  position: number;
};

type UpdatedRecord = {
  id: string;
  fields: Record<string, unknown>;
};
