import { Permission } from '@activepieces/core-utils';
import { t } from 'i18next';
import { ReactNode } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import { ProjectPageHeader } from '@/app/components/project-layout/project-page-header';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { cn, DASHBOARD_CONTENT_PADDING_X } from '@/lib/utils';

export function ConnectionsPageTop({
  view,
  actions,
  note,
}: {
  view: ConnectionsView;
  actions?: ReactNode;
  note?: ReactNode;
}) {
  const { checkAccess } = useAuthorization();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const showSwitch =
    checkAccess(Permission.READ_APP_CONNECTION) &&
    checkAccess(Permission.READ_VARIABLE);
  return (
    <>
      <ProjectPageHeader title={t('Connections')} actions={actions} />
      {showSwitch && (
        <div
          className={cn(
            'flex flex-wrap items-center gap-x-4 gap-y-2 pb-2',
            DASHBOARD_CONTENT_PADDING_X,
          )}
        >
          <Tabs
            value={view}
            onValueChange={(next) =>
              navigate(
                next === 'variables'
                  ? `${pathname}?${VIEW_PARAM}=variables`
                  : pathname,
              )
            }
          >
            <TabsList>
              <TabsTrigger value="connections">{t('Connections')}</TabsTrigger>
              <TabsTrigger value="variables">{t('Variables')}</TabsTrigger>
            </TabsList>
          </Tabs>
          <p className="text-sm text-gray-11">
            {t(
              'Use a connection to sign in to an app. Use a variable for a value many flows share.',
            )}
          </p>
        </div>
      )}
      {note && (
        <div className={cn('pb-2', DASHBOARD_CONTENT_PADDING_X)}>{note}</div>
      )}
    </>
  );
}

export function useConnectionsView(): ConnectionsView {
  const [searchParams] = useSearchParams();
  const { checkAccess } = useAuthorization();
  const wantsVariables = searchParams.get(VIEW_PARAM) === 'variables';
  if (!checkAccess(Permission.READ_APP_CONNECTION)) {
    return 'variables';
  }
  return wantsVariables && checkAccess(Permission.READ_VARIABLE)
    ? 'variables'
    : 'connections';
}

const VIEW_PARAM = 'view';

type ConnectionsView = 'connections' | 'variables';
