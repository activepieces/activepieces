import { deepEquals, isNil } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  brandColors,
  formErrors,
  HEX_COLOR_PATTERN,
  ThemeHexColor,
  PlatformThemeColors,
  StatusColors,
  StatusScale,
  SalesLinkLocationInWebApp,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { platformApi } from '@/api/platforms-api';
import {
  AdminPage,
  SaveBar,
  SaveBarLock,
  SettingsPanel,
  SettingsRow,
  useSaveBarGuard,
} from '@/app/components/admin';
import { ColorPicker } from '@/components/custom/color-picker';
import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  internalErrorMessage,
  internalErrorToast,
} from '@/components/ui/sonner';
import {
  SelfServeTrialSalesLink,
  LockedGem,
  PlanBadge,
  useLockedFeature,
} from '@/features/billing';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { apiErrors } from '@/lib/api-errors';
import { brandSeed } from '@/lib/brand-seed';

import { BrandImageField } from './brand-image-field';
import { ColorPreview, ColorTone } from './color-preview';

export const AppearanceSection = ({
  header,
  children,
}: AppearanceSectionProps) => {
  const queryClient = useQueryClient();
  const { platform } = platformHooks.useCurrentPlatform();
  const branding = flagsHooks.useWebsiteBranding();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { data: maxFileSizeMb } = flagsHooks.useFlag<number>(
    ApFlagId.MAX_FILE_SIZE_MB,
  );
  const brandingLocked = !platform.plan.customAppearanceEnabled;
  const lockedFeature = useLockedFeature({
    unlocked: !brandingLocked,
    featureKey: 'BRANDING',
  });
  const initialColor =
    !brandingLocked && HEX_COLOR_PATTERN.test(platform.primaryColor)
      ? platform.primaryColor
      : branding.colors.primary.default;

  const storedStatusColors = brandingLocked
    ? branding.statusColors
    : platform.themeColors?.status;

  const brandingLockedRef = useRef(brandingLocked);
  brandingLockedRef.current = brandingLocked;
  const form = useForm<PlatformAppearanceSchema>({
    resetOptions: { keepDirtyValues: true },
    values: {
      name: platform.name,
      color: initialColor,
      statusColors: {
        danger: storedStatusColors?.danger,
        warning: storedStatusColors?.warning,
        success: storedStatusColors?.success,
      },
    },
    resolver: (values, context, options) =>
      zodResolver(
        brandingLockedRef.current
          ? LOCKED_PREVIEW_SCHEMA
          : PlatformAppearanceSchema,
      )(values, context, options),
    mode: 'onChange',
  });

  const previewColor = form.watch('color');
  const [previewDanger, previewWarning, previewSuccess] = form.watch([
    'statusColors.danger',
    'statusColors.warning',
    'statusColors.success',
  ]);
  const savedColor = branding.colors.primary.default;

  useEffect(() => {
    brandSeed.setPreview({
      primaryColor: HEX_COLOR_PATTERN.test(previewColor)
        ? previewColor
        : savedColor,
      statusColors: {
        danger: previewDanger,
        warning: previewWarning,
        success: previewSuccess,
      },
    });
    return () => brandSeed.clearPreview();
  }, [previewColor, previewDanger, previewWarning, previewSuccess, savedColor]);

  const statusLabels: Record<StatusScale, string> = {
    danger: t('Danger'),
    warning: t('Warning'),
    success: t('Success'),
  };

  const [images, setImages] = useState<BrandImages>(EMPTY_IMAGES);
  const { isDirty, errors, dirtyFields } = form.formState;
  const hasFieldErrors = Object.keys(errors).some((field) => field !== 'root');
  const imagesChanged = Object.values(images).some((file) => !isNil(file));
  const hasChanges = isDirty || imagesChanged;
  const nameDirty = dirtyFields.name === true;
  const brandingDirty =
    imagesChanged ||
    dirtyFields.color === true ||
    Object.values(dirtyFields.statusColors ?? {}).some(Boolean);
  const previewingLockedBranding = brandingLocked && brandingDirty;
  const [imageFieldsKey, setImageFieldsKey] = useState(0);
  const clearImages = () => {
    setImages(EMPTY_IMAGES);
    setImageFieldsKey((key) => key + 1);
  };

  const {
    mutate: updatePlatform,
    mutateAsync: updatePlatformAsync,
    isPending,
  } = useMutation({
    mutationFn: async ({ includeBranding }: { includeBranding: boolean }) => {
      form.clearErrors('root.serverError');
      const { name, color, statusColors } = form.getValues();
      const submitted: SubmittedAppearance = {
        values: { name, color, statusColors: { ...statusColors } },
        images,
      };

      const formdata = new FormData();
      formdata.append('name', name);
      if (includeBranding) {
        if (color !== initialColor) {
          formdata.append('primaryColor', color);
        }
        formdata.append(
          'themeColors',
          JSON.stringify(
            withStatusColors({
              themeColors: platform.themeColors,
              statusColors,
            }),
          ),
        );
        BRAND_IMAGES.forEach(({ kind, field }) => {
          const file = images[kind];
          if (file) formdata.append(field, file);
        });
      }

      await platformApi.updateWithFormData(formdata, platform.id);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['platform', platform.id] }),
        queryClient.invalidateQueries({ queryKey: flagsHooks.queryKey }),
      ]);
      return submitted;
    },
    onSuccess: (submitted, { includeBranding }) => {
      const latest = form.getValues();
      if (!includeBranding) {
        form.resetField('name', { defaultValue: submitted.values.name });
        if (latest.name !== submitted.values.name) {
          form.setValue('name', latest.name, { shouldDirty: true });
          return;
        }
        leaveGuard.leaveIfWaiting();
        return;
      }
      const imagesPickedSince = imagesNotIn({ images, sent: submitted.images });
      setImages(imagesPickedSince);
      setImageFieldsKey((key) => key + 1);
      form.reset(submitted.values);
      form.reset(latest, { keepDefaultValues: true });
      const unsaved =
        !deepEquals({ a: latest, b: submitted.values }) ||
        Object.values(imagesPickedSince).some((file) => !isNil(file));
      if (!unsaved) {
        leaveGuard.leaveIfWaiting();
      }
    },
    onError: (error) => {
      if (leaveGuard.left()) {
        internalErrorToast({ error, title: t("Couldn't save changes") });
        return;
      }
      form.setError('root.serverError', {
        type: 'manual',
        message: apiErrors.userFacingMessage(error, internalErrorMessage()),
      });
    },
    meta: {
      success: () => ({
        verb: 'saved',
        name: t('General settings'),
      }),
    },
  });

  const saveBarDirty = previewingLockedBranding ? nameDirty : hasChanges;
  const leaveGuard = useSaveBarGuard({
    dirty: saveBarDirty,
    saving: isPending,
  });

  const brandingIsComplete = (): boolean => {
    const check = PlatformAppearanceSchema.safeParse(form.getValues());
    if (check.success) {
      return true;
    }
    for (const issue of check.error.issues) {
      const [field, status] = issue.path;
      if (field === 'color') {
        form.setError('color', { type: 'manual', message: issue.message });
      }
      if (
        field === 'statusColors' &&
        (status === 'danger' || status === 'warning' || status === 'success')
      ) {
        form.setError(`statusColors.${status}`, {
          type: 'manual',
          message: issue.message,
        });
      }
    }
    return false;
  };

  const lockedSave: SaveBarLock | undefined = previewingLockedBranding
    ? {
        message: t('Try it now. Saving needs the Enterprise plan.'),
        canSaveRest: nameDirty,
        action:
          edition === ApEdition.COMMUNITY ? (
            <SelfServeTrialSalesLink
              locationInWebApp={SalesLinkLocationInWebApp.LOCKED_FEATURE}
              variant="default"
              featureKey="BRANDING"
            />
          ) : (
            <Button
              {...adminControl(AdminControl.GENERAL_BRANDING_UPGRADE_OPEN)}
              type="button"
              onClick={() => {
                if (!brandingIsComplete()) {
                  return;
                }
                lockedFeature.runOrShowLockedDialog(() =>
                  form.handleSubmit(
                    () => updatePlatformAsync({ includeBranding: true }),
                    rejectInvalidBranding,
                  )(),
                );
              }}
            >
              <LockedGem />
              {t('Save branding')}
            </Button>
          ),
      }
    : undefined;

  const submit = (event?: React.BaseSyntheticEvent) => {
    if (!brandingLocked) {
      form
        .handleSubmit(() => updatePlatform({ includeBranding: true }))(event)
        .catch(() => undefined);
      return;
    }
    event?.preventDefault();
    if (previewingLockedBranding && !nameDirty) return;
    form
      .trigger('name')
      .then((nameIsValid) => {
        if (nameIsValid) updatePlatform({ includeBranding: false });
      })
      .catch(() => undefined);
  };

  return (
        <AdminPage
          width="content"
          footer={
            <SaveBar
              width="content"
              dirty={saveBarDirty}
              canDiscard={hasChanges}
              saving={isPending}
              disabled={brandingLocked ? !!errors.name : hasFieldErrors}
              error={errors.root?.serverError?.message}
              leaveGuard={leaveGuard}
              locked={lockedSave}
              saveLabel={previewingLockedBranding ? t('Save name') : undefined}
              onDiscard={() => {
                form.reset(undefined, { keepDirtyValues: false });
                clearImages();
              }}
              saveControl={AdminControl.GENERAL_APPEARANCE_SUBMIT}
              onSave={() => submit()}
            />
          }
        >
          {header}
          <Form {...form}>
          <form className="flex flex-col gap-6" onSubmit={submit}>
          <SettingsPanel title={t('Organization')} flush>
            <FormField
              control={form.control}
              name="name"
              render={({ field, fieldState }) => (
                <FormItem className="space-y-0">
                  <SettingsRow
                    title={
                      <FormLabel htmlFor="name">{t('Organization name')}</FormLabel>
                    }
                    description={
                      fieldState.error ? (
                        <FormMessage />
                      ) : (
                        t('Shown in the sidebar, emails and the sign-in page.')
                      )
                    }
                  >
                    <FormControl>
                      <Input
                        {...field}
                        required
                        id="name"
                        data-testid="general-platform-name"
                        placeholder={t('Organization name')}
                        className="w-full sm:w-64"
                      />
                    </FormControl>
                  </SettingsRow>
                </FormItem>
              )}
            />
          </SettingsPanel>

          <SettingsPanel
            title={t('Branding')}
            meta={brandingLocked && <PlanBadge featureKey="BRANDING" />}
            action={
              brandingLocked ? (
                <Button
                  {...adminControl(AdminControl.TRIAL_START_OPEN)}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={lockedFeature.showLockedDialog}
                >
                  <LockedGem />
                  {t('Unlock branding')}
                </Button>
              ) : undefined
            }
            description={
              brandingLocked
                ? t(
                    'Try your logo and colors here. The preview is only for you until you save it with the Enterprise plan.',
                  )
                : t(
                    'Your logo and colors replace ours everywhere, including sign-in and emails.',
                  )
            }
          >
            {BRAND_IMAGES.map((image) => (
              <BrandImageField
                key={`${image.kind}-${imageFieldsKey}`}
                id={`brand-${image.kind}`}
                label={image.title()}
                hint={image.hint()}
                wide={image.kind === 'logo'}
                currentUrl={platform[image.urlKey]}
                file={images[image.kind]}
                maxSizeMb={maxFileSizeMb ?? DEFAULT_MAX_FILE_SIZE_MB}
                onFileChange={(file) =>
                  setImages((previous) => ({ ...previous, [image.kind]: file }))
                }
              />
            ))}
            <div className="flex flex-col gap-4 border-t border-gray-6 pt-4">
              <div className="flex flex-col gap-1">
                <span className="text-sm font-medium text-gray-12">
                  {t('Colors')}
                </span>
                <span className="text-sm text-gray-11">
                  {t('Your brand and status colors.')}
                </span>
              </div>
              <div className="@container">
                <div className="grid grid-cols-1 gap-4 @lg:grid-cols-2">
                  <FormField
                    control={form.control}
                    name="color"
                    render={({ field }) => (
                      <ColorRow
                        tone="primary"
                        label={t('Primary')}
                        color={field.value}
                        defaultColor={brandColors.defaultPrimaryColor()}
                        isDefault={
                          field.value.toLowerCase() ===
                          brandColors.defaultPrimaryColor()
                        }
                        onChange={field.onChange}
                        onReset={() =>
                          field.onChange(brandColors.defaultPrimaryColor())
                        }
                      />
                    )}
                  />
                  {brandColors.statusScales.map((scale) => (
                    <FormField
                      key={scale}
                      control={form.control}
                      name={`statusColors.${scale}`}
                      render={({ field }) => (
                        <ColorRow
                          tone={scale}
                          label={statusLabels[scale]}
                          color={field.value}
                          defaultColor={brandColors.defaultStatusColor({
                            scale,
                          })}
                          isDefault={isNil(field.value)}
                          onChange={field.onChange}
                          onReset={() => field.onChange(undefined)}
                        />
                      )}
                    />
                  ))}
                </div>
              </div>
            </div>
          </SettingsPanel>
          </form>
          </Form>
          {children}
        </AdminPage>
  );
};

