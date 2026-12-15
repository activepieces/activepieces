import {
  isNil,
  omit,
  upgradeBuiltInNoteId,
  UpgradeNoteStatus,
  UpgradeNoteStatusRecord,
  UpgradeReport,
  UpgradeReportItem,
} from '@activepieces/shared';
import {
  QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

import { upgradeBannerKeys } from '@/features/platform-admin';

import { upgradesApi } from './upgrades-api';

export const upgradesKeys = {
  all: ['upgrades-report'] as const,
};

export const upgradesQueries = {
  useReport: ({
    target,
    enabled,
  }: {
    target: string | undefined;
    enabled: boolean;
  }) =>
    useQuery({
      queryKey: [...upgradesKeys.all, target ?? null],
      queryFn: () => upgradesApi.getReport({ target }),
      enabled,
      placeholderData: (previous) => previous,
    }),
};

export const upgradesMutations = {
  useRefreshReport: ({ target }: { target: string | undefined }) => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: async ({
        previous,
      }: {
        previous: UpgradeReport;
      }): Promise<RefreshResult> => {
        const report = await upgradesApi.refreshReport({ target });
        return {
          report,
          tooSoon:
            report.checkedAt === previous.checkedAt &&
            report.feedFreshness.fetchedAt === previous.feedFreshness.fetchedAt,
        };
      },
      onSuccess: ({ report }) => {
        queryClient.setQueryData([...upgradesKeys.all, target ?? null], report);
        return Promise.all([
          queryClient.invalidateQueries({
            queryKey: upgradesKeys.all,
            predicate: (query) => query.queryKey[1] !== (target ?? null),
          }),
          queryClient.invalidateQueries({ queryKey: upgradeBannerKeys.all }),
        ]);
      },
    });
  },
  useSetNoteStatus: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({
        noteId,
        status,
      }: {
        noteId: string;
        status: UpgradeNoteStatus | null;
      }) => upgradesApi.setNoteStatus({ noteId, request: { status } }),
      onMutate: async ({ noteId, status }) => {
        await queryClient.cancelQueries({ queryKey: upgradesKeys.all });
        const previous = queryClient
          .getQueriesData<UpgradeReport>({ queryKey: upgradesKeys.all })
          .flatMap(([, report]) =>
            (report?.items ?? []).filter((item) =>
              statusAppliesTo({ report, item, noteId }),
            ),
          )
          .find((item) => !isNil(item.noteStatus))?.noteStatus;
        setNoteStatus({
          queryClient,
          noteId,
          noteStatus: isNil(status)
            ? undefined
            : optimisticRecord({ noteId, status }),
        });
        return { previous };
      },
      onError: (_error, { noteId }, context) => {
        setNoteStatus({ queryClient, noteId, noteStatus: context?.previous });
        toast.error(t('Could not save this note'));
      },
      onSettled: () =>
        queryClient.invalidateQueries({ queryKey: upgradesKeys.all }),
    });
  },
};

function setNoteStatus({
  queryClient,
  noteId,
  noteStatus,
}: {
  queryClient: QueryClient;
  noteId: string;
  noteStatus: UpgradeNoteStatusRecord | undefined;
}): void {
  queryClient.setQueriesData<UpgradeReport>(
    { queryKey: upgradesKeys.all },
    (report) =>
      report && {
        ...report,
        items: report.items.map((item) =>
          !statusAppliesTo({ report, item, noteId })
            ? item
            : isNil(noteStatus)
            ? omit(item, ['noteStatus'])
            : { ...item, noteStatus },
        ),
      },
  );
}

function statusAppliesTo({
  report,
  item,
  noteId,
}: {
  report: UpgradeReport | undefined;
  item: UpgradeReportItem;
  noteId: string;
}): boolean {
  if (item.noteId === noteId) {
    return true;
  }
  return (
    !isNil(report) &&
    noteId ===
      upgradeBuiltInNoteId.databaseChanges({ target: report.target }) &&
    upgradeBuiltInNoteId.isMigrations({ noteId: item.noteId })
  );
}

function optimisticRecord({
  noteId,
  status,
}: {
  noteId: string;
  status: UpgradeNoteStatus;
}): UpgradeNoteStatusRecord {
  return {
    noteId,
    status,
    note: null,
    matchCountAtChange: 0,
    statusChangedBy: null,
    statusChangedAt: new Date().toISOString(),
  };
}

type RefreshResult = {
  report: UpgradeReport;
  tooSoon: boolean;
};
