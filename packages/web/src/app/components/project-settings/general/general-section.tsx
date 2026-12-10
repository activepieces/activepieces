import { isNil, Permission, tryCatch } from '@activepieces/core-utils';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import { internalErrorMessage } from '@/components/ui/sonner';
import { projectCollectionUtils } from '@/features/projects';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { api } from '@/lib/api';

import { projectSettingsFormDefaults } from '../form-defaults';

import { FormValues, GeneralSettings } from '.';

export function GeneralSettingsSection() {
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const form = useForm<FormValues>({
    defaultValues: projectSettingsFormDefaults(project),
    disabled: !checkAccess(Permission.WRITE_PROJECT),
  });

  const save = async (values: FormValues) => {
    const activeFlowsLimitChanged =
      (values.activeFlowsLimit ?? null) !==
      (project.plan?.activeFlowsLimit ?? null);
    const transaction = projectCollectionUtils.update(project.id, {
      displayName: values.projectName,
      externalId: values.externalId,
      icon: values.icon,
      maxConcurrentJobs: values.maxConcurrentJobs,
      sensitive: values.sensitive,
      plan: activeFlowsLimitChanged
        ? { ...project.plan, activeFlowsLimit: values.activeFlowsLimit ?? null }
        : undefined,
    });
    const { error } = await tryCatch(() => transaction.isPersisted.promise);
    if (!isNil(error)) {
      toast.error(api.extractServerErrorMessage(error, internalErrorMessage()));
      return;
    }
    form.reset(values);
    toast.success(t('Changes saved'));
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={form.handleSubmit(save)}
      noValidate
    >
      <GeneralSettings form={form} />
      {!form.formState.disabled && (
        <div className="flex items-center gap-3 border-t border-gray-6 pt-4">
          <Button
            type="submit"
            disabled={!form.formState.isDirty}
            loading={form.formState.isSubmitting}
            data-testid="project-settings-save"
          >
            {t('Save changes')}
          </Button>
          {form.formState.isDirty && (
            <span className="text-sm text-gray-11">{t('Unsaved changes')}</span>
          )}
        </div>
      )}
    </form>
  );
}
