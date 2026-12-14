import { formErrors, SAFE_STRING_PATTERN } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  AppConnectionWithoutSensitiveData,
  getConcurrentJobsLimitForCloudPlan,
  PieceSet,
  ProjectType,
  ProjectWithLimits,
  SalesLinkLocationInWebApp,
} from '@activepieces/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { Lock } from 'lucide-react';
import { ReactNode, useRef } from 'react';
import {
  ControllerFieldState,
  ControllerProps,
  ControllerRenderProps,
  FieldPath,
  useForm,
} from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import {
  AdminPage,
  adminSurface,
  SaveBar,
  SettingsPanel,
  SettingsRow,
  useSaveBarGuard,
} from '@/app/components/admin';
import { DataFetchErrorState } from '@/components/custom/data-fetch-error-state';
import { GlobalConnectionWarning } from '@/components/custom/global-connection-utils';
import { MultiSelectPieceProperty } from '@/components/custom/multi-select-piece-property';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { internalErrorMessage } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import { SelfServeTrialSalesLink } from '@/features/billing';
import { globalConnectionsQueries } from '@/features/connections';
import { pieceSetQueries } from '@/features/piece-sets';
import {
  WorkerGroupsLockReason,
  workerGroupsLock,
} from '@/features/platform-admin';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { apiErrors } from '@/lib/api-errors';
import { cn } from '@/lib/utils';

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

export function ProjectSettings({
  project,
  header,
  backTo,
}: ProjectSettingsProps) {
  const { platform } = platformHooks.useCurrentPlatform();
  const pieceSetsQuery = pieceSetQueries.usePieceSets({
    limit: PIECE_SETS_LIMIT,
  });
  const assignedPieceSet = pieceSetQueries.usePieceSet(
    project.pieceSetId ?? '',
  );
  const connectionsQuery = globalConnectionsQueries.useGlobalConnections({
    request: { limit: 9999 },
    extraKeys: [],
  });
  const piecesUsed = platform.plan.managePiecesEnabled;
  const connectionsUsed = platform.plan.globalConnectionsEnabled;
  const failed =
    (piecesUsed && pieceSetsQuery.isError) ||
    (connectionsUsed && connectionsQuery.isError);
  const waiting =
    (piecesUsed && pieceSetsQuery.isLoading) ||
    (connectionsUsed && connectionsQuery.isLoading);

  if (failed || waiting) {
    return (
      <AdminPage>
        {header}
        {failed ? (
          <DataFetchErrorState
            entity={t('project settings')}
            onRetry={() =>
              Promise.all([
                pieceSetsQuery.refetch(),
                connectionsQuery.refetch(),
              ])
            }
            className={adminSurface.card}
          />
        ) : (
          <ProjectSettingsSkeleton />
        )}
      </AdminPage>
    );
  }
  return (
    <ProjectSettingsForm
      project={project}
      header={header}
      backTo={backTo}
      pieceSets={withAssigned({
        pieceSets: pieceSetsQuery.data?.data ?? [],
        assigned: assignedPieceSet.data,
      })}
      globalConnections={connectionsQuery.data?.data ?? []}
    />
  );
}

export function ProjectSettingsSkeleton() {
  return (
    <div className="flex flex-col gap-6">
      {[4, 3].map((rows, panel) => (
        <SettingsPanel
          key={panel}
          title={<Skeleton className="h-4 w-28 bg-gray-4" />}
          flush
        >
          {Array.from({ length: rows }).map((_, row) => (
            <SettingsRow
              key={row}
              title={<Skeleton className="h-4 w-32 bg-gray-4" />}
              description={<Skeleton className="h-4 w-64 bg-gray-4" />}
            >
              <Skeleton className="h-9 w-80 bg-gray-4" />
            </SettingsRow>
          ))}
        </SettingsPanel>
      ))}
    </div>
  );
}

