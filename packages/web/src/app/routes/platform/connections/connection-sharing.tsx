import { isNil } from '@activepieces/core-utils';
import { ProjectWithLimits } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { Pencil } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FailureAlert } from '@/components/custom/failure-alert';
import { MultiSelectPieceProperty } from '@/components/custom/multi-select-piece-property';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { globalConnectionsMutations } from '@/features/connections';
import { getProjectName } from '@/features/projects';
import { AdminControl, adminControl } from '@/lib/admin-control';

const SharingForm = z.object({
  displayName: z.string(),
  projectIds: z.array(z.string()),
  preSelectForNewProjects: z.boolean(),
});

type SharingForm = z.infer<typeof SharingForm>;

export function EditConnectionSharingDialog({
  onEdit,
  ...sharing
}: EditConnectionSharingDialogProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isSaving && setIsOpen(open)}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="sm"
            aria-label={t('Edit {name}', { name: sharing.currentName })}
            onClick={() => setIsOpen(true)}
            {...adminControl(AdminControl.CONNECTIONS_CONNECTION_EDIT_OPEN)}
          >
            <Pencil className="size-4" />
          </Button>
        </TooltipTrigger>
        <TooltipContent>{t('Edit')}</TooltipContent>
      </Tooltip>
      <DialogContent
        showCloseButton={!isSaving}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <ConnectionSharingForm
          key={isOpen ? 'open' : 'closed'}
          {...sharing}
          onEdit={onEdit}
          onOpenChange={setIsOpen}
          onSavingChange={setIsSaving}
        />
      </DialogContent>
    </Dialog>
  );
}

