import { formErrors, SAFE_STRING_PATTERN } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  AppConnectionWithoutSensitiveData,
  getConcurrentJobsLimitForCloudPlan,
  PieceSet,
  ProjectType,
  ProjectWithLimits,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { ReactNode, useRef } from 'react';
import {
  ControllerProps,
  ControllerRenderProps,
  FieldPath,
  useForm,
} from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import {
  AdminPage,
  SaveBar,
  SettingsPanel,
  SettingsRow,
  useSaveBarGuard,
} from '@/app/components/admin';
import { ClearableInput } from '@/components/custom/clearable-input';
import { MultiSelectPieceProperty } from '@/components/custom/multi-select-piece-property';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { internalErrorMessage } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import { LockedFeatureRow } from '@/features/billing';
import { globalConnectionsQueries } from '@/features/connections';
import { pieceSetQueries } from '@/features/piece-sets';
import {
  WorkerGroupsLockReason,
  workerGroupsLock,
} from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { apiErrors } from '@/lib/api-errors';

import { workerGroupsQueries } from '../../infra/workers/worker-groups/hooks';
import {
  SelectedLabel,
  WorkerGroupSelect,
} from '../../infra/workers/worker-groups/parts';

import { DeleteProjectButton } from './delete-project-button';
import { PieceSetSelect, SelectTrigger } from './piece-set-select';
import { PIECE_SETS_LIMIT } from './platform-project-queries';
import {
  ProjectSettingsValues,
  projectSettingsForm,
} from './project-settings-form';

export function ProjectSettings({ project, header }: ProjectSettingsProps) {
  const { platform } = platformHooks.useCurrentPlatform();
  const pieceSetsQuery = pieceSetQueries.usePieceSets({
    limit: PIECE_SETS_LIMIT,
  });
  const connectionsQuery = globalConnectionsQueries.useGlobalConnections({
    request: { limit: 9999 },
    extraKeys: [],
  });
  const waiting =
    (platform.plan.managePiecesEnabled && pieceSetsQuery.isLoading) ||
    (platform.plan.globalConnectionsEnabled && connectionsQuery.isLoading);

  if (waiting) {
    return (
      <AdminPage>
        {header}
        <ProjectSettingsSkeleton />
      </AdminPage>
    );
  }
  return (
    <ProjectSettingsForm
      project={project}
      header={header}
      pieceSets={pieceSetsQuery.data?.data ?? []}
      globalConnections={connectionsQuery.data?.data ?? []}
    />
  );
}

export function ProjectSettingsSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      <Skeleton className="h-80 w-full rounded-xl" />
      <Skeleton className="h-96 w-full rounded-xl" />
    </div>
  );
}

