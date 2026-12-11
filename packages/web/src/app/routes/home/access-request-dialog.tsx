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
  AccessRequest,
  assistantInbox,
} from './assistant-inbox';

export function AccessRequestDialog({
  projectId,
  request,
  onOpenChange,
}: {
  projectId: string;
  request: AccessRequest | null;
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
              ? t('{name} has access now', {
                  name: assistantInbox.requesterName(request),
                })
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
                  name: assistantInbox.requesterName(request),
                  resource: request.resourceName,
                })}
              </DialogTitle>
              <DialogDescription>{accessSentence(request)}</DialogDescription>
            </DialogHeader>
            {request.message && (
              <p className="rounded-lg bg-gray-2 p-3 text-sm text-gray-12">
                {request.message}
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

export function accessSentence(request: AccessRequest): string {
  const params = {
    name: assistantInbox.requesterName(request),
    email: request.requester.email,
    resource: request.resourceName,
  };
  switch (request.resourceType) {
    case 'flow':
      return t(
        '{name} ({email}) will be able to view and edit {resource}.',
        params,
      );
    case 'project':
      return t(
        '{name} ({email}) will join {resource} and see its flows, tables and runs.',
        params,
      );
    case 'connection':
      return t(
        '{name} ({email}) will be able to use {resource} in their flows.',
        params,
      );
  }
}
