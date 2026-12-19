import { isNil, SAFE_STRING_PATTERN, tryCatch } from '@activepieces/core-utils';
import {
  ApEdition,
  ApFlagId,
  getConcurrentJobsLimitForCloudPlan,
  PlatformRole,
  ProjectType,
  ProjectWithLimits,
} from '@activepieces/shared';
import { t } from 'i18next';
import { ArrowUpRight } from 'lucide-react';
import { ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import {
  Navigate,
  useNavigate,
  useParams,
  useSearchParams,
} from 'react-router-dom';
import { toast } from 'sonner';

import { AlertsSettings } from '@/app/components/project-settings/alerts';
import { EnvironmentSettings } from '@/app/components/project-settings/environment';
import { projectSettingsFormDefaults } from '@/app/components/project-settings/form-defaults';
import { FormValues } from '@/app/components/project-settings/general';
import { MembersSettings } from '@/app/components/project-settings/members';
import { PiecesSettings } from '@/app/components/project-settings/pieces';
import {
  SettingsBadge,
  SettingsPage,
  SettingsPageHeader,
  SettingsRow,
  SettingsSection,
  settingsInputClass,
} from '@/app/components/settings';
import { useSettingsCrumb } from '@/app/components/settings/settings-header-bar';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import { internalErrorMessage } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import { workerGroupsLock } from '@/features/platform-admin';
import { projectCollectionUtils } from '@/features/projects';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { api } from '@/lib/api';
import { authenticationSession } from '@/lib/authentication-session';
import { cn } from '@/lib/utils';

export default function PlatformProjectPage() {
  const { projectId } = useParams();
  const { data: projects } = projectCollectionUtils.useAllPlatformProjects();
  const project = projects.find((candidate) => candidate.id === projectId);
  useSettingsCrumb(project?.displayName);

  if (isNil(project)) {
    return <Navigate to="/platform/projects" replace />;
  }
  return <ProjectSettings key={project.id} project={project} />;
}

function ProjectSettings({ project }: { project: ProjectWithLimits }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { project: currentProject } =
    projectCollectionUtils.useCurrentProject();
  const isCurrent = currentProject.id === project.id;

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: 'general', label: t('General') },
    ...(project.type === ProjectType.TEAM
      ? [
          {
            id: 'members' as const,
            label: t('Members'),
            count: project.analytics.totalUsers,
          },
        ]
      : []),
    { id: 'alerts', label: t('Alert emails') },
    { id: 'pieces', label: t('Pieces') },
    { id: 'environment', label: t('Environment') },
  ];
  const requested = searchParams.get('tab');
  const activeTab: TabId =
    tabs.find((tab) => tab.id === requested)?.id ?? 'general';

  const openProject = async () => {
    await projectCollectionUtils.setCurrentProject(project.id);
    navigate(authenticationSession.appendProjectRoutePrefix('/automations'));
  };

  return (
    <SettingsPage width="form">
      <div className="flex flex-col">
        <SettingsPageHeader
          back={{ label: t('Projects'), to: '/platform/projects' }}
          title={project.displayName}
          badge={
            <SettingsBadge>
              {project.type === ProjectType.TEAM ? t('Team') : t('Personal')}
            </SettingsBadge>
          }
          actions={
            <Button
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 rounded-lg border-gray-6 bg-panel px-3 shadow-panel"
              onClick={openProject}
            >
              <ArrowUpRight className="size-4" />
              {t('Open project')}
            </Button>
          }
        />
        <nav
          role="tablist"
          className="mt-6 flex h-9 items-stretch gap-5 border-b border-gray-5"
        >
          {tabs.map((tab) => {
            const active = tab.id === activeTab;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() =>
                  setSearchParams(
                    (prev) => {
                      const next = new URLSearchParams(prev);
                      if (tab.id === 'general') next.delete('tab');
                      else next.set('tab', tab.id);
                      return next;
                    },
                    { replace: true }
                  )
                }
                className={cn(
                  '-mb-px flex items-center gap-1.5 border-b-2 text-sm leading-5',
                  active
                    ? 'border-gray-12 font-medium text-gray-12'
                    : 'border-transparent text-gray-11 hover:text-gray-12'
                )}
              >
                {tab.label}
                {!isNil(tab.count) && (
                  <span className="rounded-md border border-gray-6 bg-gray-2 px-1.5 text-xs leading-4 font-medium text-gray-11 tabular-nums">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>
      {activeTab === 'general' ? (
        <GeneralTab project={project} isCurrent={isCurrent} />
      ) : (
        <OtherTab tab={activeTab} isCurrent={isCurrent} />
      )}
    </SettingsPage>
  );
}

function GeneralTab({
  project,
  isCurrent,
}: {
  project: ProjectWithLimits;
  isCurrent: boolean;
}) {
  const navigate = useNavigate();
  const { platform } = platformHooks.useCurrentPlatform();
  const platformRole = userHooks.getCurrentUserPlatformRole();
  const isAdmin = platformRole === PlatformRole.ADMIN;
  const { data: edition } = flagsHooks.useFlag<ApEdition>(ApFlagId.EDITION);
  const { data: isRateLimiterEnabled } = flagsHooks.useFlag<boolean>(
    ApFlagId.PROJECT_RATE_LIMITER_ENABLED
  );
  const { data: defaultConcurrentJobsLimit } = flagsHooks.useFlag<number>(
    ApFlagId.DEFAULT_CONCURRENT_JOBS_LIMIT
  );
  const isCloud = edition === ApEdition.CLOUD;
  const planConcurrentJobsLimit = getConcurrentJobsLimitForCloudPlan(
    platform.plan.plan
  );
  const concurrentJobsDefault = isCloud
    ? planConcurrentJobsLimit
    : defaultConcurrentJobsLimit;

  const form = useForm<FormValues>({
    defaultValues: projectSettingsFormDefaults(project),
  });
  const { register, watch, setValue, formState } = form;

  const show = {
    name: project.type === ProjectType.TEAM,
    externalId: platform.plan.embeddingEnabled && isAdmin,
    sensitive: platform.plan.environmentsEnabled,
    maxConcurrentJobs:
      workerGroupsLock.reason({ edition, plan: platform.plan }) !== null &&
      isAdmin,
    activeFlowsLimit: platform.plan.billedTeamProjectsLimit !== 0 && isAdmin,
  };

  const save = form.handleSubmit(async (values) => {
    const activeFlowsLimitChanged =
      (values.activeFlowsLimit ?? null) !==
      (project.plan?.activeFlowsLimit ?? null);
    const transaction = projectCollectionUtils.update(project.id, {
      displayName: values.projectName,
      externalId: values.externalId,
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
    toast.success(t('Your changes have been saved.'), { duration: 3000 });
  });

  const numberField = (name: 'maxConcurrentJobs' | 'activeFlowsLimit') =>
    register(name, {
      setValueAs: (value: string | number | null) =>
        value === '' || isNil(value) ? null : Number(value),
    });

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <SettingsSection title={t('Details')}>
        {show.name && (
          <SettingsRow label={t('Project name')} htmlFor="projectName">
            <input
              id="projectName"
              className={settingsInputClass}
              {...register('projectName', {
                pattern: {
                  value: new RegExp(SAFE_STRING_PATTERN),
                  message: t("Names can't contain a dot or slash"),
                },
              })}
            />
          </SettingsRow>
        )}
        {show.externalId && (
          <SettingsRow
            label={t('External ID')}
            htmlFor="externalId"
            description={t(
              'Used to identify the project based on your SaaS ID'
            )}
          >
            <input
              id="externalId"
              placeholder="org-3412321"
              className={settingsInputClass}
              {...register('externalId')}
            />
          </SettingsRow>
        )}
        {show.sensitive && (
          <SettingsRow
            label={t('Sensitive project')}
            htmlFor="sensitive"
            description={t(
              'When enabled, publishing flows in this project requires approval.'
            )}
          >
            <Switch
              id="sensitive"
              checked={!!watch('sensitive')}
              onCheckedChange={(checked) =>
                setValue('sensitive', checked, { shouldDirty: true })
              }
            />
          </SettingsRow>
        )}
      </SettingsSection>
      {(show.maxConcurrentJobs || show.activeFlowsLimit) && (
        <SettingsSection title={t('Limits')}>
          {show.maxConcurrentJobs && (
            <SettingsRow
              label={t('Max concurrent jobs')}
              htmlFor="maxConcurrentJobs"
            >
              <input
                id="maxConcurrentJobs"
                type="number"
                min={1}
                disabled={!isRateLimiterEnabled}
                placeholder={
                  concurrentJobsDefault
                    ? t('Default ({value})', { value: concurrentJobsDefault })
                    : t('Default')
                }
                className={settingsInputClass}
                {...numberField('maxConcurrentJobs')}
              />
            </SettingsRow>
          )}
          {show.activeFlowsLimit && (
            <SettingsRow
              label={t('Active flows limit')}
              htmlFor="activeFlowsLimit"
            >
              <input
                id="activeFlowsLimit"
                type="number"
                min={1}
                placeholder={t('Unlimited')}
                className={settingsInputClass}
                {...numberField('activeFlowsLimit')}
              />
            </SettingsRow>
          )}
        </SettingsSection>
      )}
      {project.type === ProjectType.TEAM && (
        <SettingsSection title={t('Danger zone')} danger>
          <SettingsRow
            label={t('Delete project')}
            description={
              isCurrent
                ? t(
                    "You're in this project. Switch to another one to delete it."
                  )
                : t(
                    "Deletes the project and its {count} flows. This can't be undone.",
                    { count: project.analytics.totalFlows }
                  )
            }
          >
            <ConfirmationDeleteDialog
              title={t('Delete project')}
              message={t(
                'The project and all its data will be permanently deleted.'
              )}
              entityName={project.displayName}
              buttonText={t('Delete project')}
              mutationFn={async () => {
                const failures = await projectCollectionUtils.delete([project]);
                if (failures.length > 0) {
                  throw failures[0].error;
                }
                navigate('/platform/projects');
              }}
            >
              <Button
                type="button"
                variant="destructive"
                size="sm"
                className="h-8 rounded-lg px-3"
                disabled={isCurrent}
              >
                {t('Delete project')}
              </Button>
            </ConfirmationDeleteDialog>
          </SettingsRow>
        </SettingsSection>
      )}
      {formState.isDirty && (
        <div className="sticky bottom-0 -mx-10 -mb-10 flex h-14 items-center justify-end gap-2 border-t border-gray-5 bg-panel px-10">
          <span className="mr-auto text-[13px] text-gray-11">
            {t('Unsaved changes')}
          </span>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => form.reset()}
          >
            {t('Discard')}
          </Button>
          <Button type="submit" size="sm" loading={formState.isSubmitting}>
            {t('Save changes')}
          </Button>
        </div>
      )}
    </form>
  );
}

function OtherTab({ tab, isCurrent }: { tab: TabId; isCurrent: boolean }) {
  if (!isCurrent) {
    return (
      <p className="rounded-[10px] border border-gray-6 px-5 py-4 text-sm text-gray-11">
        {t('Open this project to manage this section.')}
      </p>
    );
  }
  const content: Record<Exclude<TabId, 'general'>, ReactNode> = {
    members: <MembersSettings />,
    alerts: <AlertsSettings />,
    pieces: <PiecesSettings />,
    environment: <EnvironmentSettings />,
  };
  return <div>{content[tab as Exclude<TabId, 'general'>]}</div>;
}

type TabId = 'general' | 'members' | 'alerts' | 'pieces' | 'environment';
