import { t } from 'i18next';

import { useBuilderStateContext } from '@/app/builder/builder-hooks';
import { CardList, CardListItemSkeleton } from '@/components/custom/card-list';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { flowHooks } from '@/features/flows';

import { FlowVersionDetailsCard } from './flow-versions-card';

const FlowVersionsList = () => {
  const [flow, selectedFlowVersion] = useBuilderStateContext((state) => [
    state.flow,
    state.flowVersion,
  ]);

  const {
    data: flowVersionPage,
    isLoading,
    isError,
    refetch,
  } = flowHooks.useListFlowVersions(flow.id);

  return (
    <div className="h-full w-full flex flex-col">
      <CardList>
        {isLoading && <CardListItemSkeleton numberOfCards={10} />}
        {isError && (
          <DataFetchErrorState
            entity={t('versions')}
            onRetry={() => refetch()}
          />
        )}
        {flowVersionPage?.data.map((flowVersion, index) => (
          <FlowVersionDetailsCard
            selected={flowVersion.id === selectedFlowVersion?.id}
            publishedVersionId={flow.publishedVersionId}
            createdBy={flow.createdBy}
            flowVersion={flowVersion}
            flowVersionNumber={flowVersionPage.data.length - index}
            key={flowVersion.id}
          />
        ))}
      </CardList>
    </div>
  );
};

FlowVersionsList.displayName = 'FlowVersionsList';

export { FlowVersionsList };
