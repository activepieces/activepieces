import {
  ErrorCode,
  ProjectRole,
  RoleType,
  SAFE_STRING_PATTERN,
} from '@activepieces/core-utils';
import { t } from 'i18next';
import { MoreHorizontal, Pencil, Trash, X } from 'lucide-react';
import { ReactNode, useState } from 'react';

import { adminLayout } from '@/app/components/admin';
import { ConfirmationDeleteDialog } from '@/components/custom/delete-dialog';
import EditableText from '@/components/custom/editable-text';
import { FailureAlert } from '@/components/custom/failure-alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { FormError } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import { internalErrorMessage } from '@/components/ui/sonner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { LockedGem, useLockedFeature } from '@/features/billing';
import { roleCopy } from '@/features/members/lib/role-copy';
import {
  ROLE_BASES,
  RoleBase,
  rolePermissionModel,
} from '@/features/members/lib/role-permissions';
import { projectRoleMutations } from '@/features/platform-admin';
import { platformHooks } from '@/hooks/platform-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { api } from '@/lib/api';
import { apiErrors } from '@/lib/api-errors';
import { cn } from '@/lib/utils';

import { PermissionGrid } from './permission-grid';
import { RoleAvatar } from './role-avatar';
import { RolePeopleTab } from './role-people-tab';

export const ProjectRoleDialog = ({
  mode,
  projectRole,
  onSave,
  children,
  open,
  onOpenChange,
  initialTab = 'permissions',
}: ProjectRoleDialogProps) => {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const isOpen = open ?? uncontrolledOpen;
  const setIsOpen = (nextOpen: boolean) => {
    if (open === undefined) {
      setUncontrolledOpen(nextOpen);
    }
    onOpenChange?.(nextOpen);
  };
  const isSaving = projectRoleMutations.useIsSavingProjectRole();

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(nextOpen) => {
        if (!isSaving) {
          setIsOpen(nextOpen);
        }
      }}
    >
      {children && <DialogTrigger asChild>{children}</DialogTrigger>}
      <DialogContent
        showCloseButton={false}
        className={cn(
          adminLayout.dialog.lg,
          '@container flex h-[min(39rem,88dvh)] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0',
        )}
      >
        <RoleDialogBody
          key={isOpen ? `${projectRole?.id ?? 'new'}-open` : 'closed'}
          mode={mode}
          projectRole={projectRole}
          initialTab={initialTab}
          onClose={() => setIsOpen(false)}
          onSaved={() => {
            setIsOpen(false);
            onSave();
          }}
        />
      </DialogContent>
    </Dialog>
  );
};