const ColorRow = ({
  tone,
  label,
  color,
  defaultColor,
  isDefault,
  onChange,
  onReset,
}: ColorRowProps) => {
  const shownColor = color ?? defaultColor;
  return (
    <FormItem className="flex flex-col gap-4 space-y-0 rounded-lg border border-gray-6 p-4">
      <div className="flex items-center gap-3">
        <ColorPicker
          side="top"
          aria-label={label}
          data-testid={`general-${tone}-color`}
          value={shownColor}
          onChange={onChange}
          className="shrink-0"
        />
        <div className="flex min-w-0 flex-1 flex-col">
          <FormLabel className="font-normal">{label}</FormLabel>
          <span className="text-xs text-gray-11">
            <span
              data-testid={`general-${tone}-color-value`}
              className="font-mono uppercase"
            >
              {shownColor}
            </span>
            {isDefault && ` · ${t('Default')}`}
          </span>
        </div>
        <Button
          {...adminControl(AdminControl.GENERAL_COLOUR_RESET_RUN)}
          type="button"
          variant="ghost"
          size="sm"
          aria-label={t('Reset {name}', { name: label })}
          disabled={isDefault}
          onClick={onReset}
        >
          {t('Reset')}
        </Button>
      </div>
      <FormMessage data-testid={`general-${tone}-color-error`} />
      <ColorPreview tone={tone} />
    </FormItem>
  );
};

