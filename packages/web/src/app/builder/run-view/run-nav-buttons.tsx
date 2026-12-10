import { FlowRun, RunEnvironment, isNil } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { flowRunsApi } from '@/features/flow-runs';
import { authenticationSession } from '@/lib/authentication-session';

export const RunNavButtons = ({ run }: { run: FlowRun }) => {
  const navigate = useNavigate();
  const projectId = authenticationSession.getProjectId()!;
  const enabled =
    run.environment === RunEnvironment.PRODUCTION && !isNil(run.created);
  const { data: neighbours } = useQuery({
    queryKey: ['run-neighbours', run.id],
    enabled,
    staleTime: 30 * 1000,
    queryFn: async () => {
      const [older, newer] = await Promise.all([
        flowRunsApi.list({
          projectId,
          flowId: [run.flowId],
          createdBefore: run.created,
          limit: 3,
        }),
        flowRunsApi.list({
          projectId,
          flowId: [run.flowId],
          createdAfter: run.created,
          limit: 100,
        }),
      ]);
      const olderRun = older.data.find((r) => r.id !== run.id) ?? null;
      const newerRuns = newer.data.filter((r) => r.id !== run.id);
      const newerRun = newerRuns[newerRuns.length - 1] ?? null;
      return { olderRun, newerRun };
    },
  });
  if (!enabled) {
    return null;
  }
  const go = (target: FlowRun | null | undefined) => {
    if (target) {
      navigate(
        authenticationSession.appendProjectRoutePrefix(`/runs/${target.id}`),
      );
    }
  };
  return (
    <div className="flex items-center">
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('Newer run')}
              disabled={isNil(neighbours?.newerRun)}
              onClick={() => go(neighbours?.newerRun)}
            >
              <ChevronLeft className="size-4" />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom">{t('Newer run')}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <span className="inline-flex">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('Older run')}
              disabled={isNil(neighbours?.olderRun)}
              onClick={() => go(neighbours?.olderRun)}
            >
              <ChevronRight className="size-4" />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent side="bottom">{t('Older run')}</TooltipContent>
      </Tooltip>
    </div>
  );
};