function ConnectionSharingForm({
  connectionId,
  currentName,
  projectIds,
  preSelectForNewProjects,
  projects,
  onEdit,
  onOpenChange,
  onSavingChange,
}: ConnectionSharingFormProps) {
  const [pendingShare, setPendingShare] = useState<SharingForm | null>(null);
  const form = useForm<SharingForm>({
    resolver: zodResolver(SharingForm),
    mode: 'onChange',
    defaultValues: {
      displayName: currentName,
      projectIds,
      preSelectForNewProjects,
    },
  });
  const { mutate: update, isPending } =
    globalConnectionsMutations.useUpdateGlobalConnection(
      onEdit,
      onOpenChange,
      form,
    );

  const save = (data: SharingForm) => {
    setPendingShare(null);
    onSavingChange(true);
    update(
      { connectionId, currentName, ...data },
      { onSettled: () => onSavingChange(false) },
    );
  };

  const submit = form.handleSubmit((data) => {
    form.clearErrors('root.serverError');
    const access = connectionSharing.addedAccess({
      before: { projectIds, preSelectForNewProjects },
      after: data,
      projects,
    });
    if (access.widens) {
      setPendingShare(data);
      return;
    }
    save(data);
  });

  return (
    <>
        {isNil(pendingShare) ? (
          <>
            <DialogHeader>
              <DialogTitle>{t('Edit connection')}</DialogTitle>
            </DialogHeader>
            <Form {...form}>
              <form onSubmit={submit} className="flex flex-col gap-4">
                <FormField
                  control={form.control}
                  name="displayName"
                  render={({ field }) => (
                    <FormItem className="flex flex-col gap-2">
                      <Label htmlFor="displayName">{t('Name')}</Label>
                      <Input {...field} id="displayName" />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="projectIds"
                  render={({ field }) => (
                    <FormItem className="flex flex-col gap-2">
                      <Label>{t('Projects')}</Label>
                      <MultiSelectPieceProperty
                        placeholder={t('Select projects')}
                        options={projects.map((project) => ({
                          value: project.id,
                          label: getProjectName(project),
                        }))}
                        initialValues={field.value}
                        showDeselect={field.value.length > 0}
                        onChange={(value) =>
                          field.onChange(isNil(value) ? [] : value)
                        }
                      />
                      <p className="text-xs text-gray-11">
                        {t(
                          'Flows in a project you remove will stop working if they use this connection.',
                        )}
                      </p>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="preSelectForNewProjects"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center gap-3">
                      <Checkbox
                        id="preSelectForNewProjects"
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                      <Label
                        htmlFor="preSelectForNewProjects"
                        className="cursor-pointer"
                      >
                        {t('Include by default in new projects')}
                      </Label>
                    </FormItem>
                  )}
                />
                {form.formState.errors.root?.serverError && (
                  <FailureAlert
                    title={t("Couldn't save connection")}
                    reason={form.formState.errors.root.serverError.message}
                  />
                )}
                <DialogFooter className="mt-4">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => onOpenChange(false)}
                  >
                    {t('Cancel')}
                  </Button>
                  <Button
                    type="submit"
                    loading={isPending}
                    loadingText={t('Saving…')}
                    {...adminControl(
                      AdminControl.CONNECTIONS_CONNECTION_EDIT_SUBMIT,
                    )}
                  >
                    {t('Save')}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </>
        ) : (
          <ShareConnectionConfirm
            connectionName={pendingShare.displayName}
            access={connectionSharing.addedAccess({
              before: { projectIds, preSelectForNewProjects },
              after: pendingShare,
              projects,
            })}
            onBack={() => setPendingShare(null)}
            onConfirm={() => save(pendingShare)}
          />
        )}
    </>
  );
}

export function ShareConnectionConfirm({
  connectionName,
  access,
  onBack,
  onConfirm,
}: ShareConnectionConfirmProps) {
  const count = access.projectNames.length;
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {t('Share "{name}"?', { name: connectionName })}
        </DialogTitle>
        <DialogDescription className="flex flex-col gap-2">
          {count > 0 && (
            <span>
              {t(
                '{count, plural, =1 {Members of 1 project ({names}) will be able to use "{name}".} other {Members of # projects ({names}) will be able to use "{name}".}}',
                {
                  count,
                  names: access.projectNames.join(', '),
                  name: connectionName,
                },
              )}
            </span>
          )}
          {access.addsToNewProjects && (
            <span>
              {t(
                'Every new project will also get "{name}", and its members will be able to use it.',
                { name: connectionName },
              )}
            </span>
          )}
        </DialogDescription>
      </DialogHeader>
      <DialogFooter className="mt-4">
        <Button variant="outline" autoFocus onClick={onBack}>
          {t('Back')}
        </Button>
        <Button
          onClick={onConfirm}
          {...adminControl(AdminControl.CONNECTIONS_CONNECTION_EDIT_SUBMIT)}
        >
          {t('Share connection')}
        </Button>
      </DialogFooter>
    </>
  );
}

function addedAccess({
  before,
  after,
  projects,
}: {
  before: SharingState;
  after: SharingState;
  projects: Pick<ProjectWithLimits, 'id' | 'type' | 'displayName'>[];
}): AddedAccess {
  const addedIds = after.projectIds.filter(
    (id) => !before.projectIds.includes(id),
  );
  const projectNames = addedIds.map((id) => {
    const project = projects.find((candidate) => candidate.id === id);
    return isNil(project) ? id : getProjectName(project);
  });
  const addsToNewProjects =
    after.preSelectForNewProjects && !before.preSelectForNewProjects;
  return {
    projectNames,
    addsToNewProjects,
    widens: projectNames.length > 0 || addsToNewProjects,
  };
}

export const connectionSharing = { addedAccess };

type SharingState = {
  projectIds: string[];
  preSelectForNewProjects: boolean;
};

type AddedAccess = {
  projectNames: string[];
  addsToNewProjects: boolean;
  widens: boolean;
};

type ShareConnectionConfirmProps = {
  connectionName: string;
  access: AddedAccess;
  onBack: () => void;
  onConfirm: () => void;
};

type ConnectionSharingFormProps = EditConnectionSharingDialogProps & {
  onOpenChange: (open: boolean) => void;
  onSavingChange: (saving: boolean) => void;
};

type EditConnectionSharingDialogProps = {
  connectionId: string;
  currentName: string;
  projectIds: string[];
  preSelectForNewProjects: boolean;
  projects: Pick<ProjectWithLimits, 'id' | 'type' | 'displayName'>[];
  onEdit: () => void;
};
