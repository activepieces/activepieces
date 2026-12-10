import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { X } from 'lucide-react';

import { useBuilderStateContext } from '@/app/builder/builder-hooks';
import { RightSideBarType } from '@/app/builder/types';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuthorization } from '@/hooks/authorization-hooks';

import { FlowVersionsList } from '../flow-versions';
import { RunsList } from '../run-list';

const HistoryPanel = () => {
  const [rightSidebar, setRightSidebar] = useBuilderStateContext((state) => [
    state.rightSidebar,
    state.setRightSidebar,
  ]);
  const canReadRuns = useAuthorization().checkAccess(Permission.READ_RUN);
  const tab =
    rightSidebar === RightSideBarType.RUNS && canReadRuns
      ? RightSideBarType.RUNS
      : RightSideBarType.VERSIONS;

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex min-h-12 items-center gap-2 border-b px-4 py-2">
        <h2 className="text-base font-semibold text-gray-12">
          {t('History')}
        </h2>
        <Tabs
          value={tab}
          onValueChange={(value) =>
            setRightSidebar(
              value === RightSideBarType.RUNS
                ? RightSideBarType.RUNS
                : RightSideBarType.VERSIONS,
            )
          }
          className="ml-2"
        >
          <TabsList size="sm">
            <TabsTrigger size="sm" value={RightSideBarType.VERSIONS}>
              {t('Versions')}
            </TabsTrigger>
            {canReadRuns && (
              <TabsTrigger size="sm" value={RightSideBarType.RUNS}>
                {t('Runs')}
              </TabsTrigger>
            )}
          </TabsList>
        </Tabs>
        <Button
          variant="ghost"
          size="icon-sm"
          className="ml-auto"
          onClick={() => setRightSidebar(RightSideBarType.NONE)}
          aria-label={t('Close')}
        >
          <X className="size-4" />
        </Button>
      </div>
      <div className="flex min-h-0 grow flex-col">
        {tab === RightSideBarType.RUNS ? <RunsList /> : <FlowVersionsList />}
      </div>
    </div>
  );
};

HistoryPanel.displayName = 'HistoryPanel';
export { HistoryPanel };
