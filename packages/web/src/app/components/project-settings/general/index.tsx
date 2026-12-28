import { SAFE_STRING_PATTERN } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  ColorName,
  getConcurrentJobsLimitForCloudPlan,
  PICKABLE_COLOR_NAMES,
  PlatformRole,
  PROJECT_COLOR_PALETTE,
  PROJECT_COLOR_SWATCH,
  ProjectIcon,
  ProjectType,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { UseFormReturn } from 'react-hook-form';

import { SettingsRow } from '@/app/components/admin';
import { ClearableInput } from '@/components/custom/clearable-input';
import { Button } from '@/components/ui/button';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { workerGroupsLock } from '@/features/platform-admin';
import { projectCollectionUtils } from '@/features/projects';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { cn } from '@/lib/utils';

export const GeneralSettings = ({ form }: GeneralSettingsProps) => {
  const { platform } = platformHooks.useCurrentPlatform();
  const platformRole = userHooks.getCurrentUserPlatformRole();
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const { project } = projectCollectionUtils.useCurrentProject();
  const { data: isRateLimiterEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.PROJECT_RATE_LIMITER_ENABLED,
  );
  const { data: defaultConcurrentJobsLimit } = flagsHooks.useFlag<number>(
    ApFlagId.DEFAULT_CONCURRENT_JOBS_LIMIT,
  );
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const isCloud = edition === ApEdition.CLOUD;
  const isPlatformAdmin = platformRole === PlatformRole.ADMIN;
  const planConcurrentJobsLimit = getConcurrentJobsLimitForCloudPlan(
    platform.plan.plan,
  );
  const concurrentJobsPlaceholderValue = isCloud
    ? planConcurrentJobsLimit
    : defaultConcurrentJobsLimit;
  const disabled = form.formState.disabled;

  return (
    <Form {...form}>
      <div className="flex flex-col">
        {project.type === ProjectType.TEAM && (
          <FormField
            name="projectName"
            rules={{
              validate: (value: string) => projectNameError(value) ?? true,
            }}
            render={({ field, fieldState }) => (
              <SettingsRow
                title={<label htmlFor="projectName">{t('Name')}</label>}
                alignTop={!!fieldState.error}
                className={ROW_CLASS}
                controlClassName={CONTROL_CLASS}
              >
                <FormItem className="w-full gap-1.5">
                  <div className="flex">
                    <FormField
                      name="icon"
                      render={({ field: iconField }) => {
                        const currentColor: ColorName = iconField.value.color;
                        return (
                          <Popover
                            open={colorPickerOpen}
                            onOpenChange={setColorPickerOpen}
                          >
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                aria-label={t('Color')}
                                className="w-12 gap-1 rounded-r-none bg-gray-2 px-0"
                                disabled={disabled}
                              >
                                <div
                                  className="size-3.5 shrink-0 rounded-[4px]"
                                  style={{
                                    backgroundColor:
                                      PROJECT_COLOR_PALETTE[currentColor].color,
                                  }}
                                />
                                <ChevronDown className="size-3 text-gray-11" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent
                              className="w-auto p-3"
                              align="start"
                            >
                              <div className="grid grid-cols-6 gap-2">
                                {PICKABLE_COLOR_NAMES.map((colorName) => (
                                  <Button
                                    key={colorName}
                                    type="button"
                                    variant="ghost"
                                    size="icon-sm"
                                    aria-label={colorName}
                                    className={cn(
                                      'transition-all hover:scale-110',
                                      PROJECT_COLOR_SWATCH[currentColor] ===
                                        PROJECT_COLOR_SWATCH[colorName] &&
                                        'ring-2 ring-offset-2 ring-offset-panel ring-gray-12',
                                    )}
                                    style={{
                                      backgroundColor:
                                        PROJECT_COLOR_PALETTE[colorName].color,
                                    }}
                                    onClick={() => {
                                      iconField.onChange({ color: colorName });
                                      setColorPickerOpen(false);
                                    }}
                                    disabled={disabled}
                                  />
                                ))}
                              </div>
                            </PopoverContent>
                          </Popover>
                        );
                      }}
                    />
                    <Input
                      {...field}
                      id="projectName"
                      data-testid="project-settings-name"
                      placeholder={t('Project Name')}
                      className="rounded-l-none border-l-0"
                      aria-invalid={!!fieldState.error}
                      disabled={disabled}
                    />
                  </div>
                  <FormMessage />
                </FormItem>
              </SettingsRow>
            )}
          />
        )}
        {platform.plan.embeddingEnabled && isPlatformAdmin && (
          <FormField
            name="externalId"
            render={({ field }) => (
              <SettingsRow
                title={<label htmlFor="externalId">{t('External ID')}</label>}
                description={t('Links this project to the ID in your SaaS.')}
                className={ROW_CLASS}
                controlClassName={CONTROL_CLASS}
              >
                <FormItem className="w-full">
                  <Input
                    {...field}
                    id="externalId"
                    placeholder={t('org-3412321')}
                    className="font-mono md:text-[13px]"
                    disabled={disabled}
                  />
                  <FormMessage />
                </FormItem>
              </SettingsRow>
            )}
          />
        )}
        {platform.plan.environmentsEnabled && (
          <FormField
            name="sensitive"
            render={({ field }) => (
              <SettingsRow
                title={
                  <label htmlFor="sensitive">{t('Sensitive project')}</label>
                }
                description={t('Publishing a flow here needs approval.')}
                className={ROW_CLASS}
              >
                <Switch
                  id="sensitive"
                  data-testid="project-settings-sensitive"
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                  disabled={disabled}
                />
              </SettingsRow>
            )}
          />
        )}
        {platform.plan.billedTeamProjectsLimit !== 0 && isPlatformAdmin && (
          <FormField
            name="activeFlowsLimit"
            render={({ field }) => (
              <SettingsRow
                title={
                  <label htmlFor="activeFlowsLimit">
                    {t('Active flows limit')}
                  </label>
                }
                description={t('Most flows that can be on at once.')}
                className={ROW_CLASS}
                controlClassName={CONTROL_CLASS}
              >
                <FormItem className="w-full">
                  <ClearableInput
                    {...field}
                    id="activeFlowsLimit"
                    type="number"
                    min={1}
                    placeholder={t('Unlimited')}
                    value={field.value ?? ''}
                    onChange={(e) =>
                      field.onChange(
                        e.target.value ? Number(e.target.value) : null,
                      )
                    }
                    onClear={() => field.onChange(null)}
                    disabled={disabled}
                  />
                  <FormMessage />
                </FormItem>
              </SettingsRow>
            )}
          />
        )}
        {workerGroupsLock.reason({ edition, plan: platform.plan }) !== null &&
          isPlatformAdmin && (
            <FormField
              name="maxConcurrentJobs"
              render={({ field }) => (
                <SettingsRow
                  title={
                    <label htmlFor="maxConcurrentJobs">
                      {t('Max concurrent jobs')}
                    </label>
                  }
                  description={
                    isRateLimiterEnabled === false
                      ? t(
                          'The rate limiting feature is disabled. Enable the PROJECT_RATE_LIMITER_ENABLED environment variable to use this feature.',
                        )
                      : isCloud
                      ? t(
                          'Runs that can work at the same time, up to {value} on your plan.',
                          { value: planConcurrentJobsLimit },
                        )
                      : t('Runs that can work at the same time.')
                  }
                  className={ROW_CLASS}
                  controlClassName={CONTROL_CLASS}
                >
                  <FormItem className="w-full">
                    <ClearableInput
                      {...field}
                      id="maxConcurrentJobs"
                      type="number"
                      min={1}
                      max={isCloud ? planConcurrentJobsLimit : undefined}
                      placeholder={
                        concurrentJobsPlaceholderValue
                          ? t('Default ({value})', {
                              value: concurrentJobsPlaceholderValue,
                            })
                          : t('Default')
                      }
                      value={field.value ?? ''}
                      onChange={(e) => {
                        if (!e.target.value) {
                          field.onChange(null);
                          return;
                        }
                        const value = Number(e.target.value);
                        field.onChange(
                          isCloud
                            ? Math.min(value, planConcurrentJobsLimit)
                            : value,
                        );
                      }}
                      onClear={() => field.onChange(null)}
                      disabled={disabled || !isRateLimiterEnabled}
                    />
                    <FormMessage />
                  </FormItem>
                </SettingsRow>
              )}
            />
          )}
      </div>
    </Form>
  );
};

export function projectNameError(name: string): string | undefined {
  if (name.trim() === '') {
    return t('Name is required');
  }
  return new RegExp(SAFE_STRING_PATTERN).test(name)
    ? undefined
    : t("Names can't contain a dot or slash");
}

const ROW_CLASS = 'border-b border-gray-5 px-0 py-4.5 last:border-b-0';
const CONTROL_CLASS = 'w-85 max-md:w-full';

export type FormValues = {
  projectName: string;
  icon: ProjectIcon;
  externalId?: string;
  maxConcurrentJobs?: number | null;
  activeFlowsLimit?: number | null;
  sensitive?: boolean;
};

type GeneralSettingsProps = {
  form: UseFormReturn<FormValues>;
};
