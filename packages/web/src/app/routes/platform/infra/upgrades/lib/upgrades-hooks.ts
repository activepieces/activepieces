import {
  isNil,
  omit,
  upgradeBuiltInItemId,
  UpgradeItemStatus,
  UpgradeItemStatusRecord,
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
  useSetItemStatus: () => {
    const queryClient = useQueryClient();
    return useMutation({
      mutationFn: ({
        itemId,
        status,
      }: {
        itemId: string;
        status: UpgradeItemStatus | null;
      }) => upgradesApi.setItemStatus({ itemId, request: { status } }),
      onMutate: async ({ itemId, status }) => {
        await queryClient.cancelQueries({ queryKey: upgradesKeys.all });
        const previous = queryClient
          .getQueriesData<UpgradeReport>({ queryKey: upgradesKeys.all })
          .flatMap(([, report]) =>
            (report?.items ?? []).filter((item) =>
              statusAppliesTo({ report, item, itemId }),
            ),
          )
          .find((item) => !isNil(item.itemStatus))?.itemStatus;
        setItemStatus({
          queryClient,
          itemId,
          itemStatus: isNil(status)
            ? undefined
            : optimisticRecord({ itemId, status }),
        });
        return { previous };
      },
      onError: (_error, { itemId }, context) => {
        setItemStatus({ queryClient, itemId, itemStatus: context?.previous });
        toast.error(t('Could not save this status'));
      },
      onSettled: () =>
        queryClient.invalidateQueries({ queryKey: upgradesKeys.all }),
    });
  },
};

function setItemStatus({
  queryClient,
  itemId,
  itemStatus,
}: {
  queryClient: QueryClient;
  itemId: string;
  itemStatus: UpgradeItemStatusRecord | undefined;
}): void {
  queryClient.setQueriesData<UpgradeReport>(
    { queryKey: upgradesKeys.all },
    (report) =>
      report && {
        ...report,
        items: report.items.map((item) =>
          !statusAppliesTo({ report, item, itemId })
            ? item
            : isNil(itemStatus)
            ? omit(item, ['itemStatus'])
            : { ...item, itemStatus },
        ),
      },
  );
}

function statusAppliesTo({
  report,
  item,
  itemId,
}: {
  report: UpgradeReport | undefined;
  item: UpgradeReportItem;
  itemId: string;
}): boolean {
  if (item.itemId === itemId) {
    return true;
  }
  return (
    !isNil(report) &&
    itemId ===
      upgradeBuiltInItemId.databaseChanges({ target: report.target }) &&
    upgradeBuiltInItemId.isMigrations({ itemId: item.itemId })
  );
}

function optimisticRecord({
  itemId,
  status,
}: {
  itemId: string;
  status: UpgradeItemStatus;
}): UpgradeItemStatusRecord {
  return {
    itemId,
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
