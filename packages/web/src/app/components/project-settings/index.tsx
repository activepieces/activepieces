import { isNil, Permission, tryCatch } from '@activepieces/core-utils';
import { ApFlagId, PlatformRole, ProjectType } from '@activepieces/shared';
import { t } from 'i18next';
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  GitBranch,
  Lock,
  Puzzle,
  Settings,
  Users,
  X,
} from 'lucide-react';
import { ReactNode, useState, useEffect, useRef } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { internalErrorMessage } from '@/components/ui/sonner';
import { alertQueries } from '@/features/alerts';
import { projectCollectionUtils } from '@/features/projects';
import { ApProjectDisplay } from '@/features/projects/components/ap-project-display';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { useIsMobile } from '@/hooks/use-mobile';
import { userHooks } from '@/hooks/user-hooks';
import { api } from '@/lib/api';
import { formatUtils } from '@/lib/format-utils';
import { cn } from '@/lib/utils';

import { AlertsSettings } from './alerts';
import { EnvironmentSettings } from './environment';
import { projectSettingsFormDefaults } from './form-defaults';
import { GeneralSettings, FormValues, projectNameError } from './general';
import { MembersSettings } from './members';
import { PiecesSettings } from './pieces';

export function ProjectSettingsDialog({
  open,
  onClose,
  initialTab = 'general',
}: ProjectSettingsDialogProps) {
  const [pickedTab, setPickedTab] = useState<TabId>(initialTab);
  const [requestedTab, setRequestedTab] = useState<TabId>(initialTab);
  const [showingTab, setShowingTab] = useState(initialTab !== 'general');
  if (initialTab !== requestedTab) {
    setRequestedTab(initialTab);
    setPickedTab(initialTab);
  }
  const isMobile = useIsMobile();
  const { checkAccess } = useAuthorization();
  const { project } = projectCollectionUtils.useCurrentProject();
  const previousOpenRef = useRef(open);

  const { data: showAlerts } = flagsHooks.useFlag(ApFlagId.SHOW_ALERTS);
  const { data: showProjectMembers } = flagsHooks.useFlag(
    ApFlagId.SHOW_PROJECT_MEMBERS,
  );
  const { platform } = platformHooks.useCurrentPlatform();
  const platformRole = userHooks.getCurrentUserPlatformRole();
  const canWriteProject = checkAccess(Permission.WRITE_PROJECT);

  const form = useForm<FormValues>({
    defaultValues: projectSettingsFormDefaults(project),
    disabled: !canWriteProject,
  });

  const [confirmingClose, setConfirmingClose] = useState(false);

  const handleSave = async (values: FormValues) => {
    const nameError =
      project.type === ProjectType.TEAM
        ? projectNameError(values.projectName)
        : undefined;
    if (nameError) {
      setPickedTab('general');
      setShowingTab(true);
      form.setError('projectName', { message: nameError });
      return;
    }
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
    toast.success(t('Your changes have been saved.'), {
      duration: 3000,
    });
    onClose();
  };

  useEffect(() => {
    const dialogJustOpened = open && !previousOpenRef.current;
    if (dialogJustOpened) {
      form.reset(projectSettingsFormDefaults(project));
      setPickedTab(initialTab);
      setShowingTab(initialTab !== 'general');
    }
    previousOpenRef.current = open;
  }, [open, project]);

  const hasGeneralSettings =
    project.type === ProjectType.TEAM ||
    (platform.plan.embeddingEnabled && platformRole === PlatformRole.ADMIN);
  const showMembersTab =
    project.type === ProjectType.TEAM &&
    checkAccess(Permission.READ_PROJECT_MEMBER) &&
    !!showProjectMembers;
  const showAlertsTab = checkAccess(Permission.READ_ALERT) && !!showAlerts;

  const allTabs: Tab[] = [
    {
      id: 'general',
      label: t('General'),
      icon: Settings,
      visible: hasGeneralSettings,
    },
    {
      id: 'members',
      label: t('Members'),
      icon: Users,
      visible: showMembersTab,
    },
    {
      id: 'alerts',
      label: t('Alert emails'),
      icon: Bell,
      visible: showAlertsTab,
      count:
        project.type === ProjectType.TEAM ? <AlertEmailsCount /> : undefined,
    },
    {
      id: 'pieces',
      label: t('Pieces'),
      icon: Puzzle,
      visible: true,
    },
    {
      id: 'environment',
      label: t('Environment'),
      icon: GitBranch,
      visible: checkAccess(Permission.READ_PROJECT_RELEASE),
    },
  ];
  const tabs = allTabs.filter((tab) => tab.visible);
  const activeTab = tabs.find((tab) => tab.id === pickedTab) ?? tabs[0];
  const showMenu = !isMobile || !showingTab;
  const showContent = !isMobile || showingTab;
  const hasUnsavedChanges = form.formState.isDirty && canWriteProject;
  const requestClose = () => {
    if (hasUnsavedChanges) {
      setConfirmingClose(true);
      return;
    }
    onClose();
  };

  const saveBar = (
    <div className="flex h-16 shrink-0 items-center gap-2 border-t border-gray-5 bg-panel px-10 max-md:h-auto max-md:flex-wrap max-md:px-4 max-md:pt-3 max-md:pb-[max(12px,env(safe-area-inset-bottom))]">
      <p className="flex-1 text-[13px] text-gray-11 max-md:basis-full">
        {t('You have unsaved changes.')}
      </p>
      <Button
        variant="outline"
        className="max-md:h-11 max-md:flex-1"
        onClick={() => form.reset(projectSettingsFormDefaults(project))}
      >
        {t('Discard')}
      </Button>
      <Button
        data-testid="project-settings-save"
        className="max-md:h-11 max-md:flex-1"
        loading={form.formState.isSubmitting}
        onClick={form.handleSubmit(handleSave)}
      >
        {t('Save changes')}
      </Button>
    </div>
  );

  const renderTabContent = () => {
    switch (activeTab.id) {
      case 'general':
        return <GeneralSettings form={form} />;
      case 'members':
        return <MembersSettings />;
      case 'alerts':
        return <AlertsSettings />;
      case 'pieces':
        return <PiecesSettings />;
      case 'environment':
        return <EnvironmentSettings />;
    }
  };

  return (
    <Dialog open={open} onOpenChange={requestClose}>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) {
            event.currentTarget.focus();
          }
        }}
        aria-describedby={undefined}
        className="flex h-[700px] max-h-[95vh] w-full max-w-5xl gap-0 overflow-hidden rounded-xl p-0 max-md:top-0 max-md:left-0 max-md:h-dvh max-md:max-h-none max-md:max-w-none max-md:translate-x-0 max-md:translate-y-0 max-md:flex-col max-md:rounded-none max-md:border-0"
      >
        {showMenu && (
          <nav className="flex w-58 shrink-0 flex-col gap-0.5 border-r border-gray-6 bg-gray-3 px-3 py-5 max-md:w-full max-md:flex-1 max-md:border-r-0 max-md:bg-panel max-md:px-4">
            <div className="flex items-center gap-2.5 px-2 pb-4 max-md:px-0">
              <div className="flex min-w-0 flex-1 flex-col">
                <ApProjectDisplay
                  title={
                    project.type === ProjectType.PERSONAL
                      ? t('Personal Project')
                      : project.displayName
                  }
                  icon={project.icon}
                  projectType={project.type}
                  framePersonalIcon
                  containerClassName="gap-2.5"
                  subtitle={t('Project settings')}
                  iconClassName="size-9 rounded-lg text-base font-semibold"
                  lockIconClassName="size-4"
                  titleClassName="text-sm font-semibold leading-[18px]"
                  subtitleClassName="text-xs leading-4 text-gray-11"
                  maxLengthToNotShowTooltip={22}
                />
              </div>
              {isMobile && <CloseButton onClose={requestClose} />}
            </div>
            {tabs.map((tab) => (
              <button
                type="button"
                key={tab.id}
                data-testid={`project-settings-tab-${tab.id}`}
                className={cn(
                  'flex h-[34px] shrink-0 cursor-pointer items-center gap-2.5 rounded-[7px] px-2 text-sm font-medium text-gray-12/80 transition-colors hover:bg-gray-5 max-md:h-12 max-md:rounded-none max-md:border-b max-md:border-gray-5 max-md:px-0 max-md:text-gray-12 max-md:hover:bg-transparent',
                  activeTab.id === tab.id &&
                    'bg-gray-6 text-gray-12 hover:bg-gray-6 max-md:bg-transparent',
                )}
                onClick={() => {
                  setPickedTab(tab.id);
                  setShowingTab(true);
                }}
              >
                <tab.icon className="size-4 shrink-0" strokeWidth={1.75} />
                <span className="flex-1 truncate text-left">{tab.label}</span>
                {tab.count}
                {isMobile && (
                  <ChevronRight className="size-4 shrink-0 text-gray-9" />
                )}
              </button>
            ))}
          </nav>
        )}
        {!showContent && hasUnsavedChanges && saveBar}
        <DialogTitle className="sr-only">{t('Project settings')}</DialogTitle>
        {showContent && (
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-18 shrink-0 items-center justify-between pr-5 pl-10 max-md:h-14 max-md:justify-start max-md:gap-2 max-md:px-2">
              {isMobile && (
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t('Back')}
                  onClick={() => setShowingTab(false)}
                >
                  <ArrowLeft className="size-5" />
                </Button>
              )}
              <h2 className="text-lg font-semibold tracking-[-0.01em]">
                {activeTab.label}
              </h2>
              {!isMobile && <CloseButton onClose={requestClose} />}
            </div>
            <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-10 max-md:px-4">
              {renderTabContent()}
            </div>
            {activeTab.id === 'general' && !canWriteProject && (
              <div className="flex h-14 shrink-0 items-center gap-2 border-t border-gray-5 bg-gray-2 px-10 text-[13px] text-gray-11 max-md:px-4">
                <Lock className="size-3.5" />
                {t('Only project admins can change these settings.')}
              </div>
            )}
            {hasUnsavedChanges && saveBar}
          </div>
        )}
      </DialogContent>
      <ConfirmationDeleteDialog
        open={confirmingClose}
        onOpenChange={setConfirmingClose}
        title={t('Discard unsaved changes?')}
        message={t('Your edits in General will be lost.')}
        buttonText={t('Discard')}
        mutationFn={async () => {
          form.reset(projectSettingsFormDefaults(project));
          onClose();
        }}
      />
    </Dialog>
  );
}

const CloseButton = ({ onClose }: { onClose: () => void }) => (
  <Button
    variant="ghost"
    size="icon-sm"
    aria-label={t('Close')}
    onClick={onClose}
  >
    <X className="size-[18px]" strokeWidth={1.75} />
  </Button>
);

const AlertEmailsCount = () => {
  const { data } = alertQueries.useAlertsEmailList();
  const count = data?.length ?? 0;
  if (count === 0) {
    return null;
  }
  return (
    <span className="text-[13px] font-normal text-gray-10">
      {formatUtils.formatNumber(count)}
    </span>
  );
};

type TabId = 'general' | 'members' | 'alerts' | 'pieces' | 'environment';

type Tab = {
  id: TabId;
  label: string;
  icon: typeof Settings;
  visible: boolean;
  count?: ReactNode;
};

type ProjectSettingsDialogProps = {
  open: boolean;
  onClose: () => void;
  initialTab?: TabId;
};
