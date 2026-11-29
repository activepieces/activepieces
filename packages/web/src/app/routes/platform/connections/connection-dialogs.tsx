import { formErrors } from '@activepieces/core-utils';
import { AppConnectionWithoutSensitiveData } from '@activepieces/shared';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';

import { adminLayout } from '@/app/components/admin';
import { CreateOrEditConnectionDialog } from '@/app/connections/create-edit-connection-dialog';
import { DeleteConnectionsDialog } from '@/app/connections/delete-connections-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Form, FormField, FormItem, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { internalErrorToast } from '@/components/ui/sonner';
import { appConnectionsApi } from '@/features/connections';
import { globalConnectionsApi } from '@/features/connections/api/global-connections';
import { isConnectionNameUnique } from '@/features/connections/utils/utils';
import { piecesHooks } from '@/features/pieces';
import { AdminControl } from '@/lib/admin-control';

import { connectionLabels } from './connection-labels';

const isGlobal = connectionLabels.isGlobal;

async function deleteConnection(connection: AppConnectionWithoutSensitiveData) {
  await (isGlobal(connection)
    ? globalConnectionsApi.delete(connection.id)
    : appConnectionsApi.delete(connection.id));
}

function DeletePlatformConnectionDialog({
  connection,
  open,
  onOpenChange,
  onDeleted,
}: DeletePlatformConnectionDialogProps) {
  return (
    <DeleteConnectionsDialog
      connections={[connection]}
      open={open}
      onOpenChange={onOpenChange}
      title={t('Delete {name}?', { name: connection.displayName })}
      message={t("Deleting can't be undone.")}
      usageMessage={deleteUsageMessage}
      buttonText={t('Delete connection')}
      controlId={AdminControl.CONNECTIONS_CONNECTION_DELETE_CONFIRM}
      mutationFn={async () => {
        await deleteConnection(connection);
        onDeleted();
      }}
    />
  );
}

function deleteUsageMessage({
  flowCount,
  agentCount,
}: {
  flowCount: number;
  agentCount: number;
}) {
  if (flowCount === 0 && agentCount === 0) {
    return t("Deleting can't be undone.");
  }
  if (agentCount === 0) {
    return t(
      "{count, plural, =1 {1 flow uses this connection and will fail until a builder picks a new connection. Deleting can't be undone.} other {# flows use this connection and will fail until a builder picks a new connection. Deleting can't be undone.}}",
      { count: flowCount },
    );
  }
  return t(
    "{usage} use this connection and will fail until a builder picks a new connection. Deleting can't be undone.",
    { usage: connectionLabels.usage({ flowCount, agentCount }) },
  );
}

const RenameSchema = z.object({
  displayName: z.string().trim().min(1, formErrors.required),
});
type RenameSchema = z.infer<typeof RenameSchema>;

class NameTakenError extends Error {}

function RenamePlatformConnectionDialog({
  connection,
  open,
  onOpenChange,
  onRenamed,
}: RowDialogProps & { onRenamed: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={adminLayout.dialog.sm}>
        <DialogHeader>
          <DialogTitle>{t('Rename connection')}</DialogTitle>
        </DialogHeader>
        <RenameConnectionForm
          key={open ? 'open' : 'closed'}
          connection={connection}
          onOpenChange={onOpenChange}
          onRenamed={onRenamed}
        />
      </DialogContent>
    </Dialog>
  );
}

function RenameConnectionForm({
  connection,
  onOpenChange,
  onRenamed,
}: Omit<RowDialogProps, 'open'> & { onRenamed: () => void }) {
  const form = useForm<RenameSchema>({
    resolver: zodResolver(RenameSchema),
    defaultValues: { displayName: connection.displayName },
    mode: 'onChange',
  });

  const { mutate, isPending } = useMutation({
    mutationFn: async ({ displayName }: RenameSchema) => {
      if (displayName !== connection.displayName) {
        const unique = await isConnectionNameUnique({
          isGlobalConnection: isGlobal(connection),
          displayName,
          projectId: connection.projectIds[0],
        });
        if (!unique) {
          throw new NameTakenError();
        }
      }
      return isGlobal(connection)
        ? globalConnectionsApi.update(connection.id, { displayName })
        : appConnectionsApi.update(connection.id, { displayName });
    },
    onSuccess: () => {
      toast.success(t('Connection renamed'));
      onRenamed();
      onOpenChange(false);
    },
    onError: (error) => {
      if (error instanceof NameTakenError) {
        form.setError('displayName', {
          message: t('A connection with this name already exists'),
        });
        return;
      }
      internalErrorToast();
    },
  });

  return (
    <Form {...form}>
      <form
        className="flex flex-col gap-4"
        onSubmit={form.handleSubmit((values) => mutate(values))}
      >
        <FormField
          control={form.control}
          name="displayName"
          render={({ field }) => (
            <FormItem className="flex flex-col gap-2">
              <Label htmlFor="connection-display-name">{t('Name')}</Label>
              <Input {...field} id="connection-display-name" autoFocus />
              <FormMessage />
            </FormItem>
          )}
        />
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="outline">
              {t('Cancel')}
            </Button>
          </DialogClose>
          <Button type="submit" loading={isPending}>
            {t('Rename')}
          </Button>
        </DialogFooter>
      </form>
    </Form>
  );
}

function ReconnectPlatformConnectionDialog({
  connection,
  open,
  onOpenChange,
  onReconnected,
}: RowDialogProps & { onReconnected: () => void }) {
  const { pieceModel, isLoading } = piecesHooks.usePiece({
    name: connection.pieceName,
    version: connection.pieceVersion,
    enabled: open,
  });
  if (!open || isLoading || !pieceModel) {
    return null;
  }
  return (
    <CreateOrEditConnectionDialog
      key={`reconnect-${connection.id}`}
      reconnectConnection={connection}
      isGlobalConnection={isGlobal(connection)}
      projectId={isGlobal(connection) ? undefined : connection.projectIds[0]}
      piece={pieceModel}
      open={open}
      setOpen={(nextOpen, created) => {
        onOpenChange(nextOpen);
        if (created) {
          onReconnected();
        }
      }}
    />
  );
}

export {
  DeletePlatformConnectionDialog,
  ReconnectPlatformConnectionDialog,
  RenamePlatformConnectionDialog,
};

type RowDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

type DeletePlatformConnectionDialogProps = {
  connection: AppConnectionWithoutSensitiveData;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDeleted: () => void;
};
