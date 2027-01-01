import {
  isNil,
  Permission,
  SAFE_STRING_PATTERN,
  tryCatch,
} from '@activepieces/core-utils';
import {
  AppConnectionWithoutSensitiveData,
  UpdateProjectPlatformRequest,
  PlatformRole,
} from '@activepieces/shared';
import { useQueryClient } from '@tanstack/react-query';
import { t } from 'i18next';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';

import { FailureAlert } from '@/components/custom/failure-alert';
import { GlobalConnectionWarning } from '@/components/custom/global-connection-utils';
import { MultiSelectPieceProperty } from '@/components/custom/multi-select-piece-property';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogTitle,
  DialogContent,
  DialogFooter,
  DialogHeader,
} from '@/components/ui/dialog';
import {
  Form,
  FormField,
  FormItem,
  FormMessage,
  FormDescription,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { SkeletonList } from '@/components/ui/skeleton';
import { internalErrorMessage } from '@/components/ui/sonner';
import { Switch } from '@/components/ui/switch';
import { globalConnectionsQueries } from '@/features/connections/hooks/global-connections-hooks';
import { pieceSetMutations, pieceSetQueries } from '@/features/piece-sets';
import { projectCollectionUtils } from '@/features/projects/stores/project-collection';
import { useAuthorization } from '@/hooks/authorization-hooks';
import { platformHooks } from '@/hooks/platform-hooks';
import { userHooks } from '@/hooks/user-hooks';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { apiErrors } from '@/lib/api-errors';

interface EditProjectDialogProps {
  open: boolean;
  onClose: () => void;
  projectId: string;
  initialValues?: {
    projectName?: string;
    externalId?: string;
    sensitive?: boolean;
  };
}

export function EditProjectDialog({
  open,
  onClose,
  projectId,
  initialValues,
}: EditProjectDialogProps) {
  const { platform } = platformHooks.useCurrentPlatform();
  const globalConnectionsEnabled = platform.plan.globalConnectionsEnabled;

  const { data: globalConnectionsPage, isLoading: isLoadingConnections } =
    globalConnectionsQueries.useGlobalConnections({
      request: { limit: 9999 },
      extraKeys: [],
    });

  const globalConnections = globalConnectionsPage?.data ?? [];

  const queryClient = useQueryClient();
  const projectMove = useMoveProjectToPieceSet(projectId);
  const {
    mutateAsync,
    isPending: isUpdating,
    error: updateError,
    reset,
  } = projectCollectionUtils.useUpdateProject(() => {
    queryClient.invalidateQueries({
      queryKey: globalConnectionsQueries.getGlobalConnectionsQueryKey([]),
    });
  });
  const isPending = isUpdating || projectMove.isMoving;

  const close = () => {
    reset();
    projectMove.reset();
    onClose();
  };

  const save = async ({
    request,
    pieceSetId,
  }: {
    request: UpdateProjectPlatformRequest;
    pieceSetId: string | undefined;
  }) => {
    const { error } = await tryCatch(() => mutateAsync({ projectId, request }));
    if (error) {
      return;
    }
    if (!isNil(pieceSetId)) {
      const moved = await projectMove.move(pieceSetId);
      if (!moved) {
        return;
      }
    }
    toast.success(t('Your changes have been saved.'), {
      duration: 3000,
    });
    close();
  };

  return (
    <Dialog
      open={open}
      onOpenChange={() => {
        if (!isPending) {
          close();
        }
      }}
    >
      <DialogContent className="max-w-md w-full" showCloseButton={!isPending}>
        <DialogHeader>
          {' '}
          <DialogTitle>
            {t('Edit')} {initialValues?.projectName}
          </DialogTitle>
        </DialogHeader>

        {!globalConnectionsEnabled || !isLoadingConnections ? (
          <EditProjectForm
            onClose={close}
            onSave={save}
            isPending={isPending}
            error={updateError ?? projectMove.error}
            projectId={projectId}
            initialValues={initialValues}
            globalConnections={globalConnections}
            globalConnectionsEnabled={globalConnectionsEnabled}
          />
        ) : (
          <SkeletonList numberOfItems={3} className="h-10" />
        )}
      </DialogContent>
    </Dialog>
  );
}

const EditProjectForm = ({
  onClose,
  onSave,
  isPending,
  error,
  projectId,
  initialValues,
  globalConnections,
  globalConnectionsEnabled,
}: {
  onClose: () => void;
  onSave: (params: {
    request: UpdateProjectPlatformRequest;
    pieceSetId: string | undefined;
  }) => Promise<void>;
  isPending: boolean;
  error: unknown;
  projectId: string;
  initialValues?: EditProjectDialogProps['initialValues'];
  globalConnections: AppConnectionWithoutSensitiveData[];
  globalConnectionsEnabled: boolean;
}) => {
  const { checkAccess } = useAuthorization();
  const { platform } = platformHooks.useCurrentPlatform();
  const platformRole = userHooks.getCurrentUserPlatformRole();

  const pieceSetChoice = useProjectPieceSetChoice(projectId);

  const currentConnectionExternalIds = globalConnections
    .filter((connection) => connection.projectIds.includes(projectId))
    .map((connection) => connection.externalId);

  const form = useForm<UpdateProjectPlatformRequest>({
    defaultValues: {
      displayName: initialValues?.projectName,
      externalId: initialValues?.externalId,
      sensitive: initialValues?.sensitive ?? false,
      globalConnectionExternalIds: currentConnectionExternalIds,
    },
    disabled: checkAccess(Permission.WRITE_PROJECT) === false,
  });

  return (
    <Form {...form}>
      <form
        className="space-y-4"
        onSubmit={form.handleSubmit((values) =>
          onSave({
            request: {
              displayName: values.displayName,
              externalId: values.externalId,
              sensitive: values.sensitive,
              globalConnectionExternalIds: values.globalConnectionExternalIds,
            },
            pieceSetId: pieceSetChoice.changedToId,
          }),
        )}
      >
        {globalConnectionsEnabled && <GlobalConnectionWarning />}
        <FormField
          name="displayName"
          rules={{
            pattern: {
              value: new RegExp(SAFE_STRING_PATTERN),
              message: t("Names can't contain a dot or slash"),
            },
            validate: (value: string) =>
              value.trim() !== '' || t('Name is required'),
          }}
          render={({ field }) => (
            <FormItem>
              <Label htmlFor="displayName">{t('Project Name')}</Label>
              <Input
                {...field}
                id="displayName"
                placeholder={t('Project Name')}
              />
              <FormMessage />
            </FormItem>
          )}
        />

        {pieceSetChoice.visible && (
          <div className="grid space-y-2">
            <Label htmlFor="pieceSetId">{t('Piece set')}</Label>
            <Select
              value={pieceSetChoice.selectedId}
              onValueChange={pieceSetChoice.select}
            >
              <SelectTrigger
                id="pieceSetId"
                data-testid="edit-project-piece-set"
              >
                <SelectValue placeholder={t('Select a piece set')} />
              </SelectTrigger>
              <SelectContent>
                {pieceSetChoice.pieceSets.map((pieceSet) => (
                  <SelectItem key={pieceSet.id} value={pieceSet.id}>
                    {isNil(pieceSet.generatedForProjectId)
                      ? pieceSet.name
                      : t('Project-specific set')}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {pieceSetChoice.changedToName && (
              <p className="text-sm text-gray-11">
                {t(
                  'Saving moves this project to {name}. Builders get its pieces and rules.',
                  { name: pieceSetChoice.changedToName },
                )}
              </p>
            )}
          </div>
        )}

        {platform.plan.embeddingEnabled &&
          platformRole === PlatformRole.ADMIN && (
            <FormField
              name="externalId"
              render={({ field }) => (
                <FormItem>
                  <Label htmlFor="externalId">{t('External ID')}</Label>
                  <FormDescription>
                    {t('Used to identify the project based on your SaaS ID')}
                  </FormDescription>
                  <Input
                    {...field}
                    id="externalId"
                    placeholder={t('org-3412321')}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

        {platform.plan.environmentsEnabled &&
          platformRole === PlatformRole.ADMIN && (
            <FormField
              name="sensitive"
              render={({ field }) => (
                <FormItem className="flex items-center justify-between gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="sensitive">{t('Sensitive Project')}</Label>
                    <FormDescription>
                      {t(
                        'When enabled, publishing flows in this project requires approval.',
                      )}
                    </FormDescription>
                  </div>
                  <Switch
                    id="sensitive"
                    checked={!!field.value}
                    onCheckedChange={field.onChange}
                    {...adminControl(AdminControl.PROJECTS_SENSITIVE_TOGGLE)}
                  />
                  <FormMessage />
                </FormItem>
              )}
            />
          )}

        {globalConnectionsEnabled && (
          <FormField
            name="globalConnectionExternalIds"
            render={({ field }) => (
              <FormItem>
                <Label>{t('Global Connections')}</Label>
                <MultiSelectPieceProperty
                  placeholder={t('Select global connections')}
                  options={globalConnections.map((connection) => ({
                    value: connection.externalId,
                    label: connection.displayName,
                  }))}
                  loading={false}
                  onChange={(value) => {
                    field.onChange(value ?? []);
                  }}
                  initialValues={field.value ?? []}
                  showDeselect={(field.value ?? []).length > 0}
                />
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        {!isNil(error) && (
          <FailureAlert
            title={t("Couldn't save project")}
            reason={apiErrors.userFacingMessage(error, internalErrorMessage())}
          />
        )}

        <DialogFooter className="justify-end mt-6">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            onClick={onClose}
          >
            {t('Cancel')}
          </Button>
          <Button
            type="submit"
            disabled={isPending}
            loading={isPending}
            loadingText={t('Saving…')}
            {...adminControl(AdminControl.PROJECTS_EDIT_SUBMIT)}
          >
            {t('Save')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
};

function useProjectPieceSetChoice(projectId: string) {
  const { platform } = platformHooks.useCurrentPlatform();
  const { data: allPieceSets } = pieceSetQueries.useAllPieceSets();
  const { data: currentPieceSet } =
    pieceSetQueries.useProjectPieceSet(projectId);
  const [pickedId, setPickedId] = useState<string | undefined>(undefined);
  const sharedPieceSets = (allPieceSets ?? []).filter((pieceSet) =>
    isNil(pieceSet.generatedForProjectId),
  );
  const pieceSets =
    isNil(currentPieceSet) ||
    sharedPieceSets.some((pieceSet) => pieceSet.id === currentPieceSet.id)
      ? sharedPieceSets
      : [currentPieceSet, ...sharedPieceSets];
  const currentId = currentPieceSet?.id;
  const changedToId =
    !isNil(pickedId) && pickedId !== currentId ? pickedId : undefined;

  return {
    visible:
      platform.plan.managePiecesEnabled &&
      pieceSets.length >= 2 &&
      !isNil(currentId),
    pieceSets,
    selectedId: pickedId ?? currentId,
    select: setPickedId,
    changedToId,
    changedToName: pieceSets.find((pieceSet) => pieceSet.id === changedToId)
      ?.name,
  };
}

function useMoveProjectToPieceSet(projectId: string) {
  const saveProjects = pieceSetMutations.useSaveProjects();
  const [error, setError] = useState<unknown>(null);

  return {
    isMoving: saveProjects.isPending,
    error,
    reset: () => {
      setError(null);
      saveProjects.reset();
    },
    move: async (pieceSetId: string): Promise<boolean> => {
      setError(null);
      const { data: result, error: thrown } = await tryCatch(() =>
        saveProjects.mutateAsync({
          id: pieceSetId,
          added: [projectId],
          removed: [],
        }),
      );
      if (thrown) {
        return false;
      }
      const failure = result.failed[0];
      if (failure) {
        setError(failure.error);
        return false;
      }
      return true;
    },
  };
}
