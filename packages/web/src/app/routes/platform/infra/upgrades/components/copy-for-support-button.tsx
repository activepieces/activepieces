import { UpgradeReport, UpgradeReportItem } from '@activepieces/shared';
import { t } from 'i18next';
import { Copy } from 'lucide-react';
import { useState } from 'react';

import { healthApi } from '@/api/health-api';
import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import { Button } from '@/components/ui/button';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { upgradesApi } from '../lib/upgrades-api';
import { upgradesUtils } from '../lib/upgrades-utils';

export function CopyForSupportButton({
  report,
  breakingChanges,
}: CopyForSupportButtonProps) {
  const [isCopying, setIsCopying] = useState(false);
  const copy = async () => {
    setIsCopying(true);
    const [health, diagnostics] = await Promise.allSettled([
      healthApi.getSystemHealthChecks(),
      upgradesApi.getDiagnostics(),
    ]);
    await clipboardUtils.copy({
      value: upgradesUtils.supportText({
        report,
        breakingChanges,
        health: health.status === 'fulfilled' ? health.value : null,
        diagnostics:
          diagnostics.status === 'fulfilled' ? diagnostics.value : null,
      }),
    });
    setIsCopying(false);
  };
  return (
    <Button
      {...adminControl(AdminControl.UPGRADES_SUPPORT_INFO_COPY)}
      data-testid="upgrades-copy-for-support"
      variant="outline"
      size="sm"
      loading={isCopying}
      onClick={copy}
    >
      <Copy className="size-4" />
      {t('Copy for support')}
    </Button>
  );
}

type CopyForSupportButtonProps = {
  report: UpgradeReport;
  breakingChanges: UpgradeReportItem[];
};
