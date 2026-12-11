import { ProjectType } from '@activepieces/shared';
import { t } from 'i18next';
import { TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';

export function TurnOnPersonalProjectsDialog({
  onClose,
  membersWithoutPersonalProject,
  onConfirm,
}: TurnOnPersonalProjectsDialogProps) {
  const [createForExistingMembers, setCreateForExistingMembers] =
    useState(false);

  return (
    <ConfirmationDeleteDialog
      errorTitle={t("Couldn't turn on personal projects")}
      open
      onOpenChange={onClose}
      title={t('Turn on personal projects?')}
      message={t('New members get their own personal project when they join.')}
      buttonText={t('Turn on')}
      pendingText={t('Turning on…')}
      confirmVariant="default"
      mutationFn={() => onConfirm({ createForExistingMembers })}
      body={
        membersWithoutPersonalProject > 0 && (
          <label
            htmlFor={EXISTING_MEMBERS_CHECKBOX_ID}
            className="flex cursor-pointer items-center gap-2 text-sm"
          >
            <Checkbox
              id={EXISTING_MEMBERS_CHECKBOX_ID}
              checked={createForExistingMembers}
              onCheckedChange={(checked) =>
                setCreateForExistingMembers(checked === true)
              }
            />
            {t('createForExistingMembers', {
              count: membersWithoutPersonalProject,
            })}
          </label>
        )
      }
    />
  );
}

export function TurnOffPersonalProjectsDialog({
  open,
  onOpenChange,
  personalProjectCount,
  onConfirm,
}: TurnOffPersonalProjectsDialogProps) {
  return (
    <ConfirmationDeleteDialog
      errorTitle={t("Couldn't turn off personal projects")}
      open={open}
      onOpenChange={onOpenChange}
      title={t('Turn off personal projects?')}
      message={
        <>
          {t('Members keep the personal projects they already have.')}
          {personalProjectCount > 0 && (
            <>
              {' '}
              <Link
                to={`/settings/org/spaces?type=${ProjectType.PERSONAL}`}
                className="whitespace-nowrap font-medium text-accent-11 hover:underline"
              >
                {t('manageAllPersonalProjectsInProjects', {
                  count: personalProjectCount,
                })}
              </Link>
            </>
          )}
        </>
      }
      body={
        <Alert variant="warning" className="bg-warning-3">
          <TriangleAlert className="size-4" />
          <AlertDescription>
            {t("New members won't get a personal project.")}
          </AlertDescription>
        </Alert>
      }
      buttonText={t('Turn off')}
      pendingText={t('Turning off…')}
      mutationFn={onConfirm}
    />
  );
}

const EXISTING_MEMBERS_CHECKBOX_ID = 'personal-projects-existing-members';

type TurnOnPersonalProjectsDialogProps = {
  onClose: () => void;
  membersWithoutPersonalProject: number;
  onConfirm: (params: { createForExistingMembers: boolean }) => Promise<void>;
};

type TurnOffPersonalProjectsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  personalProjectCount: number;
  onConfirm: () => Promise<void>;
};
