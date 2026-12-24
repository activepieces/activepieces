import { zodResolver } from '@hookform/resolvers/zod';
import { t } from 'i18next';
import { Pencil } from 'lucide-react';
import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';

import { FailureAlert } from '@/components/custom/failure-alert';
import { GlobalConnectionWarning } from '@/components/custom/global-connection-utils';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { AdminControl, adminControl } from '@/lib/admin-control';

import { globalConnectionsMutations } from '../hooks/global-connections-hooks';

import { GlobalConnectionAccessFields } from './global-connection-access-fields';

const EditGlobalConnectionSchema = z.object({
  displayName: z.string(),
  projectIds: z.array(z.string()),
  preSelectForNewProjects: z.boolean(),
});

type EditGlobalConnectionSchema = z.infer<typeof EditGlobalConnectionSchema>;

type EditGlobalConnectionDialogProps = {
  connectionId: string;
  currentName: string;
  projectIds: string[];
  preSelectForNewProjects: boolean;
  onEdit: () => void;
  userHasPermissionToEdit: boolean;
};

const EditGlobalConnectionDialog: React.FC<EditGlobalConnectionDialogProps> = ({
  connectionId,
  currentName,
  projectIds,
  preSelectForNewProjects,
  onEdit,
  userHasPermissionToEdit,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const editConnectionForm = useForm<EditGlobalConnectionSchema>({
    resolver: zodResolver(EditGlobalConnectionSchema),
    defaultValues: {
      displayName: currentName,
      projectIds: projectIds,
      preSelectForNewProjects: preSelectForNewProjects,
    },
  });

  const {
    mutate: updateGlobalConnection,
    isPending: isUpdatingGlobalConnection,
    reset: resetUpdate,
  } = globalConnectionsMutations.useUpdateGlobalConnection(
    onEdit,
    setIsOpen,
    editConnectionForm,
  );

  const changeOpen = (open: boolean) => {
    if (isUpdatingGlobalConnection) {
      return;
    }
    if (!open) {
      resetUpdate();
      editConnectionForm.reset({
        displayName: currentName,
        projectIds,
        preSelectForNewProjects,
      });
    }
    setIsOpen(open);
  };

  return (
    <Tooltip>
      <Dialog open={isOpen} onOpenChange={changeOpen}>
        <DialogTrigger asChild>
          <>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                disabled={!userHasPermissionToEdit}
                onClick={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  changeOpen(true);
                }}
                {...adminControl(AdminControl.CONNECTIONS_CONNECTION_EDIT_OPEN)}
              >
                <Pencil className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {!userHasPermissionToEdit ? t('Permission needed') : t('Edit')}
            </TooltipContent>
          </>
        </DialogTrigger>
        <DialogContent
          showCloseButton={!isUpdatingGlobalConnection}
          onInteractOutside={(event) => event.preventDefault()}
        >
          <DialogHeader>
            <DialogTitle>{t('Edit Global Connection')}</DialogTitle>
          </DialogHeader>
          <Form {...editConnectionForm}>
            <form
              onSubmit={editConnectionForm.handleSubmit((data) =>
                updateGlobalConnection({
                  connectionId,
                  displayName: data.displayName,
                  projectIds: data.projectIds,
                  preSelectForNewProjects: data.preSelectForNewProjects,
                  currentName: currentName,
                }),
              )}
            >
              <div className="grid space-y-4">
                <GlobalConnectionWarning />
                <FormField
                  control={editConnectionForm.control}
                  name="displayName"
                  render={({ field }) => (
                    <FormItem className="grid space-y-2">
                      <Label htmlFor="displayName">{t('Name')}</Label>
                      <Input
                        {...field}
                        id="displayName"
                        placeholder={t('Connection Name')}
                      />
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={editConnectionForm.control}
                  name="projectIds"
                  render={({ field }) => (
                    <FormItem className="flex flex-col gap-2">
                      <Label>{t('Available to')}</Label>
                      <GlobalConnectionAccessFields
                        projectIds={field.value}
                        preSelectForNewProjects={editConnectionForm.watch(
                          'preSelectForNewProjects',
                        )}
                        placeholder={t('Add a project')}
                        error={<FormMessage />}
                        onChange={(value) => {
                          field.onChange(value.projectIds);
                          editConnectionForm.setValue(
                            'preSelectForNewProjects',
                            value.preSelectForNewProjects,
                          );
                        }}
                      />
                    </FormItem>
                  )}
                />
                {editConnectionForm.formState.errors.root?.serverError && (
                  <FailureAlert
                    title={t("Couldn't save connection")}
                    reason={
                      editConnectionForm.formState.errors.root.serverError
                        .message
                    }
                  />
                )}
              </div>
              <DialogFooter className="mt-8">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isUpdatingGlobalConnection}
                  onClick={(e) => {
                    e.stopPropagation();
                    e.preventDefault();
                    changeOpen(false);
                  }}
                >
                  {t('Cancel')}
                </Button>
                <Button
                  loading={isUpdatingGlobalConnection}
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
        </DialogContent>
      </Dialog>
    </Tooltip>
  );
};

export { EditGlobalConnectionDialog };