function RoleDialogBody({
  mode,
  projectRole,
  initialTab,
  onClose,
  onSaved,
}: RoleDialogBodyProps) {
  const isCreate = mode === 'create';
  const isBuiltIn = projectRole?.type === RoleType.DEFAULT;

  const [base, setBase] = useState<RoleBase>('Viewer');
  const [name, setName] = useState(projectRole?.name ?? '');
  const [permissions, setPermissions] = useState<string[]>(
    projectRole?.permissions ??
      rolePermissionModel.basePermissions({ base: 'Viewer' }),
  );
  const [isRenaming, setIsRenaming] = useState(false);
  const [isEditingPermissions, setIsEditingPermissions] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [tab, setTab] = useState<RoleDialogTab>(initialTab);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [nameChecked, setNameChecked] = useState(false);

  const { platform } = platformHooks.useCurrentPlatform();
  const lockedFeature = useLockedFeature({
    unlocked: platform.plan.customRolesEnabled,
    featureKey: 'CUSTOM_ROLES',
  });
  const { mutateAsync: upsertRole, isPending: isSaving } =
    projectRoleMutations.useUpsertProjectRole({
      onSave: onSaved,
      onError: (error) =>
        setSaveError(
          isDuplicateNameError(error)
            ? t('nameAlreadyTaken', { name: name.trim() })
            : apiErrors.userFacingMessage(error, internalErrorMessage()),
        ),
    });
  const { mutateAsync: deleteRole } = projectRoleMutations.useDeleteProjectRole(
    {
      onSuccess: onSaved,
    },
  );

  const granted = rolePermissionModel.grantedBoxes({ permissions });
  const total = rolePermissionModel.totalBoxes();
  const isDirty =
    name.trim() !== projectRole?.name ||
    !samePermissions(permissions, projectRole?.permissions ?? []);
  const showsActions =
    isCreate || isDirty || (isEditingPermissions && tab === 'permissions');
  const nameError =
    name.trim().length > 0 && !new RegExp(SAFE_STRING_PATTERN).test(name.trim())
      ? t("Names can't contain a dot or slash")
      : null;
  const canSubmit =
    name.trim().length > 0 && !isSaving && (isCreate || isDirty);
  const footerNote = footerNoteFor({
    isCreate,
    isRenaming,
    isBuiltIn,
    isEditingPermissions,
    tab,
  });

  const cancelEdit = () => {
    setName(projectRole?.name ?? '');
    setPermissions(projectRole?.permissions ?? []);
    setIsRenaming(false);
    setIsEditingPermissions(false);
    setSaveError(null);
    setNameChecked(false);
  };

  const changeBase = (nextBase: RoleBase) => {
    setBase(nextBase);
    setPermissions(rolePermissionModel.basePermissions({ base: nextBase }));
  };

  const submit = () => {
    setSaveError(null);
    setNameChecked(true);
    if (nameError) {
      return;
    }
    if (lockedFeature.locked && !isCreate) {
      lockedFeature.showLockedDialog();
      return;
    }
    lockedFeature.runOrShowLockedDialog(() =>
      upsertRole({
        mode,
        roleId: projectRole?.id,
        name: name.trim(),
        permissions,
        type: RoleType.CUSTOM,
      }),
    );
  };

  const counter = (
    <span className="hidden shrink-0 text-sm tabular-nums text-gray-11 @min-[24rem]:inline">
      {t('grantedCount', { granted, total })}
    </span>
  );

  return (
    <>
      <header className="flex shrink-0 items-center gap-3 border-b px-6 py-4">
        {!isCreate && projectRole && (
          <RoleAvatar
            name={projectRole.name}
            tone={roleCopy.projectRoleTone(projectRole.name)}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {isCreate && (
            <p className="text-xs font-medium text-gray-11">{t('New role')}</p>
          )}
          {isCreate ? (
            <>
              <DialogTitle className="sr-only">{t('New role')}</DialogTitle>
              <Input
                autoFocus
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  setSaveError(null);
                }}
                placeholder={t('Role name')}
                aria-label={t('Role name')}
                aria-invalid={nameChecked && !!nameError}
                data-testid="project-role-name-input"
                className="max-w-xs"
              />
            </>
          ) : (
            <DialogTitle className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-lg">
              <span className="flex min-w-0 items-center gap-1.5">
                <EditableText
                  value={name}
                  readonly={isBuiltIn}
                  isEditing={isRenaming}
                  setIsEditing={setIsRenaming}
                  onValueChange={(next) => {
                    setName(next);
                    setSaveError(null);
                  }}
                  tooltipContent={isBuiltIn ? '' : t('Rename role')}
                  className={cn(
                    'min-w-0 rounded-md px-1 py-0.5',
                    !isBuiltIn &&
                      !isRenaming &&
                      'cursor-text hover:bg-gray-3 hover:text-gray-11',
                    isRenaming &&
                      'border border-gray-8 bg-transparent ring-[1px] ring-gray-8/50',
                  )}
                />
                {!isBuiltIn && !isRenaming && (
                  <Pencil
                    aria-hidden
                    className="size-3.5 shrink-0 text-gray-11"
                  />
                )}
              </span>
              <Badge variant={isBuiltIn ? 'secondary' : 'info'} className="">
                {isBuiltIn ? t('Built in') : t('Custom')}
              </Badge>
            </DialogTitle>
          )}
          {nameChecked && nameError && (
            <FormError formMessageId="project-role-name-error" role="alert">
              {nameError}
            </FormError>
          )}
          <DialogDescription className="sr-only">
            {isBuiltIn
              ? t("Built-in roles can't be changed")
              : t('Tick to add a permission, untick to take it away.')}
          </DialogDescription>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!isCreate && !isBuiltIn && projectRole && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon-sm">
                  <MoreHorizontal className="size-4" />
                  <span className="sr-only">{t('More')}</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() => {
                    setIsEditingPermissions(true);
                    setTab('permissions');
                  }}
                  disabled={isEditingPermissions}
                  {...adminControl(AdminControl.ROLES_EDIT_OPEN)}
                >
                  <Pencil className="size-4" />
                  {t('Edit permissions')}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={() => setIsDeleteOpen(true)}
                  {...adminControl(AdminControl.ROLES_DELETE_OPEN)}
                >
                  <Trash className="size-4" />
                  {t('Delete role')}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {!isCreate && !isBuiltIn && projectRole && (
            <ConfirmationDeleteDialog
              open={isDeleteOpen}
              onOpenChange={setIsDeleteOpen}
              errorTitle={t("Couldn't delete role")}
              title={t('Delete role?')}
              itemName={projectRole.name}
              message={t('deleteProjectRoleMessage', {
                count: projectRole.userCount,
              })}
              entityName={`${t('Project role')} ${projectRole.name}`}
              buttonText={t('Delete')}
              pendingText={t('Deleting…')}
              mutationFn={async () => {
                await deleteRole(projectRole.name);
              }}
              controlId={AdminControl.ROLES_DELETE_CONFIRM}
            />
          )}
          {!isSaving && (
            <DialogClose asChild>
              <Button variant="ghost" size="icon-sm">
                <X className="size-4" />
                <span className="sr-only">{t('Close')}</span>
              </Button>
            </DialogClose>
          )}
        </div>
      </header>

      {isCreate ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 px-6 pt-4 pb-3">
            <div className="flex items-center gap-3">
              <span className="text-sm text-gray-11">{t('Based on')}</span>
              <div className="inline-flex items-center rounded-lg bg-gray-3 p-1">
                {ROLE_BASES.map((roleBase) => (
                  <Button
                    key={roleBase}
                    type="button"
                    size="xs"
                    variant="ghost"
                    className={cn(
                      'rounded-sm text-gray-11',
                      base === roleBase &&
                        'bg-panel text-gray-12 shadow-xs hover:bg-panel',
                    )}
                    onClick={() => changeBase(roleBase)}
                    {...adminControl(AdminControl.ROLES_BASE_SELECT)}
                  >
                    {t(roleBase)}
                  </Button>
                ))}
              </div>
            </div>
            {counter}
          </div>
          <ScrollArea className="min-h-0 flex-1">
            <div className="px-6 pb-4">
              <PermissionGrid
                permissions={permissions}
                readOnly={false}
                changedRowKeys={rolePermissionModel.changedRowKeys({
                  permissions,
                  base,
                })}
                onPermissionsChange={setPermissions}
              />
            </div>
          </ScrollArea>
        </div>
      ) : (
        <Tabs
          value={tab}
          onValueChange={(value) =>
            setTab(value === 'people' ? 'people' : 'permissions')
          }
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <div className="flex shrink-0 items-center justify-between gap-4 border-b px-6">
            <TabsList variant="outline" className="gap-6">
              <TabsTrigger
                variant="outline"
                value="permissions"
                className="px-0 py-3"
              >
                {t('Permissions')}
              </TabsTrigger>
              <TabsTrigger
                variant="outline"
                value="people"
                className="gap-2 px-0 py-3"
              >
                {t('People')}
                <span className="tabular-nums text-gray-11">
                  {projectRole?.userCount ?? 0}
                </span>
              </TabsTrigger>
            </TabsList>
            {tab === 'permissions' && counter}
          </div>
          <TabsContent
            value="permissions"
            className="mt-0 flex min-h-0 flex-1 flex-col"
          >
            <ScrollArea className="min-h-0 flex-1">
              <div className="px-6 pt-4 pb-4">
                <PermissionGrid
                  permissions={permissions}
                  readOnly={!isEditingPermissions}
                  onPermissionsChange={setPermissions}
                />
              </div>
            </ScrollArea>
          </TabsContent>
          <TabsContent value="people" className="mt-0 min-h-0 flex-1">
            {projectRole && <RolePeopleTab projectRole={projectRole} />}
          </TabsContent>
        </Tabs>
      )}

      <footer className="flex min-h-15 shrink-0 flex-col gap-4 border-t px-6 py-3">
        {saveError && (
          <FailureAlert
            title={
              isCreate ? t("Couldn't create role") : t("Couldn't save role")
            }
            reason={saveError}
          />
        )}
        <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-2">
          {!saveError && footerNote ? (
            <p className="min-w-0 basis-full text-xs text-gray-11 sm:flex-1 sm:basis-auto">
              {footerNote}
            </p>
          ) : (
            <span className="hidden sm:block sm:flex-1" />
          )}
          {showsActions && (
            <div className="flex shrink-0 items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSaving}
                onClick={isCreate ? onClose : cancelEdit}
              >
                {t('Cancel')}
              </Button>
              <Button
                type="button"
                disabled={!canSubmit}
                loading={isSaving}
                loadingText={isCreate ? t('Creating…') : t('Saving…')}
                onClick={submit}
                {...adminControl(
                  isCreate
                    ? AdminControl.ROLES_NEW_SUBMIT
                    : AdminControl.ROLES_EDIT_SUBMIT,
                )}
              >
                {lockedFeature.locked && <LockedGem />}
                {isCreate ? t('Create role') : t('Save changes')}
              </Button>
            </div>
          )}
        </div>
      </footer>
    </>
  );
}

