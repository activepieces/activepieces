import {
  maxBarrierSignalsBounds,
  PlatformConfigurationSettings,
} from '@activepieces/shared';
import { t } from 'i18next';
import { Control } from 'react-hook-form';

import { SettingsRow } from '@/app/components/admin';
import { FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';

export const BarrierLimitRow = ({
  control,
  disabled,
}: BarrierLimitRowProps) => {
  return (
    <SettingsRow
      title={t('Max things one step can wait on')}
      description={t(
        'A step that waits on more than this fails when it runs. Every thing waited on costs database rows, so raise it only as far as your database can carry.',
      )}
    >
      <FormField
        control={control}
        name="maxBarrierSignals"
        render={({ field }) => (
          <FormItem className="flex flex-col items-end">
            <Input
              {...field}
              id="maxBarrierSignals"
              aria-label={t('Max things one step can wait on')}
              type="number"
              min={maxBarrierSignalsBounds.min}
              max={maxBarrierSignalsBounds.max}
              className="w-28"
              value={field.value ?? ''}
              onChange={(e) =>
                field.onChange(
                  e.target.value === '' ? undefined : Number(e.target.value),
                )
              }
              disabled={disabled}
            />
            <FormMessage />
          </FormItem>
        )}
      />
    </SettingsRow>
  );
};

type BarrierLimitRowProps = {
  control: Control<PlatformConfigurationSettings>;
  disabled: boolean;
};
