import { isNil } from '@activepieces/core-utils';
import { t } from 'i18next';
import { Globe } from 'lucide-react';
import { useState } from 'react';

import { AdminSection, adminSurface } from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { Button } from '@/components/ui/button';
import { BrowserConnectDialog } from '@/features/browser/components/browser-connect-dialog';
import { browserQueries } from '@/features/browser/hooks/browser-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

export function BrowserAutomationSection() {
  const { platform } = platformHooks.useCurrentPlatform();
  if (!platform.plan.agentsEnabled) return null;
  return (
    <AdminSection title={t('Browser automation')}>
      <BrowserAutomationCard />
    </AdminSection>
  );
}

function BrowserAutomationCard() {
  const websiteName = flagsHooks.useWebsiteBranding().websiteName;
  const [open, setOpen] = useState(false);
  const { data, isError, refetch } = browserQueries.useConnection({
    scope: 'platform',
    enabled: true,
  });

  if (isError) {
    return (
      <DataFetchErrorState
        entity={t('browser automation')}
        onRetry={() => refetch()}
      />
    );
  }

  const connection = data?.connection ?? null;

  return (
    <div className={cn(adminSurface.card, 'flex flex-col lg:max-w-[50%]')}>
      <div className="flex items-start gap-3 p-5">
        <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-swatch-8-surface text-swatch-8-ink">
          <Globe className="size-4" />
        </div>
        <div className="flex min-w-0 flex-1 flex-wrap items-start gap-3">
          <div className="flex min-w-0 flex-1 basis-40 flex-col gap-1">
            <p className="truncate text-sm font-semibold text-gray-12">
              {t('Browser automation')}
            </p>
            <p className="text-sm text-gray-11">
              {t(
                'Let {websiteName} agents browse the web with a cloud browser. Members without their own browser connection use this one.',
                { websiteName },
              )}
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setOpen(true)}
            data-testid="browser-automation-setup"
          >
            {isNil(connection) ? t('Set up') : t('Change')}
          </Button>
        </div>
      </div>
      <div className="mt-auto flex min-h-11 items-center gap-2 border-t px-5 py-2.5 text-xs text-gray-11">
        {isNil(connection) ? (
          <span>{t('Not connected')}</span>
        ) : (
          <>
            <span
              aria-hidden
              className="size-1.5 shrink-0 rounded-full bg-success-10"
            />
            <span className="font-medium text-gray-12">
              {t('Connected to {provider}', {
                provider: formatUtils.convertEnumToHumanReadable(
                  connection.provider,
                ),
              })}
            </span>
          </>
        )}
      </div>
      <BrowserConnectDialog
        scope="platform"
        open={open}
        onOpenChange={setOpen}
      />
    </div>
  );
}
