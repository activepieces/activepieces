import { McpServerType } from '@activepieces/shared';
import { t } from 'i18next';
import { Navigate, useParams } from 'react-router-dom';

import { pageWidth } from '@/app/components/project-layout/page-width';
import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { piecesHooks } from '@/features/pieces/hooks/pieces-hooks';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

import { ConnectTab } from './connect/connect-tab';
import { GrantsTab } from './grants/grants-tab';
import { useMcpNav } from './mcp-nav';
import { useMcpServerUrl } from './mcp-server-url';
import { ToolsTab } from './tools/tools-tab';

export default function McpServerPage() {
  const { serverUrl, isReachableFromInternet } = useMcpServerUrl({
    serverType: McpServerType.PLATFORM,
  });
  const nav = useMcpNav();
  const { tab } = useParams();
  piecesHooks.usePrefetchPieces({ skipProjectFilter: true });

  if (tab !== undefined && tab !== nav.tab) {
    return <Navigate to={`/projects/${nav.projectId}/mcp-server`} replace />;
  }

  return (
    <div className="flex min-h-full w-full flex-col">
      <ProjectPageHeader title={t('AI clients')} width="band" />
      <Tabs
        value={nav.tab}
        onValueChange={nav.showTab}
        className={cn('pb-2', pageWidth.band, DASHBOARD_CONTENT_PADDING_X)}
      >
        <TabsList>
          <TabsTrigger value="connect">{t('Connect')}</TabsTrigger>
          <TabsTrigger value="tools">{t('Tools')}</TabsTrigger>
          <TabsTrigger value="connections">{t('AI clients')}</TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="w-full">
        {nav.tab === 'tools' ? (
          <ToolsTab
            key={nav.projectId}
            projectId={nav.projectId}
            segment={nav.segment}
            onSelectSegment={nav.selectSegment}
          />
        ) : nav.tab === 'connections' ? (
          <GrantsTab projectId={nav.projectId} />
        ) : (
          <ConnectTab
            serverUrl={serverUrl}
            isReachableFromInternet={isReachableFromInternet}
          />
        )}
      </div>
    </div>
  );
}