function withStatusColors({
  themeColors,
  statusColors,
}: {
  themeColors: PlatformThemeColors | null | undefined;
  statusColors: StatusColors;
}): PlatformThemeColors {
  const hasStatusColor = Object.values(statusColors).some(
    (color) => !isNil(color),
  );
  return {
    ...themeColors,
    status: hasStatusColor ? statusColors : undefined,
  };
}

function imagesNotIn({
  images,
  sent,
}: {
  images: BrandImages;
  sent: BrandImages;
}): BrandImages {
  return {
    logo: images.logo === sent.logo ? null : images.logo,
    icon: images.icon === sent.icon ? null : images.icon,
    favicon: images.favicon === sent.favicon ? null : images.favicon,
  };
}

function rejectInvalidBranding(): never {
  throw new Error('Branding has fields to fix before it can be saved');
}

const PlatformAppearanceSchema = z.object({
  name: z.string().min(1, formErrors.required),
  color: ThemeHexColor,
  statusColors: PlatformThemeColors.shape.status.unwrap(),
});

type PlatformAppearanceSchema = z.infer<typeof PlatformAppearanceSchema>;

const LOCKED_PREVIEW_SCHEMA = PlatformAppearanceSchema.extend({
  color: z.string(),
});

const DEFAULT_MAX_FILE_SIZE_MB = 25;
const EMPTY_IMAGES: BrandImages = { logo: null, icon: null, favicon: null };

