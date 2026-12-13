import { AgentFeedbackReason } from '@activepieces/shared';
import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { useId, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { chatApi } from '@/features/chat/lib/chat-api';
import { cn } from '@/lib/utils';

export function FeedbackDialog({
  open,
  onOpenChange,
  conversationId,
  messageIndex,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  messageIndex: number;
}) {
  const [reasons, setReasons] = useState<Set<AgentFeedbackReason>>(new Set());
  const [comment, setComment] = useState('');
  const commentId = useId();

  const mutation = useMutation({
    mutationFn: () =>
      chatApi.submitMessageFeedback({
        conversationId,
        messageIndex,
        rating: 'down',
        reasons: [...reasons],
        comment: comment.trim() || undefined,
      }),
    onSuccess: () => {
      close();
      toast.success(t('Thanks for your feedback'));
    },
  });

  const close = () => {
    setReasons(new Set());
    setComment('');
    mutation.reset();
    onOpenChange(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      onOpenChange(true);
    } else if (!mutation.isPending) {
      close();
    }
  };

  const toggleReason = (reason: AgentFeedbackReason) => {
    setReasons((prev) => {
      const next = new Set(prev);
      if (next.has(reason)) {
        next.delete(reason);
      } else {
        next.add(reason);
      }
      return next;
    });
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="gap-4 sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('Share feedback')}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap gap-2">
          {AgentFeedbackReason.options.map((reason) => {
            const selected = reasons.has(reason);
            return (
              <Button
                key={reason}
                type="button"
                size="sm"
                variant="outline"
                aria-pressed={selected}
                onClick={() => toggleReason(reason)}
                className={cn(
                  'font-normal',
                  selected &&
                    'border-accent-7 bg-accent-3 text-accent-11 hover:bg-accent-3 hover:text-accent-11',
                )}
              >
                {reasonLabel(reason)}
              </Button>
            );
          })}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={commentId}>{t('Tell us more (optional)')}</Label>
          <Textarea
            id={commentId}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            maxLength={2000}
            className="min-h-24 resize-y"
          />
        </div>
        <DialogFooter className="items-center gap-2">
          {mutation.isError && (
            <span className="mr-auto text-sm text-danger-11">
              {t("Couldn't submit feedback. Please try again.")}
            </span>
          )}
          <Button
            type="button"
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => handleOpenChange(false)}
          >
            {t('Cancel')}
          </Button>
          <Button
            type="button"
            onClick={() => mutation.mutate()}
            loading={mutation.isPending}
          >
            {t('Send feedback')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function reasonLabel(reason: AgentFeedbackReason): string {
  switch (reason) {
    case 'incorrect_or_incomplete':
      return t('Incorrect or incomplete');
    case 'not_what_i_asked_for':
      return t('Not what I asked for');
    case 'slow_or_buggy':
      return t('Slow or buggy');
    case 'style_or_tone':
      return t('Style or tone');
    case 'safety_or_security':
      return t('Safety or security concern');
    case 'other':
      return t('Other');
    default: {
      const unreachable: never = reason;
      return unreachable;
    }
  }
}
