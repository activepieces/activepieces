import { t } from 'i18next';
import { Info } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { LIMIT_QUERY_PARAM } from '@/components/custom/data-table';
import { Button } from '@/components/ui/button';
import { authenticationSession } from '@/lib/authentication-session';

import { RUN_IDS_QUERY_PARAM } from './bulk-runs-filter';

export const RetriedRunsSnackbar = ({
  retriedRunsIds,
  clearRetriedRuns,
}: {
  retriedRunsIds: string[];
  clearRetriedRuns: () => void;
}) => {
  const [, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  if (retriedRunsIds.length === 0) {
    return null;
  }
  return (
    <div className="fixed bottom-5 p-4 left-1/2 transform -translate-x-1/2  w-[480px]  animate-slide-in-from-bottom  bg-gray-1 shadow-lg border rounded-xl z-9999">
      <div className="flex items-center justify-between animate-fade">
        <div className="flex items-center gap-2">
          <Info className="size-5" />
          {t('runsRetriedNote', {
            runsCount: retriedRunsIds.length,
          })}
        </div>

        <Button
          variant={'outline'}
          size="sm"
          onClick={() => {
            navigate(authenticationSession.appendProjectRoutePrefix(`/runs`));
            setSearchParams({
              [RUN_IDS_QUERY_PARAM]: retriedRunsIds,
              [LIMIT_QUERY_PARAM]: retriedRunsIds.length.toString(),
            });
            clearRetriedRuns();
          }}
        >
          {t('View')}
        </Button>
      </div>
    </div>
  );
};