const BRAND_IMAGES: BrandImageSpec[] = [
  {
    kind: 'logo',
    field: 'fullLogo',
    urlKey: 'fullLogoUrl',
    title: () => t('Logo'),
    hint: () => t('The full logo in the sidebar, emails and the sign-in page.'),
  },
  {
    kind: 'icon',
    field: 'logoIcon',
    urlKey: 'logoIconUrl',
    title: () => t('Icon'),
    hint: () => t('The square mark used where the full logo does not fit.'),
  },
  {
    kind: 'favicon',
    field: 'favIcon',
    urlKey: 'favIconUrl',
    title: () => t('Favicon'),
    hint: () => t('The small icon in the browser tab.'),
  },
];

type BrandImageKind = 'logo' | 'icon' | 'favicon';

type BrandImages = Record<BrandImageKind, File | null>;

type BrandImageSpec = {
  kind: BrandImageKind;
  field: 'fullLogo' | 'logoIcon' | 'favIcon';
  urlKey: 'fullLogoUrl' | 'logoIconUrl' | 'favIconUrl';
  title: () => string;
  hint: () => string;
};

type SubmittedAppearance = {
  values: PlatformAppearanceSchema;
  images: BrandImages;
};

type AppearanceSectionProps = {
  header?: ReactNode;
  children?: ReactNode;
};

type ColorRowProps = {
  tone: ColorTone;
  label: string;
  color: string | undefined;
  defaultColor: string;
  isDefault: boolean;
  onChange: (color: string | undefined) => void;
  onReset: () => void;
};
