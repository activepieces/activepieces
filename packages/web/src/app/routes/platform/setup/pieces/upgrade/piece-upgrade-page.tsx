import { t } from 'i18next';
import { Loader2 } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';

import {
  AdminPage,
  AdminPageHeader,
  adminPageResources,
  adminSurface,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { piecesHooks } from '@/features/pieces';

import { PastUpgradesTab } from './past-upgrades-tab';
import { pieceUpgradeRunUtils } from './piece-upgrade-run-utils';
import { UpgradeTab } from './upgrade-tab';

export const PieceUpgradePage = () => {
  const { pieceName = '' } = useParams<{ pieceName: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: PageTab =
    searchParams.get('tab') === 'history' ? 'history' : 'upgrade';
  const { pieceModel, isLoading, isError, refetch } = piecesHooks.usePiece({
    name: pieceName,
  });
  const back = { label: t('Pieces'), to: '/platform/pieces' };

  if (isError) {
    return (
      <AdminPage fill>
        <AdminPageHeader back={back} title={null} />
        <DataFetchErrorState
          entity={t('piece')}
          onRetry={refetch}
          className={adminSurface.card}
        />
      </AdminPage>
    );
  }

  if (isLoading || !pieceModel) {
    return (
      <div className="flex items-center justify-center flex-1">
        <Loader2 className="size-6 animate-spin text-gray-11" />
      </div>
    );
  }

  const showRun = (runId: string) =>
    navigate(pieceUpgradeRunUtils.runPagePath({ pieceName, runId }));

  return (
    <AdminPage fill>
      <AdminPageHeader
        back={back}
        title={t('Upgrade {name}', { name: pieceModel.displayName })}
        description={t(
          'Move the flows that use this piece to a newer version. Published flows are republished, drafts keep their changes.',
        )}
        resources={adminPageResources.pieces}
      />
      <Tabs
        value={tab}
        onValueChange={(value) =>
          setSearchParams(value === 'history' ? { tab: 'history' } : {})
        }
        className="flex min-h-0 w-full flex-1 flex-col gap-6"
      >
        <TabsList
          variant="outline"
          className="w-full shrink-0 justify-start border-b border-gray-6"
        >
          <TabsTrigger variant="outline" value="upgrade">
            {t('Upgrade')}
          </TabsTrigger>
          <TabsTrigger variant="outline" value="history">
            {t('Past Upgrades')}
          </TabsTrigger>
        </TabsList>
        <TabsContent
          value="upgrade"
          className="mt-0 flex min-h-0 flex-1 flex-col gap-4 data-[state=inactive]:hidden"
        >
          <UpgradeTab
            pieceName={pieceName}
            latestVersion={pieceModel.version}
            onStarted={showRun}
          />
        </TabsContent>
        <TabsContent
          value="history"
          className="mt-0 flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden"
        >
          <PastUpgradesTab pieceName={pieceName} />
        </TabsContent>
      </Tabs>
    </AdminPage>
  );
};

type PageTab = 'upgrade' | 'history';
