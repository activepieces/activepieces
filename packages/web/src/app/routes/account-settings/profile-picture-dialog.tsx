import { t } from 'i18next';
import { RefreshCw } from 'lucide-react';
import { RefObject, useEffect, useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

export function ProfilePictureDialog({
  file,
  isSaving,
  onCancel,
  onChooseAnother,
  onSave,
  returnFocusRef,
}: ProfilePictureDialogProps) {
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog
      open={file !== null}
      onOpenChange={(open) => {
        if (!open && !isSaving) {
          onCancel();
        }
      }}
    >
      <DialogContent
        className="max-w-120 gap-6"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          saveButtonRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          returnFocusRef.current?.focus();
        }}
      >
        <DialogHeader className="mb-0 gap-1 text-left">
          <DialogTitle>{t('Profile picture')}</DialogTitle>
          <DialogDescription>
            {t('Check how it looks before you save.')}
          </DialogDescription>
        </DialogHeader>
        {file && (
          <div className="flex flex-col items-center gap-3.5 rounded-lg border bg-gray-2 p-6">
            <PicturePreview file={file} />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onChooseAnother}
              disabled={isSaving}
            >
              <RefreshCw />
              {t('Choose another')}
            </Button>
          </div>
        )}
        <DialogFooter className="mt-0 flex-row justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isSaving}
          >
            {t('Cancel')}
          </Button>
          <Button
            ref={saveButtonRef}
            type="button"
            loading={isSaving}
            onClick={() => {
              if (file) {
                onSave(file);
              }
            }}
          >
            {t('Save')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function PicturePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);

  return (
    <div className="size-32 shrink-0 overflow-hidden rounded-full bg-gray-3 ring-4 ring-panel">
      {url && (
        <img
          src={url}
          alt={t('Profile picture')}
          data-testid="account-picture-preview"
          className="size-full object-cover"
        />
      )}
    </div>
  );
}

type ProfilePictureDialogProps = {
  file: File | null;
  isSaving: boolean;
  onCancel: () => void;
  onChooseAnother: () => void;
  onSave: (file: File) => void;
  returnFocusRef: RefObject<HTMLButtonElement | null>;
};