function ProjectSettingsForm({
  project,
  header,
  backTo,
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
  const { plan } = platform;
  const isTeam = project.type === ProjectType.TEAM;
  const isCloud = edition === ApEdition.CLOUD;
  const planConcurrentJobsLimit = getConcurrentJobsLimitForCloudPlan(plan.plan);
  const concurrentJobsDefault = isCloud
    ? planConcurrentJobsLimit
    : defaultConcurrentJobsLimit;
  const workersLock = workerGroupsLock.reason({ edition, plan });
  const workersLocked = workersLock === WorkerGroupsLockReason.NOT_IN_PLAN;
  const isDefaultProject =
    plan.projectRolesEnabled && platform.defaultProjectIds.includes(project.id);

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
    onSuccess: async ({ failed, movedWaitingRuns }, values) => {
      form.reset(
        projectSettingsForm.keepFailed({
          submitted: values,
          previous: form.formState.defaultValues,
          failed,
        }),
      );
      failed.forEach((field) =>
        form.setValue(field, values[field], { shouldDirty: true }),
      );
      await projectSettingsForm.refreshAfterSave(queryClient);
      if (failed.length > 0) {
        form.setError('root.serverError', {
          type: 'manual',
          message: projectSettingsForm.partialFailureMessage(failed),
        });
        return;
      }
      toast.success(t('Your changes have been saved.'), {
        description:
          movedWaitingRuns > 0
            ? t(
                '{count, plural, =1 {1 waiting run moved with it.} other {# waiting runs moved with it.}}',
                { count: movedWaitingRuns },
              )
            : undefined,
        duration: 3000,
      });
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
              saveControl={AdminControl.PROJECTS_SETTINGS_SUBMIT}
              className="md:pl-16"
              onDiscard={() => form.reset()}
            />
          }
        >
          {header}
          <SettingsPanel title={t('General')} flush>
            <PlanLockLine
              line={generalLockLine({
                embedding: !plan.embeddingEnabled,
                environments: !plan.environmentsEnabled,
              })}
            />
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
              render={(field, fieldState) => (
                <Input
                  {...field}
                  aria-label={t('Project name')}
                  aria-invalid={fieldState.invalid}
                />
              )}
            />
            <FieldRow
              name="externalId"
              title={t('External ID')}
              description={t(
                'Used to identify the project based on your SaaS ID',
              )}
              locked={!plan.embeddingEnabled}
              rules={{
                validate: (value) =>
                  projectSettingsForm.validateExternalId({
                    value,
                    saved: project.externalId ?? '',
                  }),
              }}
              render={(field, fieldState) => (
                <Input
                  {...field}
                  aria-label={t('External ID')}
                  aria-invalid={fieldState.invalid}
                  placeholder={t('org-3412321')}
                  disabled={!plan.embeddingEnabled}
                />
              )}
            />
            {isTeam && plan.projectRolesEnabled && (
              <SwitchRow
                name="isDefault"
                title={t('Default project')}
                description={t('All new members join this project as Editors.')}
                locked={false}
              />
            )}
            <SwitchRow
              name="sensitive"
              title={t('Sensitive project')}
              description={t(
                'When enabled, publishing flows in this project requires approval.',
              )}
              locked={!plan.environmentsEnabled}
              control={AdminControl.PROJECTS_SENSITIVE_TOGGLE}
            />
          </SettingsPanel>

          <SettingsPanel title={t('Pieces and runs')} flush>
            <PlanLockLine
              line={piecesLockLine({
                pieces: !plan.managePiecesEnabled,
                workers: workersLocked,
              })}
            />
            <FieldRow
              name="pieceSetId"
              title={t('Piece set')}
              description={t(
                'Which pieces, actions and triggers this project can use.',
              )}
              locked={!plan.managePiecesEnabled}
              render={(field) =>
                plan.managePiecesEnabled ? (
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
            {(workersLock === null || workersLocked) && (
              <FieldRow
                name="workerGroupId"
                title={t('Worker group')}
                description={t(
                  "Where this project's flows run, unless a flow has its own group.",
                )}
                locked={workersLocked}
                render={(field) =>
                  workersLocked ? (
                    <SelectTrigger disabled>
                      {t('Shared workers')}
                    </SelectTrigger>
                  ) : (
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
                  )
                }
              />
            )}
            {workersLock !== null && (
              <FieldRow
                name="maxConcurrentJobs"
                title={t('Max concurrent jobs')}
                description={
                  isRateLimiterEnabled === false
                    ? t(
                        'The rate limiting feature is disabled. Enable the PROJECT_RATE_LIMITER_ENABLED environment variable to use this feature.',
                      )
                    : isCloud
                    ? t(
                        'Maximum number of flows that can run at the same time for this project, up to the {value} allowed by your plan',
                        { value: planConcurrentJobsLimit },
                      )
                    : t(
                        'Maximum number of flows that can run at the same time for this project',
                      )
                }
                rules={{ validate: projectSettingsForm.validateWholeNumber }}
                render={(field, fieldState) => (
                  <NumberInput
                    field={field}
                    invalid={fieldState.invalid}
                    label={t('Max concurrent jobs')}
                    placeholder={
                      concurrentJobsDefault
                        ? t('Default ({value})', {
                            value: concurrentJobsDefault,
                          })
                        : t('Default')
                    }
                    max={isCloud ? planConcurrentJobsLimit : null}
                    disabled={isRateLimiterEnabled === false}
                  />
                )}
              />
            )}
            {plan.billedTeamProjectsLimit !== 0 && (
              <FieldRow
                name="activeFlowsLimit"
                title={t('Active flows limit')}
                description={t(
                  'Maximum number of enabled flows in this project. Leave empty for no limit.',
                )}
                rules={{ validate: projectSettingsForm.validateWholeNumber }}
                render={(field, fieldState) => (
                  <NumberInput
                    field={field}
                    invalid={fieldState.invalid}
                    label={t('Active flows limit')}
                    placeholder={t('Unlimited')}
                    max={null}
                    disabled={false}
                  />
                )}
              />
            )}
          </SettingsPanel>

          {plan.globalConnectionsEnabled && (
            <SettingsPanel title={t('Global connections')} flush>
              <FieldRow
                name="globalConnectionExternalIds"
                title={t('Shared with this project')}
                below={<GlobalConnectionWarning />}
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
                    navigate(backTo);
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
  below,
  locked = false,
  rules,
  render,
}: {
  name: TName;
  title: string;
  description?: ReactNode;
  below?: ReactNode;
  locked?: boolean;
  rules?: ControllerProps<ProjectSettingsValues, TName>['rules'];
  render: (
    field: ControllerRenderProps<ProjectSettingsValues, TName>,
    fieldState: ControllerFieldState,
  ) => ReactNode;
}) {
  return (
    <SettingsRow
      title={title}
      description={description && <Description>{description}</Description>}
      className={cn('[&>div]:items-start', locked && 'opacity-60')}
    >
      <div className="flex w-full flex-col gap-3 sm:w-80">
        <FormField<ProjectSettingsValues, TName>
          name={name}
          rules={rules}
          render={({ field, fieldState }) => (
            <FormItem className="flex flex-col gap-1.5">
              {render(field, fieldState)}
              <FormMessage />
            </FormItem>
          )}
        />
        {below}
      </div>
    </SettingsRow>
  );
}

function SwitchRow({
  name,
  title,
  description,
  locked,
  control,
}: {
  name: 'isDefault' | 'sensitive';
  title: string;
  description: string;
  locked: boolean;
  control?: AdminControl;
}) {
  return (
    <SettingsRow
      title={title}
      description={<Description>{description}</Description>}
      className={cn(locked && 'opacity-60')}
    >
      <FormField<ProjectSettingsValues, typeof name>
        name={name}
        render={({ field }) => (
          <Switch
            {...adminControl(control)}
            aria-label={title}
            checked={field.value}
            onCheckedChange={field.onChange}
            disabled={locked}
          />
        )}
      />
    </SettingsRow>
  );
}

function withAssigned({
  pieceSets,
  assigned,
}: {
  pieceSets: PieceSet[];
  assigned: PieceSet | undefined;
}): PieceSet[] {
  if (!assigned || pieceSets.some((pieceSet) => pieceSet.id === assigned.id)) {
    return pieceSets;
  }
  return [...pieceSets, assigned];
}

function Description({ children }: { children: ReactNode }) {
  return <span className="block max-w-md">{children}</span>;
}

function PlanLockLine({ line }: { line: string | null }) {
  if (line === null) {
    return null;
  }
  return (
    <div
      role="status"
      className="flex items-center gap-2 bg-gray-2 px-5 py-3 text-sm text-gray-11"
    >
      <Lock className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{line}</span>
      <SelfServeTrialSalesLink
        locationInWebApp={SalesLinkLocationInWebApp.LOCKED_FEATURE}
        variant="link"
        size="sm"
        className="h-auto p-0 text-gray-12"
      />
    </div>
  );
}

function generalLockLine({
  embedding,
  environments,
}: {
  embedding: boolean;
  environments: boolean;
}): string | null {
  if (embedding && environments) {
    return t("External IDs and sensitive projects aren't in your plan.");
  }
  if (embedding) {
    return t("External IDs aren't in your plan.");
  }
  return environments ? t("Sensitive projects aren't in your plan.") : null;
}

function piecesLockLine({
  pieces,
  workers,
}: {
  pieces: boolean;
  workers: boolean;
}): string | null {
  if (pieces && workers) {
    return t("Piece sets and worker groups aren't in your plan.");
  }
  if (pieces) {
    return t("Piece sets aren't in your plan.");
  }
  return workers ? t("Worker groups aren't in your plan.") : null;
}

function NumberInput({
  field,
  invalid,
  label,
  placeholder,
  max,
  disabled,
}: {
  field: ControllerRenderProps<
    ProjectSettingsValues,
    'maxConcurrentJobs' | 'activeFlowsLimit'
  >;
  invalid: boolean;
  label: string;
  placeholder: string;
  max: number | null;
  disabled: boolean;
}) {
  return (
    <Input
      type="number"
      min={1}
      max={max ?? undefined}
      aria-label={label}
      aria-invalid={invalid}
      placeholder={placeholder}
      value={field.value ?? ''}
      onChange={(e) => {
        const value = e.target.value === '' ? null : Number(e.target.value);
        field.onChange(
          value !== null && max !== null ? Math.min(value, max) : value,
        );
      }}
      onBlur={field.onBlur}
      disabled={disabled}
    />
  );
}

type ProjectSettingsProps = {
  project: ProjectWithLimits;
  header: ReactNode;
  backTo: string;
};

type ProjectSettingsFormProps = ProjectSettingsProps & {
  pieceSets: PieceSet[];
  globalConnections: AppConnectionWithoutSensitiveData[];
};
