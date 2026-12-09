import { useMutation } from '@tanstack/react-query';
import { t } from 'i18next';
import { TriangleAlert } from 'lucide-react';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { FailureAlert } from '@/components/custom/failure-alert';
import { LoadingSpinner } from '@/components/custom/spinner';
import {
  TypeToConfirm,
  useTypeToConfirm,
} from '@/components/custom/type-to-confirm';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { internalErrorMessage } from '@/components/ui/sonner';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { apiErrors } from '@/lib/api-errors';
import { cn } from '@/lib/utils';

type ConfirmationDeleteDialogProps = {
  title: string;
  message: React.ReactNode | string;
  mutationFn: () => Promise<void>;
  children?: React.ReactNode;
  open?: boolean;
  isDanger?: boolean;
  buttonText?: string;
  pendingText?: string;
  onOpenChange?: (open: boolean) => void;
  onError?: (error: Error) => void;
  warning?: React.ReactNode | string;
  confirmDisabled?: boolean;
  confirmText?: string;
  controlId?: AdminControl;
  confirmTestId?: string;
  contentClassName?: string;
  keepOpenOnOutsideClick?: boolean;
  confirmVariant?: 'destructive' | 'default';
  cancelButtonText?: string;
  errorTitle?: string;
  body?: React.ReactNode;
  onCloseAutoFocus?: (event: Event) => void;
} & SuccessToastProps;

type SuccessToastProps =
  | { showToast: true; entityName: string }
  | { showToast?: false; entityName?: string };

export const ConfirmationDeleteDialog = ({
  title,
  message,
  mutationFn,
  showToast,
  isDanger,
  entityName,
  buttonText,
  pendingText,
  children,
  open,
  onError,
  onOpenChange,
  warning,
  confirmDisabled,
  confirmText,
  controlId,
  confirmTestId,
  contentClassName,
  keepOpenOnOutsideClick = false,
  confirmVariant = 'destructive',
  cancelButtonText,
  errorTitle,
  body,
  onCloseAutoFocus,
}: ConfirmationDeleteDialogProps) => {
  const [isControlled] = useState(
    open !== undefined && onOpenChange !== undefined,
  );
  const [isUncontrolledOpen, setIsUncontrolledOpen] = useState(false);
  const isOpen = isControlled ? open : isUncontrolledOpen;
  const typed = useTypeToConfirm({ open: !!isOpen, text: confirmText });
  const submitting = useRef(false);

  const { mutate, isPending, error, reset } = useMutation({
    mutationFn,
    onSuccess: () => {
      handleClose();
      if (showToast) {
        toast.success(t('Removed {entityName}', { entityName }));
      }
    },
    onError,
    onSettled: () => {
      submitting.current = false;
    },
    meta: { inlineError: true },
  });

  const submit = () => {
    if (!isOpen || submitting.current) {
      return;
    }
    submitting.current = true;
    mutate();
  };

  const handleClose = () => {
    reset();
    if (isControlled) {
      onOpenChange?.(false);
    } else {
      setIsUncontrolledOpen(false);
    }
  };

  const handleOpenChange = (nextOpen: boolean) => {
    if (isPending) {
      return;
    }
    reset();
    if (isControlled) {
      onOpenChange?.(nextOpen);
    } else {
      setIsUncontrolledOpen(nextOpen);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      {children && <DialogTrigger asChild>{children}</DialogTrigger>}

      <DialogContent
        className={contentClassName}
        showCloseButton={!isPending}
        onCloseAutoFocus={onCloseAutoFocus}
        onClick={(e) => e.stopPropagation()}
        onInteractOutside={(event) => {
          if (keepOpenOnOutsideClick) {
            event.preventDefault();
          }
        }}
      >
        <DialogHeader className="min-w-0">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="pt-2 break-words">
            {message}
          </DialogDescription>
        </DialogHeader>
        {warning && (
          <Alert variant="warning">
            <TriangleAlert className="h-4 w-4" />
            <AlertDescription>{warning}</AlertDescription>
          </Alert>
        )}
        {confirmText && !confirmDisabled && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (typed.confirmed) {
                submit();
              }
            }}
          >
            <TypeToConfirm
              id="delete-confirm-text"
              text={confirmText}
              value={typed.value}
              onChange={typed.setValue}
            />
          </form>
        )}
        {body}
        {error && !onError && (
          <FailureAlert
            title={errorTitle}
            reason={apiErrors.userFacingMessage(error, internalErrorMessage())}
          />
        )}
        <DialogFooter className="mt-3">
          <Button
            variant="outline"
            disabled={isPending}
            onClick={() => handleOpenChange(false)}
          >
            {cancelButtonText || t('Cancel')}
          </Button>
          <Button
            variant={confirmVariant}
            disabled={confirmDisabled || !typed.confirmed}
            aria-busy={isPending}
            onClick={submit}
            data-testid={confirmTestId}
            {...adminControl(controlId)}
          >
            {isPending ? (
              <LoadingSpinner
                className={cn(
                  'size-4',
                  confirmVariant === 'destructive'
                    ? 'stroke-on-danger'
                    : 'stroke-on-accent',
                )}
              />
            ) : (
              isDanger && <TriangleAlert className="size-4" />
            )}
            {isPending && pendingText ? pendingText : buttonText || t('Remove')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export type { ConfirmationDeleteDialogProps };