function footerNoteFor({
  isCreate,
  isRenaming,
  isBuiltIn,
  isEditingPermissions,
  tab,
}: FooterNoteParams): string | null {
  if (isCreate || isRenaming) {
    return null;
  }
  if (tab === 'people') {
    return t(
      "A role is set per project, so the same person can have a different role elsewhere. To change someone's role, open that project.",
    );
  }
  if (isBuiltIn) {
    return t("Built-in roles can't be changed");
  }
  if (isEditingPermissions) {
    return null;
  }
  return t('Read-only — open the menu to edit this role.');
}

function isDuplicateNameError(error: unknown): boolean {
  return (
    api.isApError(error, ErrorCode.VALIDATION) &&
    (apiErrors.serverErrorMessage(error) ?? '').startsWith(
      DUPLICATE_ROLE_NAME_MESSAGE,
    )
  );
}

const DUPLICATE_ROLE_NAME_MESSAGE = 'Project role name already exists';

function samePermissions(left: string[], right: string[]): boolean {
  if (left.length !== right.length) {
    return false;
  }
  const rightSet = new Set(right);
  return left.every((permission) => rightSet.has(permission));
}

type FooterNoteParams = {
  isCreate: boolean;
  isRenaming: boolean;
  isBuiltIn: boolean;
  isEditingPermissions: boolean;
  tab: RoleDialogTab;
};

type RoleDialogTab = 'permissions' | 'people';

type RoleDialogBodyProps = {
  mode: 'create' | 'edit';
  projectRole?: ProjectRole;
  initialTab: RoleDialogTab;
  onClose: () => void;
  onSaved: () => void;
};

type ProjectRoleDialogProps = {
  mode: 'create' | 'edit';
  projectRole?: ProjectRole;
  onSave: () => void;
  children?: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  initialTab?: RoleDialogTab;
};
