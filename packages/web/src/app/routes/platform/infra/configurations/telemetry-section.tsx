import { PlatformConfigurationSettings } from '@activepieces/shared';
import { t } from 'i18next';
import { Activity, Server } from 'lucide-react';

import { SettingsPanel, SettingsRow } from '@/app/components/admin';
import { Switch } from '@/components/ui/switch';

import { TrackedEventsDialog } from './tracked-events-dialog';

export const TelemetrySection = ({
  values,
  disabled,
  onChange,
}: TelemetrySectionProps) => {
  return (
    <SettingsPanel
      title={t('Telemetry')}
      description={t(
        'Help us improve Activepieces. We never receive what your flows do, the data they process, or anything inside your connections and API keys.',
      )}
      flush
    >
      <SettingsRow
        icon={<Activity />}
        title={t('Product analytics')}
        description={
          <div className="flex flex-col items-start gap-2">
            {t(
              'Shares usage events so we can see which features are used and fix what breaks.',
            )}
            <TrackedEventsDialog />
          </div>
        }
      >
        <Switch
          aria-label={t('Product analytics')}
          checked={values.isProductTelemetryEnabled}
          onCheckedChange={(checked) =>
            onChange({ isProductTelemetryEnabled: checked })
          }
          disabled={disabled}
        />
      </SettingsRow>
      <SettingsRow
        icon={<Server />}
        title={t('Deployment setup')}
        description={t(
          'Sends a snapshot of your Workers and Health pages, without IPs or hostnames, so we can answer your support questions faster.',
        )}
      >
        <Switch
          aria-label={t('Deployment setup')}
          data-testid="configurations-deployment-setup"
          checked={values.isInfraSetupTelemetryEnabled}
          onCheckedChange={(checked) =>
            onChange({ isInfraSetupTelemetryEnabled: checked })
          }
          disabled={disabled}
        />
      </SettingsRow>
    </SettingsPanel>
  );
};

type TelemetrySectionProps = {
  values: PlatformConfigurationSettings;
  disabled: boolean;
  onChange: (change: Partial<PlatformConfigurationSettings>) => void;
};