function ProjectSettingsForm({
  project,
  header,
  pieceSets,
  globalConnections,
}: ProjectSettingsFormProps) {
  const { platform } = platformHooks.useCurrentPlatform();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { data: isRateLimiterEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.PROJECT_RATE_LIMITER_ENABLED,
  );
  const { data: defaultConcurrentJobsLimit } = flagsHooks.useFlag<number>(
    ApFlagId.DEFAULT_CONCURRENT_JOBS_LIMIT,
  );
  const { data: workerGroupsOverview } = workerGroupsQueries.useOverview();
  const isTeam = project.type === ProjectType.TEAM;
  const isCloud = edition === ApEdition.CLOUD;
  const planConcurrentJobsLimit = getConcurrentJobsLimitForCloudPlan(
    platform.plan.plan,
  );
  const concurrentJobsDefault = isCloud
    ? planConcurrentJobsLimit
    : defaultConcurrentJobsLimit;
  const workersLock = workerGroupsLock.reason({ edition, plan: platform.plan });
  const isDefaultProject =
    platform.plan.projectRolesEnabled &&
    platform.defaultProjectIds.includes(project.id);

  const form = useForm<ProjectSettingsValues>({
    defaultValues: projectSettingsForm.toValues({
      project,
      isDefault: isDefaultProject,
      pieceSets,
      globalConnections,
    }),
    mode: 'onBlur',
  });
  const leaving = useRef(false);

  const { mutate: save, isPending } = useMutation({
    mutationFn: (values: ProjectSettingsValues) =>
      projectSettingsForm.save({
        projectId: project.id,
        values,
        dirty: form.formState.dirtyFields,
      }),
    onSuccess: async ({ failed }, values) => {
      const saved = projectSettingsForm.keepFailed({
        submitted: values,
        previous: form.formState.defaultValues,
        failed,
      });
      form.reset(saved);
      failed.forEach((field) =>
        form.setValue(field, values[field], { shouldDirty: true }),
      );
      if (failed.length > 0) {
        form.setError('root.serverError', {
          type: 'manual',
          message: projectSettingsForm.partialFailureMessage(failed),
        });
      } else {
        toast.success(t('Your changes have been saved.'), { duration: 3000 });
      }
      await projectSettingsForm.refreshAfterSave(queryClient);
      leaveGuard.leaveIfWaiting();
    },
    onError: (error) => {
      form.setError('root.serverError', {
        type: 'manual',
        message: apiErrors.userFacingMessage(error, internalErrorMessage()),
      });
    },
  });

  const leaveGuard = useSaveBarGuard({
    dirty: form.formState.isDirty,
    saving: isPending,
    standDown: leaving,
  });

  const hasErrors = Object.keys(form.formState.errors).some(
    (key) => key !== 'root',
  );

  return (
    <Form {...form}>
      <form
        className="flex flex-1 flex-col"
        onSubmit={form.handleSubmit((values) => {
          form.clearErrors('root.serverError');
          save(values);
        })}
      >
        <AdminPage
          footer={
            <SaveBar
              dirty={form.formState.isDirty}
              saving={isPending}
              disabled={hasErrors}
              error={form.formState.errors.root?.serverError?.message}
              leaveGuard={leaveGuard}
              onDiscard={() => form.reset()}
            />
          }
        >
          {header}
          <SettingsPanel title={t('General')} flush>
            {isTeam && (
              <FieldRow
                name="displayName"
                title={t('Project name')}
                rules={{
                  required: t(formErrors.required),
                  pattern: {
                    value: new RegExp(SAFE_STRING_PATTERN),
                    message: t("Names can't contain a dot or slash"),
                  },
                }}
                render={(field) => (
                  <Input {...field} aria-label={t('Project name')} />
                )}
              />
            )}
            {platform.plan.embeddingEnabled && (
              <FieldRow
                name="externalId"
                title={t('External ID')}
                description={t(
                  'Used to identify the project based on your SaaS ID',
                )}
                render={(field) => (
                  <Input
                    {...field}
                    aria-label={t('External ID')}
                    placeholder={t('org-3412321')}
                    className="font-mono"
                  />
                )}
              />
            )}
            {isTeam && platform.plan.projectRolesEnabled && (
              <SwitchRow
                name="isDefault"
                title={t('Default project')}
                description={t('All new members join this project as Editors.')}
              />
            )}
            {platform.plan.environmentsEnabled && (
              <SwitchRow
                name="sensitive"
                title={t('Sensitive project')}
                description={t(
                  'When enabled, publishing flows in this project requires approval.',
                )}
              />
            )}
          </SettingsPanel>

          <SettingsPanel title={t('Pieces and runs')} flush>
            <PlanLockRow
              piecesLocked={!platform.plan.managePiecesEnabled}
              workersLocked={workersLock === WorkerGroupsLockReason.NOT_IN_PLAN}
            />
            <FieldRow
              name="pieceSetId"
              title={t('Piece set')}
              description={t(
                'Which pieces, actions and triggers this project can use.',
              )}
              render={(field) =>
                platform.plan.managePiecesEnabled ? (
                  <PieceSetSelect
                    value={field.value}
                    pieceSets={pieceSets}
                    onChange={field.onChange}
                  />
                ) : (
                  <SelectTrigger disabled>{t('All pieces')}</SelectTrigger>
                )
              }
            />
            {(workersLock === null ||
              workersLock === WorkerGroupsLockReason.NOT_IN_PLAN) && (
              <FieldRow
                name="workerGroupId"
                title={t('Worker group')}
                description={t(
                  "Where this project's flows run, unless a flow has its own group.",
                )}
                render={(field) =>
                  workersLock === null ? (
                    <WorkerGroupSelect
                      kind="project"
                      value={field.value}
                      overview={workerGroupsOverview}
                      subject={project.displayName}
                      onChange={field.onChange}
                      trigger={
                        <SelectTrigger>
                          <SelectedLabel
                            kind="project"
                            value={field.value}
                            overview={workerGroupsOverview}
                          />
                        </SelectTrigger>
                      }
                    />
                  ) : (
                    <SelectTrigger disabled>
                      {t('Shared workers')}
                    </SelectTrigger>
                  )
                }
              />
            )}
            <FieldRow
              name="maxConcurrentJobs"
              title={t('Max concurrent jobs')}
              description={
                isRateLimiterEnabled === false
                  ? t(
                      'The rate limiting feature is disabled. Enable the PROJECT_RATE_LIMITER_ENABLED environment variable to use this feature.',
                    )
                  : t(
                      'Maximum number of flows that can run at the same time for this project',
                    )
              }
              rules={{
                validate: (value) =>
                  projectSettingsForm.validateMaxConcurrentJobs({
                    value,
                    max: isCloud ? planConcurrentJobsLimit : null,
                  }),
              }}
              render={(field) => (
                <NumberInput
                  field={field}
                  label={t('Max concurrent jobs')}
                  placeholder={
                    concurrentJobsDefault
                      ? t('Default ({value})', { value: concurrentJobsDefault })
                      : t('Default')
                  }
                  disabled={isRateLimiterEnabled === false}
                />
              )}
            />
            {platform.plan.billedTeamProjectsLimit !== 0 && (
              <FieldRow
                name="activeFlowsLimit"
                title={t('Active flows limit')}
                description={t(
                  'Maximum number of enabled flows in this project. Leave empty for no limit.',
                )}
                rules={{ validate: projectSettingsForm.validateWholeNumber }}
                render={(field) => (
                  <NumberInput
                    field={field}
                    label={t('Active flows limit')}
                    placeholder={t('Unlimited')}
                    disabled={false}
                  />
                )}
              />
            )}
          </SettingsPanel>

          {platform.plan.globalConnectionsEnabled && (
            <SettingsPanel title={t('Global connections')} flush>
              <FieldRow
                name="globalConnectionExternalIds"
                title={t('Shared with this project')}
                description={t(
                  'Deselecting a global connection from a project that has a flow using it, will break the flow.',
                )}
                render={(field) => (
                  <MultiSelectPieceProperty
                    placeholder={t('Select global connections')}
                    options={globalConnections.map((connection) => ({
                      value: connection.externalId,
                      label: connection.displayName,
                    }))}
                    loading={false}
                    onChange={(value) => field.onChange(value ?? [])}
                    initialValues={field.value}
                    showDeselect={field.value.length > 0}
                  />
                )}
              />
            </SettingsPanel>
          )}

          {isTeam && (
            <SettingsPanel flush>
              <SettingsRow
                title={t('Delete project')}
                description={t(
                  'This project and all its data will be permanently deleted.',
                )}
              >
                <DeleteProjectButton
                  project={project}
                  isDefaultProject={isDefaultProject}
                  onDeleted={() => {
                    leaving.current = true;
                    navigate('/platform/projects');
                  }}
                />
              </SettingsRow>
            </SettingsPanel>
          )}
        </AdminPage>
      </form>
    </Form>
  );
}

