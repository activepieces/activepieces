import { t } from 'i18next';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

import {
  AccessDecision,
  AccessRequestItem,
  assistantInbox,
} from './assistant-inbox';

export function AccessRequestDialog({
  projectId,
  request,
  onOpenChange,
}: {
  projectId: string;
  request: AccessRequestItem | null;
  onOpenChange: (open: boolean) => void;
}) {
  const resolve = assistantInbox.useResolveAccessRequest({ projectId });
  const decide = (decision: AccessDecision) => {
    if (!request) return;
    resolve.mutate(
      { id: request.id, decision },
      {
        onSuccess: () => {
          toast(
            decision === 'APPROVE'
              ? t('{name} has access now', { name: request.requester.name })
              : t('Request declined'),
          );
          onOpenChange(false);
        },
        onError: () => {
          toast.error(t('Couldn’t save your answer. Try again.'));
        },
      },
    );
  };

  return (
    <Dialog open={request !== null} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {request && (
          <>
            <DialogHeader>
              <DialogTitle>
                {t('Give {name} access to {resource}?', {
                  name: request.requester.name,
                  resource: request.resource.name,
                })}
              </DialogTitle>
              <DialogDescription>{accessSentence(request)}</DialogDescription>
            </DialogHeader>
            {request.reason && (
              <p className="rounded-lg bg-gray-2 p-3 text-sm text-gray-12">
                {request.reason}
              </p>
            )}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                autoFocus
                disabled={resolve.isPending}
                onClick={() => decide('DECLINE')}
              >
                {t('Decline')}
              </Button>
              <Button
                type="button"
                loading={
                  resolve.isPending && resolve.variables?.decision === 'APPROVE'
                }
                disabled={resolve.isPending}
                onClick={() => decide('APPROVE')}
              >
                {t('Give access')}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function accessSentence(request: AccessRequestItem): string {
  const params = {
    name: request.requester.name,
    email: request.requester.email,
    resource: request.resource.name,
  };
  switch (request.access) {
    case 'VIEW':
      return t('{name} ({email}) will be able to view {resource}.', params);
    case 'EDIT':
      return t(
        '{name} ({email}) will be able to view and edit {resource}.',
        params,
      );
    case 'USE':
      return t(
        '{name} ({email}) will be able to use {resource} in their flows.',
        params,
      );
  }
}
