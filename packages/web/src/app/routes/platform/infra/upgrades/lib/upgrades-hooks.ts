import {
  omit,
  UpgradeNoteStatus,
  UpgradeReport,
  UpgradeReportItem,
} from '@activepieces/shared';
import {
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { t } from 'i18next';
import { toast } from 'sonner';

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
        const previous = queryClient.getQueriesData<UpgradeReport>({
          queryKey: upgradesKeys.all,
        });
        queryClient.setQueriesData<UpgradeReport>(
          { queryKey: upgradesKeys.all },
          (report) => report && withNoteStatus({ report, noteId, status }),
        );
        return { previous };
      },
      onError: (_error, _variables, context) => {
        context?.previous.forEach(([queryKey, data]) =>
          queryClient.setQueryData<UpgradeReport>(queryKey, data),
        );
        toast.error(t('Could not save this note'));
      },
      onSettled: () =>
        queryClient.invalidateQueries({ queryKey: upgradesKeys.all }),
    });
  },
};

function withNoteStatus({
  report,
  noteId,
  status,
}: {
  report: UpgradeReport;
  noteId: string;
  status: UpgradeNoteStatus | null;
}): UpgradeReport {
  return {
    ...report,
    items: report.items.map((item) =>
      item.noteId === noteId ? itemWithStatus({ item, status }) : item,
    ),
  };
}

function itemWithStatus({
  item,
  status,
}: {
  item: UpgradeReportItem;
  status: UpgradeNoteStatus | null;
}): UpgradeReportItem {
  if (status === null) {
    return omit(item, ['noteStatus']);
  }
  return {
    ...item,
    noteStatus: {
      noteId: item.noteId,
      status,
      note: null,
      matchCountAtChange: item.findings.length,
      statusChangedBy: null,
      statusChangedAt: new Date().toISOString(),
    },
  };
}