function FieldRow<TName extends FieldPath<ProjectSettingsValues>>({
  name,
  title,
  description,
  rules,
  render,
}: {
  name: TName;
  title: string;
  description?: ReactNode;
  rules?: ControllerProps<ProjectSettingsValues, TName>['rules'];
  render: (
    field: ControllerRenderProps<ProjectSettingsValues, TName>,
  ) => ReactNode;
}) {
  return (
    <SettingsRow title={title} description={description}>
      <FormField<ProjectSettingsValues, TName>
        name={name}
        rules={rules}
        render={({ field }) => (
          <FormItem className="flex w-full flex-col gap-1.5 sm:w-80">
            {render(field)}
            <FormMessage />
          </FormItem>
        )}
      />
    </SettingsRow>
  );
}

function SwitchRow({
  name,
  title,
  description,
}: {
  name: 'isDefault' | 'sensitive';
  title: string;
  description: string;
}) {
  return (
    <SettingsRow title={title} description={description}>
      <FormField<ProjectSettingsValues, typeof name>
        name={name}
        render={({ field }) => (
          <Switch
            aria-label={title}
            checked={field.value}
            onCheckedChange={field.onChange}
          />
        )}
      />
    </SettingsRow>
  );
}

function PlanLockRow({
  piecesLocked,
  workersLocked,
}: {
  piecesLocked: boolean;
  workersLocked: boolean;
}) {
  if (!piecesLocked && !workersLocked) {
    return null;
  }
  const line =
    piecesLocked && workersLocked
      ? t("Piece sets and worker groups aren't in your plan.")
      : piecesLocked
      ? t("Piece sets aren't in your plan.")
      : t("Worker groups aren't in your plan.");
  return (
    <div className="px-5 py-4">
      <LockedFeatureRow
        unlocked={false}
        featureKey={piecesLocked ? 'PIECES' : 'DEDICATED_WORKERS'}
        line={line}
      />
    </div>
  );
}

function NumberInput({
  field,
  label,
  placeholder,
  disabled,
}: {
  field: ControllerRenderProps<
    ProjectSettingsValues,
    'maxConcurrentJobs' | 'activeFlowsLimit'
  >;
  label: string;
  placeholder: string;
  disabled: boolean;
}) {
  return (
    <ClearableInput
      type="number"
      min={1}
      aria-label={label}
      placeholder={placeholder}
      value={field.value ?? ''}
      onChange={(e) =>
        field.onChange(e.target.value === '' ? null : Number(e.target.value))
      }
      onBlur={field.onBlur}
      onClear={() => field.onChange(null)}
      disabled={disabled}
    />
  );
}

type ProjectSettingsProps = {
  project: ProjectWithLimits;
  header: ReactNode;
};

type ProjectSettingsFormProps = ProjectSettingsProps & {
  pieceSets: PieceSet[];
  globalConnections: AppConnectionWithoutSensitiveData[];
};
