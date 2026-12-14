import { isNil, Permission } from '@activepieces/core-utils';
import {
  ApFlagId,
  InvitationType,
  PlatformRole,
  ProjectType,
  UserInvitationWithLink,
} from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { CopyIcon, DownloadIcon } from 'lucide-react';
import React, { useCallback, useState } from 'react';
import { ErrorBoundary } from 'react-error-boundary';
import { useForm } from 'react-hook-form';
import { useLocation } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';

import { CopyToClipboardInput } from '@/components/custom/clipboard/copy-to-clipboard';
import { clipboardUtils } from '@/components/custom/clipboard/use-copy-to-clipboard';
import { FailureAlert } from '@/components/custom/failure-alert';
import { useEmbedding } from '@/components/providers/embed-provider';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField, FormItem, Form, FormMessage } from '@/components/ui/form';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import { internalErrorMessage } from '@/components/ui/sonner';
import { useSeatLimitGuard } from '@/features/billing';
import { userInvitationApi } from '@/features/members/api/user-invitation';
import { PlatformRoleSelect } from '@/features/members/components/platform-role-select';
import { ProjectRoleSelect } from '@/features/members/components/project-role-select';
import { membersProject } from '@/features/members/hooks/members-project';
import { projectMembersHooks } from '@/features/members/hooks/project-members-hooks';
import { inviteDefaults } from '@/features/members/lib/invite-defaults';
import { platformUserHooks } from '@/features/platform-admin/hooks/platform-user-hooks';
import { projectCollectionUtils } from '@/features/projects/stores/project-collection';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { flagsHooks } from '@/hooks/flags-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { HttpError } from '@/lib/api';
import { apiErrors } from '@/lib/api-errors';
import { sharedFailureReason } from '@/lib/bulk-delete-failure-toast';
import { errorReporting } from '@/lib/error-reporting';
import { formatUtils } from '@/lib/format-utils';
import { runEach, RunEachResult } from '@/lib/run-each';

import { userInvitationsHooks } from '../../hooks/user-invitations-hooks';
import { InviteRewardHint } from '../invite-reward/invite-reward-hint';

import { DefaultProjectsNote } from './default-projects-note';
import { InvitedProjectSelect } from './invited-project-select';
import { NoTeamProjectsState } from './no-team-projects-state';
import { ExistingEmailStatus } from './types';
import { UserSuggestionsPopover } from './user-suggestions-popover';

const buildInvalidEmailsMessage = (emails: string[]): string => {
  const maxShown = 3;
  const shown = emails.slice(0, maxShown);
  const remaining = emails.length - maxShown;
  if (remaining > 0) {
    return t('Fix invalid emails {list} and {count} more', {
      list: shown.join(', '),
      count: remaining,
    });
  }
  if (shown.length === 1) {
    return t('Fix invalid email {email}', { email: shown[0] });
  }
  const last = shown.pop();
  return t('Fix invalid emails {list} and {last}', {
    list: shown.join(', '),
    last,
  });
};

const FormSchema = z.object({
  emails: z.array(z.string()).superRefine((emails, ctx) => {
    if (emails.length === 0) return;
    const invalidEmails = emails.filter(
      (email) => !formatUtils.emailRegex.test(email.trim()),
    );
    if (invalidEmails.length === 0) return;
    ctx.addIssue({
      code: 'custom',
      message: buildInvalidEmailsMessage(invalidEmails),
    });
  }),
  type: z.enum(InvitationType, {
    message: t('Please select invitation type'),
  }),
  platformRole: z.enum(PlatformRole, {
    message: t('Please select platform role'),
  }),
  projectRole: z.string().optional(),
  projectId: z.string().optional(),
});

type FormSchema = z.infer<typeof FormSchema>;

export const InviteUserDialog = (props: InviteUserDialogProps) => (
  <ErrorBoundary
    onError={(error, info) =>
      errorReporting.report({
        error,
        componentStack: info.componentStack,
        source: 'react-error-boundary',
      })
    }
    fallbackRender={() => (
      <InviteUserDialogFallback open={props.open} setOpen={props.setOpen} />
    )}
  >
    <InviteUserDialogInternal {...props} />
  </ErrorBoundary>
);

