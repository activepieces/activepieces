import { FlowRun, RunEnvironment, isNil } from '@activepieces/shared';
import { useQuery } from '@tanstack/react-query';
import { t } from 'i18next';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { flowRunsApi } from '@/features/flow-runs';
import { authenticationSession } from '@/lib/authentication-session';

function cursorAt(run: FlowRun, direction: 'next' | 'prev') {
  const position = btoa(JSON.stringify({ created: run.created, id: run.id }));
  return btoa(`${direction}_${position}`);
}

const useRunNeighbours = ({
  run,
  active,
}: {
  run: FlowRun;
  active: boolean;
}) => {
  const projectId = authenticationSession.getProjectId()!;
  const enabled =
    active &&
    run.environment === RunEnvironment.PRODUCTION && !isNil(run.created);
  const { data } = useQuery({
    queryKey: ['run-neighbours', run.id],
    enabled,
    staleTime: 30 * 1000,
    queryFn: async () => {
      const query = { projectId, flowId: [run.flowId], limit: 2 };
      const [older, newer] = await Promise.all([
        flowRunsApi.list({ ...query, cursor: cursorAt(run, 'next') }),
        flowRunsApi.list({ ...query, cursor: cursorAt(run, 'prev') }),
      ]);
      const olderRun = older.data.find((r) => r.id !== run.id) ?? null;
      const newerRun =
        newer.data.filter((r) => r.id !== run.id).at(-1) ?? null;
      return { olderRun, newerRun };
    },
  });
  const navigate = useNavigate();
  const go = (target: FlowRun | null | undefined) => {
    if (target) {
      navigate(
        authenticationSession.appendProjectRoutePrefix(`/runs/${target.id}`),
      );
    }
  };
  return {
    enabled,
    newerRun: data?.newerRun ?? null,
    olderRun: data?.olderRun ?? null,
    go,
  };
};

const RunNavButtons = ({ neighbours }: { neighbours: RunNeighbours }) => {
  if (!neighbours.enabled) {
    return null;
  }
  return (
    <div
      role="group"
      aria-label={t('Runs')}
      className="flex items-center gap-1 text-sm text-gray-11"
    >
      <span className="pl-1">{t('Run')}</span>
      <NavButton
        label={t('Newer run')}
        disabled={isNil(neighbours.newerRun)}
        onClick={() => neighbours.go(neighbours.newerRun)}
      >
        <ChevronLeft className="size-4" />
      </NavButton>
      <NavButton
        label={t('Older run')}
        disabled={isNil(neighbours.olderRun)}
        onClick={() => neighbours.go(neighbours.olderRun)}
      >
        <ChevronRight className="size-4" />
      </NavButton>
    </div>
  );
};

const NavButton = ({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) => (
  <Tooltip>
    <TooltipTrigger asChild>
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={label}
        aria-disabled={disabled}
        className="aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        onClick={() => {
          if (!disabled) {
            onClick();
          }
        }}
      >
        {children}
      </Button>
    </TooltipTrigger>
    <TooltipContent side="bottom">{label}</TooltipContent>
  </Tooltip>
);

const RunNavMenuItems = ({ neighbours }: { neighbours: RunNeighbours }) => {
  if (!neighbours.enabled) {
    return null;
  }
  return (
    <>
      <DropdownMenuItem
        disabled={isNil(neighbours.newerRun)}
        onSelect={() => neighbours.go(neighbours.newerRun)}
      >
        <ChevronLeft className="size-4" />
        {t('Newer run')}
      </DropdownMenuItem>
      <DropdownMenuItem
        disabled={isNil(neighbours.olderRun)}
        onSelect={() => neighbours.go(neighbours.olderRun)}
      >
        <ChevronRight className="size-4" />
        {t('Older run')}
      </DropdownMenuItem>
    </>
  );
};

export { RunNavButtons, RunNavMenuItems, useRunNeighbours };
export type RunNeighbours = ReturnType<typeof useRunNeighbours>;
