import { t } from 'i18next';
import { useState } from 'react';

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
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

import { flowApprovalsHooks } from '../hooks/flow-approvals-hooks';

export function RejectApprovalDialog({
  requestId,
  flowName,
  open,
  onOpenChange,
  onRejected,
}: RejectApprovalDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[400px]">
        <RejectApprovalForm
          key={open ? 'open' : 'closed'}
          requestId={requestId}
          flowName={flowName}
          onDone={() => {
            onOpenChange(false);
            onRejected?.();
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function RejectApprovalForm({
  requestId,
  flowName,
  onDone,
}: {
  requestId: string;
  flowName?: string;
  onDone: () => void;
}) {
  const [reason, setReason] = useState('');
  const { mutateAsync: reject, isPending } = flowApprovalsHooks.useReject();
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={async (event) => {
        event.preventDefault();
        await reject({
          id: requestId,
          body: { reason: reason.trim() || undefined },
        });
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>
          {flowName
            ? t('Reject approval for "{name}"?', { name: flowName })
            : t('Reject approval?')}
        </DialogTitle>
        <DialogDescription>
          {t('The flow stays as it is. The submitter sees your reason.')}
        </DialogDescription>
      </DialogHeader>
      <div className="flex flex-col gap-2">
        <Label htmlFor="reject-reason">{t('Reason (optional)')}</Label>
        <Textarea
          id="reject-reason"
          value={reason}
          maxLength={1000}
          onChange={(e) => setReason(e.target.value)}
          aria-label={t('Optional reason for rejection')}
        />
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="outline">
            {t('Cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" variant="destructive" loading={isPending}>
          {t('Reject approval')}
        </Button>
      </DialogFooter>
    </form>
  );
}

type RejectApprovalDialogProps = {
  requestId: string;
  flowName?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRejected?: () => void;
};
