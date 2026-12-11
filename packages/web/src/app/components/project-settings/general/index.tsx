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

import { ClearableInput } from '@/components/custom/clearable-input';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormDescription,
  FormField,
  FormItem,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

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
  const planConcurrentJobsLimit = getConcurrentJobsLimitForCloudPlan(
    platform.plan.plan,
  );
  const concurrentJobsPlaceholderValue = isCloud
    ? planConcurrentJobsLimit
    : defaultConcurrentJobsLimit;
  const showGeneralSettings = project.type === ProjectType.TEAM;
  const showExternalIdSettings =
    platform.plan.embeddingEnabled && platformRole === PlatformRole.ADMIN;
  const colorOptions = PICKABLE_COLOR_NAMES;

  return (
    <Form {...form}>
      <div className="space-y-6">
        {showGeneralSettings && (
          <div data-setting-id="space.name">
            <Label htmlFor="projectName" className="text-sm font-medium">
              {t('Space name')}
            </Label>
            <div className="flex mt-2">
              <FormField
                name="icon"
                render={({ field }) => {
                  const currentColor: ColorName = field.value.color;
                  return (
                    <FormItem>
                      <Popover
                        open={colorPickerOpen}
                        onOpenChange={setColorPickerOpen}
                      >
                        <PopoverTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            className="rounded-r-none border-r gap-1"
                            disabled={form.formState.disabled}
                            aria-label={t('Space color')}
                          >
                            <div
                              className="h-3 w-3 rounded-none shrink-0"
                              style={{
                                backgroundColor:
                                  PROJECT_COLOR_PALETTE[currentColor].color,
                              }}
                            />
                            <ChevronDown className="h-3 w-3" />
                          </Button>
                        </PopoverTrigger>
                        <PopoverContent className="w-auto p-3" align="start">
                          <div className="grid grid-cols-6 gap-2">
                            {colorOptions.map((colorName) => (
                              <Button
                                key={colorName}
                                type="button"
                                variant="ghost"
                                size="icon-sm"
                                aria-label={formatUtils
                                  .convertEnumToHumanReadable(colorName)
                                  .toLowerCase()}
                                aria-pressed={
                                  PROJECT_COLOR_SWATCH[currentColor] ===
                                  PROJECT_COLOR_SWATCH[colorName]
                                }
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
                                  field.onChange({ color: colorName });
                                  setColorPickerOpen(false);
                                }}
                                disabled={form.formState.disabled}
                              />
                            ))}
                          </div>
                        </PopoverContent>
                      </Popover>
                      <FormMessage />
                    </FormItem>
                  );
                }}
              />
              <FormField
                name="projectName"
                rules={{
                  pattern: {
                    value: new RegExp(SAFE_STRING_PATTERN),
                    message: t("Names can't contain a dot or slash"),
                  },
                }}
                render={({ field }) => (
                  <FormItem className="flex-1">
                    <Input
                      {...field}
                      id="projectName"
                      data-testid="project-settings-name"
                      placeholder={t('Space name')}
                      className="rounded-l-none border-l-0"
                      disabled={form.formState.disabled}
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
          </div>
        )}
        {showExternalIdSettings && (
          <FormField
            name="externalId"
            render={({ field }) => (
              <FormItem data-setting-id="space.external-id">
                <Label htmlFor="externalId" className="text-sm font-medium">
                  {t('External ID')}
                </Label>

                <Input
                  {...field}
                  id="externalId"
                  placeholder={t('org-3412321')}
                  className="font-mono"
                  disabled={form.formState.disabled}
                />
                <FormDescription className="text-xs text-gray-11">
                  {showGeneralSettings
                    ? t('Used by embedding to match this space to your SaaS ID')
                    : t('Used by embedding to match your work to your SaaS ID')}
                </FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />
        )}
        {platform.plan.environmentsEnabled && (
          <FormField
            name="sensitive"
            render={({ field }) => (
              <FormItem
                data-setting-id="space.approval"
                className="flex items-start justify-between gap-6"
              >
                <div className="flex flex-col gap-1">
                  <Label htmlFor="sensitive" className="text-sm font-medium">
                    {t('Publishing needs approval')}
                  </Label>
                  <FormDescription className="text-xs text-gray-11">
                    {showGeneralSettings
                      ? t('Publishing a flow in this space needs an approval.')
                      : t('Publishing a flow in your work needs an approval.')}
                  </FormDescription>
                </div>
                <Switch
                  id="sensitive"
                  data-testid="project-settings-sensitive"
                  checked={!!field.value}
                  onCheckedChange={field.onChange}
                  disabled={form.formState.disabled}
                />
              </FormItem>
            )}
          />
        )}
        {workerGroupsLock.reason({ edition, plan: platform.plan }) !== null &&
          platformRole === PlatformRole.ADMIN && (
            <FormField
              name="maxConcurrentJobs"
              render={({ field }) => (
                <FormItem data-setting-id="space.concurrency">
                  <Label
                    htmlFor="maxConcurrentJobs"
                    className="text-sm font-medium"
                  >
                    {t('Max concurrent jobs')}
                  </Label>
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
                    disabled={form.formState.disabled || !isRateLimiterEnabled}
                  />
                  <FormDescription className="text-xs text-gray-11">
                    {isRateLimiterEnabled === false
                      ? t(
                          'Concurrency limits are off for this installation. Your server admin can turn them on.',
                        )
                      : isCloud
                      ? t(
                          'Maximum number of flows that can run at the same time, up to the {value} allowed by your plan',
                          { value: planConcurrentJobsLimit },
                        )
                      : t(
                          'Maximum number of flows that can run at the same time',
                        )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
        {platform.plan.billedTeamProjectsLimit !== 0 &&
          platformRole === PlatformRole.ADMIN && (
            <FormField
              name="activeFlowsLimit"
              render={({ field }) => (
                <FormItem data-setting-id="space.active-flows-limit">
                  <Label
                    htmlFor="activeFlowsLimit"
                    className="text-sm font-medium"
                  >
                    {t('Active flows limit')}
                  </Label>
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
                    disabled={form.formState.disabled}
                  />
                  <FormDescription className="text-xs text-gray-11">
                    {t(
                      'Maximum number of flows turned on. Leave empty for no limit.',
                    )}
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />
          )}
      </div>
    </Form>
  );
};