const InviteUserDialogInternal = ({
  open,
  setOpen,
  onInviteSuccess,
}: InviteUserDialogProps) => {
  const { embedState } = useEmbedding();
  const [invitationResults, setInvitationResults] = useState<
    UserInvitationWithLink[]
  >([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [failedInvitations, setFailedInvitations] = useState<
    FailedInvitation[]
  >([]);
  const { platform, refetch: refetchPlatform } =
    platformHooks.useCurrentPlatform();
  const { activeDefaultProjectIds, personalProjectsActive } =
    platformHooks.useNewMemberSettings();
  const { data: teamProjects } = projectCollectionUtils.useAllPlatformProjects({
    type: [ProjectType.TEAM],
  });
  const { handleSeatLimitError, ensureSeatsAvailable, seatLimitDialog } =
    useSeatLimitGuard();
  const { data: isSmtpConfigured } = flagsHooks.useFlag<boolean>(
    ApFlagId.SMTP_CONFIGURED,
  );
  const project = membersProject.useProjectOrNull();
  const scopedProject = membersProject.useScoped();
  const { refetch } = userInvitationsHooks.useInvitations({
    projectId: project?.type === ProjectType.TEAM ? project.id : null,
  });
  const { checkAccess } = useAuthorization();
  const location = useLocation();
  const isPlatformPage =
    scopedProject === null && location.pathname.includes('/platform/');
  const userHasPermissionToInviteUser = checkAccess(
    Permission.WRITE_INVITATION,
  );
  const { data: platformUsersData } = platformUserHooks.useUsers();
  const platformUserEmails = new Set(
    platformUsersData?.data.map((u) => u.email.toLowerCase()) ?? [],
  );
  const { projectMembers } = projectMembersHooks.useProjectMembers();
  const projectMemberEmails = new Set(
    projectMembers?.map((m) => m.user.email.toLowerCase()) ?? [],
  );

  const resultsWithLinks = invitationResults.filter((r) => r.link);
  const hasLinks = resultsWithLinks.length > 0;
  const addedMembersCount = invitationResults.filter((result) =>
    wasAddedNow({ result }),
  ).length;

  const { mutate, isPending, variables } = useMutation<
    RunEachResult<string, UserInvitationWithLink>,
    HttpError,
    FormSchema
  >({
    mutationFn: (data) =>
      runEach(data.emails, (email) =>
        data.type === InvitationType.PLATFORM || isNil(project)
          ? userInvitationApi.invite({
              email: email.trim().toLowerCase(),
              type: InvitationType.PLATFORM,
              platformRole: data.platformRole,
              ...invitedProjectFields({
                data,
                projectRolesEnabled: platform.plan.projectRolesEnabled,
                personalProjectsActive,
              }),
            })
          : userInvitationApi.invite({
              email: email.trim().toLowerCase(),
              type: data.type,
              projectRole: data.projectRole!,
              projectId: project.id,
            }),
      ),
    onSuccess: ({ done, failed }) => {
      const results = done.map(({ value }) => value);
      const merged = withRetried({ previous: invitationResults, results });
      const addedCount = merged.filter((result) =>
        wasAddedNow({ result }),
      ).length;
      const invitedCount = merged.filter((r) => r.link).length;

      if (failed.length > 0) {
        if (results.length > 0) {
          refetch();
          refetchPlatform().catch(() => undefined);
          onInviteSuccess?.();
        }
        setInvitationResults(merged);
        setFailedInvitations(
          failed.map(({ item, error }) => ({
            email: item,
            reason: apiErrors.userFacingMessage(error, internalErrorMessage()),
          })),
        );
        form.setValue(
          'emails',
          failed.map(({ item }) => item),
        );
        failed.some(
          ({ error }) => error instanceof Error && handleSeatLimitError(error),
        );
        if (results.length > 0) {
          toast.error(
            t("Couldn't invite {failed} of {total}", {
              failed: failed.length,
              total: merged.length + failed.length,
            }),
            { description: sharedFailureReason(failed), duration: 4000 },
          );
        }
        return;
      }

      setFailedInvitations([]);
      if (invitedCount > 0 || hasLinks) {
        setInvitationResults(merged);
      } else {
        setOpen(false);
        form.reset();
        setInvitationResults([]);
      }

      const toastMessage = buildInviteToast({
        addedCount,
        invitedCount,
        sentCount: merged.length - addedCount - invitedCount,
        projectName: project?.displayName ?? platform.name,
      });
      if (toastMessage) {
        toast.success(toastMessage, { duration: 3000 });
      }
      refetch();
      refetchPlatform().catch(() => undefined);
      onInviteSuccess?.();
    },
    onError: (error) => {
      if (handleSeatLimitError(error)) {
        return;
      }
      form.setError('root.serverError', {
        message: apiErrors.userFacingMessage(error, internalErrorMessage()),
      });
    },
  });

  const form = useForm<FormSchema>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      emails: [],
      type: inviteDefaults.invitationType({
        isPlatformPage,
        projectRolesEnabled: platform.plan.projectRolesEnabled,
        projectType: project?.type ?? null,
      }),
      platformRole: PlatformRole.OPERATOR,
      projectRole: undefined,
      projectId: personalProjectsActive
        ? undefined
        : activeDefaultProjectIds[0],
    },
  });

  const invitationType = form.getValues().type;
  const isPlatformInvite = invitationType === InvitationType.PLATFORM;
  const { data: platformInvitations } =
    platformUserHooks.usePlatformInvitations({
      enabled: open && isPlatformInvite,
    });
  const platformInviteEmails = new Set(
    platformInvitations?.map((invitation) => invitation.email.toLowerCase()) ??
      [],
  );
  const selectedPlatformRole = form.watch('platformRole');
  const enteredEmails = form.watch('emails');
  const visibleFailures = failedInvitations.filter((failure) =>
    enteredEmails.includes(failure.email),
  );
  const sameReason =
    new Set(visibleFailures.map(({ reason }) => reason)).size === 1;
  const failedEmails = new Set(
    visibleFailures.map((failure) => failure.email.trim().toLowerCase()),
  );
  const invitesSomeoneNew =
    enteredEmails.length === 0 ||
    enteredEmails.some(
      (email) => !platformUserEmails.has(email.trim().toLowerCase()),
    );
  const existingEmails = isPlatformInvite
    ? existingPlatformInviteEmails({
        emails: enteredEmails,
        platformUserEmails,
        platformInviteEmails,
      })
    : new Map<string, ExistingEmailStatus>();
  const skippedEmails = new Set(
    [...existingEmails.entries()]
      .filter(([, status]) => status === 'on-platform')
      .map(([email]) => email),
  );
  const everyEmailIsSkipped =
    enteredEmails.length > 0 && skippedEmails.size === enteredEmails.length;
  const selectedProjectId = form.watch('projectId');
  const joinsDefaultProjects =
    invitationType === InvitationType.PROJECT ||
    selectedPlatformRole === PlatformRole.MEMBER;
  const projectMode = invitedProjectMode({
    type: invitationType,
    platformRole: selectedPlatformRole,
    projectRolesEnabled: platform.plan.projectRolesEnabled,
    personalProjectsActive,
  });
  const needsAProjectFirst =
    projectMode === 'required' && teamProjects.length === 0;

  const handleEmailsChange = useCallback(
    (emails: ReadonlyArray<string>) => {
      const filtered = isPlatformInvite
        ? emails
        : emails.filter((e) => !projectMemberEmails.has(e.toLowerCase()));
      form.clearErrors('root.serverError');
      form.setValue('emails', [...filtered]);
      form.trigger('emails');
    },
    [form, isPlatformInvite, projectMemberEmails],
  );

  const onSubmit = (data: FormSchema) => {
    if (data.emails.length === 0) {
      form.setError('emails', {
        type: 'required',
        message: t('Please enter at least one email address'),
      });
      return;
    }

    if (projectMode === 'required' && !data.projectId) {
      form.setError('projectId', {
        type: 'required',
        message: t('Please select a project'),
      });
      return;
    }

    if (
      (data.type === InvitationType.PROJECT ||
        (projectMode !== 'none' && !isNil(data.projectId))) &&
      !data.projectRole
    ) {
      form.setError('projectRole', {
        type: 'required',
        message: t('Please select a project role'),
      });
      return;
    }

    const emailsToInvite = data.emails.filter(
      (email) => !skippedEmails.has(email.trim().toLowerCase()),
    );
    if (emailsToInvite.length === 0) {
      return;
    }

    const newEmailsCount = emailsToInvite.filter((email) => {
      const normalized = email.trim().toLowerCase();
      return (
        !platformUserEmails.has(normalized) && !existingEmails.has(normalized)
      );
    }).length;
    if (newEmailsCount > 0 && !ensureSeatsAvailable(newEmailsCount)) {
      return;
    }

    mutate({ ...data, emails: emailsToInvite });
  };

  const copyAllLinks = () =>
    clipboardUtils.copy({
      value: resultsWithLinks.map((r) => `${r.email}: ${r.link}`).join('\n'),
    });

  const downloadCsv = () => {
    const rows = [
      'email,invitation_link',
      ...resultsWithLinks.map(
        (r) => `${escapeCsvField(r.email)},${escapeCsvField(r.link!)}`,
      ),
    ].join('\n');
    const blob = new Blob([rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'invitations.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (embedState.isEmbedded || !userHasPermissionToInviteUser) {
    return null;
  }

  const dialogTitle = hasLinks
    ? t('Invitation Links')
    : isPlatformInvite
    ? t('Invite to platform')
    : t('Add Members');

  const dialogDescription = getDialogDescription({
    hasLinks,
    addedMembersCount,
    resultsWithLinksCount: resultsWithLinks.length,
    invitationType,
    isSmtpConfigured: isSmtpConfigured ?? false,
    projectName: project?.displayName ?? platform.name,
  });

  return (
    <>
      {
        <Dialog
          open={open}
          modal
          onOpenChange={(open) => {
            if (isPending) {
              return;
            }
            setOpen(open);
            form.reset();
            setInvitationResults([]);
            setFailedInvitations([]);
            setSuggestionsOpen(false);
          }}
        >
          <DialogContent
            className="sm:max-w-[475px]"
            showCloseButton={!isPending}
            onEscapeKeyDown={(e) => {
              if (suggestionsOpen) e.preventDefault();
            }}
          >
            <DialogHeader>
              <DialogTitle>{dialogTitle}</DialogTitle>
              <DialogDescription>{dialogDescription}</DialogDescription>
            </DialogHeader>
            {!hasLinks && <InviteRewardHint />}

            {!hasLinks ? (
              <Form {...form}>
                <form
                  onSubmit={form.handleSubmit(onSubmit)}
                  className="flex min-w-0 flex-col gap-4"
                >
                  <FormField
                    control={form.control}
                    name="emails"
                    render={({ field, fieldState }) => (
                      <FormItem className="grid gap-2">
                        <Label htmlFor="emails">{t('Emails')}</Label>
                        <UserSuggestionsPopover
                          value={field.value}
                          onChange={handleEmailsChange}
                          placeholder={t('Invite users by email')}
                          invitationType={invitationType}
                          onOpenChange={setSuggestionsOpen}
                          existingEmails={existingEmails}
                          invalid={
                            !!fieldState.error || visibleFailures.length > 0
                          }
                          failedEmails={failedEmails}
                        />
                        {existingEmailsMessages({
                          existingEmails,
                          namesProject:
                            projectMode !== 'none' && !isNil(selectedProjectId),
                        }).map((message) => (
                          <p key={message} className="text-xs text-gray-11">
                            {message}
                          </p>
                        ))}
                        <FormMessage />
                        <FailedInvitationsList failed={visibleFailures} />
                      </FormItem>
                    )}
                  />

                  {form.getValues().type === InvitationType.PLATFORM && (
                    <PlatformRoleSelect form={form} />
                  )}
                  {needsAProjectFirst && (
                    <NoTeamProjectsState
                      onCreate={(created) =>
                        form.setValue('projectId', created.id)
                      }
                    />
                  )}
                  {projectMode !== 'none' && !needsAProjectFirst && (
                    <>
                      <FormField
                        control={form.control}
                        name="projectId"
                        render={({ field }) => (
                          <FormItem className="grid gap-3">
                            <Label>
                              {projectMode === 'optional'
                                ? t('Project (optional)')
                                : t('Project')}
                            </Label>
                            <InvitedProjectSelect
                              value={field.value}
                              onValueChange={field.onChange}
                              allowNone={projectMode === 'optional'}
                            />
                            {projectMode === 'required' && (
                              <p className="text-xs text-gray-11">
                                {t(
                                  'Personal projects are off, so pick a project for them to start in.',
                                )}
                              </p>
                            )}
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      {(projectMode === 'required' ||
                        !isNil(selectedProjectId)) && (
                        <ProjectRoleSelect form={form} />
                      )}
                    </>
                  )}
                  {form.getValues().type === InvitationType.PROJECT && (
                    <ProjectRoleSelect form={form} />
                  )}
                  {joinsDefaultProjects && (
                    <DefaultProjectsNote
                      invitedProjectId={
                        invitationType === InvitationType.PROJECT
                          ? project?.id
                          : selectedProjectId
                      }
                      includesPersonalProject={isPlatformInvite}
                      invitesSomeoneNew={invitesSomeoneNew}
                    />
                  )}

                  {form.formState.errors.root?.serverError && (
                    <FailureAlert
                      title={t('couldntSendInvites', {
                        count: variables?.emails.length ?? 1,
                      })}
                      reason={form.formState.errors.root.serverError.message}
                    />
                  )}
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button
                        type="button"
                        variant={'outline'}
                        disabled={isPending}
                      >
                        {t('Cancel')}
                      </Button>
                    </DialogClose>
                    <Button
                      type="submit"
                      loading={isPending}
                      loadingText={
                        isPlatformInvite ? t('Inviting…') : t('Adding…')
                      }
                      disabled={needsAProjectFirst || everyEmailIsSkipped}
                      {...adminControl(AdminControl.USERS_INVITE_SUBMIT)}
                    >
                      {isPlatformInvite ? t('Invite') : t('Add')}
                    </Button>
                  </DialogFooter>
                </form>
              </Form>
            ) : (
              <div className="flex flex-col gap-3">
                {visibleFailures.length > 0 && (
                  <FailureAlert
                    title={
                      sameReason
                        ? t("Couldn't invite {email}", {
                            email: visibleFailures
                              .map(({ email }) => email)
                              .join(', '),
                          })
                        : t('couldntSendInvites', {
                            count: visibleFailures.length,
                          })
                    }
                    reason={
                      sameReason ? (
                        visibleFailures[0].reason
                      ) : (
                        <FailedInvitationsList failed={visibleFailures} />
                      )
                    }
                    action={
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="border-danger-6 text-danger-12"
                        loading={isPending}
                        onClick={form.handleSubmit(onSubmit)}
                        {...adminControl(AdminControl.USERS_INVITE_SUBMIT)}
                      >
                        {t('Try again')}
                      </Button>
                    }
                  />
                )}
                <ScrollArea className="max-h-[300px]">
                  <div className="flex flex-col gap-3">
                    {resultsWithLinks.map((result) => (
                      <div key={result.id} className="flex flex-col gap-1">
                        <Label className="text-sm">{result.email}</Label>
                        <CopyToClipboardInput
                          useInput={true}
                          textToCopy={result.link!}
                          controlId={AdminControl.USERS_INVITE_LINK_COPY}
                        />
                      </div>
                    ))}
                  </div>
                </ScrollArea>
                {resultsWithLinks.length > 1 && (
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={copyAllLinks}
                      {...adminControl(AdminControl.USERS_INVITE_ALL_COPY)}
                    >
                      <CopyIcon height={15} width={15} />
                      {t('Copy All')}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      className="flex-1"
                      onClick={downloadCsv}
                      {...adminControl(AdminControl.USERS_INVITE_CSV_RUN)}
                    >
                      <DownloadIcon height={15} width={15} />
                      {t('Download CSV')}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </DialogContent>
        </Dialog>
      }
      {seatLimitDialog}
    </>
  );
};

function withRetried({
  previous,
  results,
}: {
  previous: UserInvitationWithLink[];
  results: UserInvitationWithLink[];
}): UserInvitationWithLink[] {
  const retried = new Set(results.map((result) => result.email));
  return [
    ...previous.filter((result) => !retried.has(result.email)),
    ...results,
  ];
}

function FailedInvitationsList({ failed }: { failed: FailedInvitation[] }) {
  if (failed.length === 0) {
    return null;
  }
  const rows =
    new Set(failed.map(({ reason }) => reason)).size === 1
      ? [
          {
            email: failed.map(({ email }) => email).join(', '),
            reason: failed[0].reason,
          },
        ]
      : failed;
  return (
    <ul
      className="flex flex-col gap-1 text-sm text-danger-11"
      aria-live="polite"
    >
      {rows.map((failure) => (
        <li key={failure.email} className="break-words">
          {t("Couldn't invite {email}. {reason}", {
            email: failure.email,
            reason: failure.reason,
          })}
        </li>
      ))}
    </ul>
  );
}

function wasAddedNow({ result }: WasAddedNowParams): boolean {
  return result.addedNow === true;
}

function invitedProjectMode({
  type,
  platformRole,
  projectRolesEnabled,
  personalProjectsActive,
}: InvitedProjectModeParams): InvitedProjectMode {
  if (
    type !== InvitationType.PLATFORM ||
    platformRole !== PlatformRole.MEMBER ||
    !projectRolesEnabled
  ) {
    return 'none';
  }
  return personalProjectsActive ? 'optional' : 'required';
}

function existingPlatformInviteEmails({
  emails,
  platformUserEmails,
  platformInviteEmails,
}: ExistingPlatformInviteEmailsParams): Map<string, ExistingEmailStatus> {
  return new Map(
    emails.flatMap((email): [string, ExistingEmailStatus][] => {
      const normalized = email.trim().toLowerCase();
      if (platformUserEmails.has(normalized)) {
        return [[normalized, 'on-platform']];
      }
      if (platformInviteEmails.has(normalized)) {
        return [[normalized, 'already-invited']];
      }
      return [];
    }),
  );
}

function existingEmailsMessages({
  existingEmails,
  namesProject,
}: ExistingEmailsMessagesParams): string[] {
  const entries = [...existingEmails.entries()];
  const alreadyInvited = entries
    .filter(([, status]) => status === 'already-invited')
    .map(([email]) => email);
  const onPlatform = entries
    .filter(([, status]) => status === 'on-platform')
    .map(([email]) => email);
  return [
    alreadyInvited.length > 0
      ? t('reinviteReplacesInvite', {
          count: alreadyInvited.length,
          list: alreadyInvited.join(', '),
          namesProject: String(namesProject),
        })
      : null,
    onPlatform.length > 0
      ? t('alreadyOnPlatformNotInvited', {
          count: onPlatform.length,
          list: onPlatform.join(', '),
        })
      : null,
  ].filter((message) => message !== null);
}

function invitedProjectFields({
  data,
  projectRolesEnabled,
  personalProjectsActive,
}: InvitedProjectFieldsParams): { projectId?: string; projectRole?: string } {
  const mode = invitedProjectMode({
    type: data.type,
    platformRole: data.platformRole,
    projectRolesEnabled,
    personalProjectsActive,
  });
  if (mode === 'none' || isNil(data.projectId)) {
    return {};
  }
  return { projectId: data.projectId, projectRole: data.projectRole };
}

function getDialogDescription({
  hasLinks,
  addedMembersCount,
  resultsWithLinksCount,
  invitationType,
  isSmtpConfigured,
  projectName,
}: {
  hasLinks: boolean;
  addedMembersCount: number;
  resultsWithLinksCount: number;
  invitationType: InvitationType;
  isSmtpConfigured: boolean;
  projectName: string;
}): string {
  if (hasLinks) {
    const addedPrefix =
      addedMembersCount > 0
        ? t('membersAddedImmediately', {
            count: addedMembersCount,
            projectName,
          }) + ' '
        : '';
    const linkText =
      resultsWithLinksCount === 1
        ? t(
            'Please copy the link below and share it with the user you want to invite. The invitation expires in 7 days.',
          )
        : t(
            'Please copy the links below and share them with the users you want to invite. The invitations expire in 7 days.',
          );
    return addedPrefix + linkText;
  }

  if (invitationType === InvitationType.PLATFORM) {
    const base = t(
      'Invite team members to collaborate and build amazing flows together.',
    );
    return isSmtpConfigured
      ? base
      : base +
          ' ' +
          t(
            'Invitations will be shared via link since email is not configured.',
          );
  }

  return isSmtpConfigured
    ? t(
        'Platform members get instant access. New users will receive an invitation email.',
      )
    : t(
        'Platform members get instant access. New users will need to visit the invitation link.',
      );
}

function buildInviteToast({
  addedCount,
  invitedCount,
  sentCount,
  projectName,
}: {
  addedCount: number;
  invitedCount: number;
  sentCount: number;
  projectName: string;
}): React.ReactNode | null {
  const lines: string[] = [];
  if (addedCount > 0) {
    lines.push(t('membersAddedCount', { count: addedCount, projectName }));
  }
  if (invitedCount > 0) {
    lines.push(t('invitationsLinkCount', { count: invitedCount }));
  }
  if (sentCount > 0) {
    lines.push(t('invitationsSentCount', { count: sentCount }));
  }
  if (lines.length === 0) {
    return null;
  }
  return (
    <span>
      {lines.map((line, i) => (
        <React.Fragment key={i}>
          {i > 0 && <br />}
          {line}
        </React.Fragment>
      ))}
    </span>
  );
}
const escapeCsvField = (value: string) => `"${value.replace(/"/g, '""')}"`;

function InviteUserDialogFallback({
  open,
  setOpen,
}: {
  open: boolean;
  setOpen: (_open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-[420px]">
        <DialogHeader>
          <DialogTitle>{t('Something went wrong')}</DialogTitle>
          <DialogDescription>
            {t(
              'An unexpected error occurred and this page could not be displayed. Your data is safe. Please reload the page to continue.',
            )}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" onClick={() => window.location.reload()}>
            {t('Reload page')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type InviteUserDialogProps = {
  open: boolean;
  setOpen: (_open: boolean) => void;
  onInviteSuccess?: () => void;
};

type InvitedProjectMode = 'none' | 'optional' | 'required';

type InvitedProjectModeParams = {
  type: InvitationType;
  platformRole: PlatformRole;
  projectRolesEnabled: boolean;
  personalProjectsActive: boolean;
};

type ExistingEmailsMessagesParams = {
  existingEmails: Map<string, ExistingEmailStatus>;
  namesProject: boolean;
};

type ExistingPlatformInviteEmailsParams = {
  emails: string[];
  platformUserEmails: Set<string>;
  platformInviteEmails: Set<string>;
};

type InvitedProjectFieldsParams = {
  data: FormSchema;
  projectRolesEnabled: boolean;
  personalProjectsActive: boolean;
};

type FailedInvitation = {
  email: string;
  reason: string;
};

type WasAddedNowParams = {
  result: UserInvitationWithLink;
};
