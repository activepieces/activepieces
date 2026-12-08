import { t } from 'i18next';
import { AnimatePresence, motion } from 'motion/react';
import { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { SaveBarStatus } from '@/lib/statuses';
import { cn } from '@/lib/utils';

import { adminLayout } from './admin-layout';
import { adminSurface } from './admin-surface';
import { StatusDot } from './status-dot';

export function SaveBar({
  dirty,
  saving,
  disabled = false,
  onSave,
  onDiscard,
  canDiscard,
  saveLabel,
  discardLabel,
  status,
  saveControl,
  locked,
  width = 'full',
  floating = false,
  children,
}: SaveBarProps) {
  const showSave = !locked || locked.canSaveRest === true;
  const content = (
    <>
      <div role="status" className="flex min-w-0 flex-1 items-center">
        {status ??
          (locked ? (
            <StatusDot status={SaveBarStatus.LOCKED} className="text-gray-11">
              {locked.message}
            </StatusDot>
          ) : (
            dirty && (
              <StatusDot
                status={SaveBarStatus.UNSAVED}
                className="text-gray-11"
              >
                {t('You have unsaved changes')}
              </StatusDot>
            )
          ))}
      </div>
      {children}
      {onDiscard && (
        <Button
          type="button"
          variant="outline"
          disabled={!(canDiscard ?? dirty) || saving}
          onClick={onDiscard}
        >
          {discardLabel ?? t('Cancel')}
        </Button>
      )}
      {showSave && (
        <Button
          {...adminControl(saveControl)}
          type={onSave ? 'button' : 'submit'}
          onClick={onSave}
          loading={saving}
          disabled={!dirty || disabled}
          variant={locked ? 'outline' : 'default'}
        >
          {saveLabel ?? t('Save')}
        </Button>
      )}
      {locked?.action}
    </>
  );
  if (floating) {
    const visible = dirty || saving;
    return (
      <>
        {visible && <div aria-hidden className="h-20 shrink-0" />}
        <AnimatePresence>
          {visible && (
            <motion.div
              data-slot="save-bar"
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 80, opacity: 0 }}
              transition={{ type: 'spring', damping: 25, stiffness: 300 }}
              className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2"
            >
              <div className="flex items-center gap-3 rounded-xl border bg-panel p-2 pl-4 shadow-lg">
                {content}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </>
    );
  }
  return (
    <div
      data-slot="save-bar"
      className={cn(adminSurface.saveBar, 'sticky bottom-0 z-20 mt-auto')}
    >
      <div
        className={cn(
          'flex w-full flex-wrap items-center justify-end gap-2 px-4 py-3 md:px-6',
          width === 'content' && adminLayout.contentWidth,
        )}
      >
        {content}
      </div>
    </div>
  );
}

type SaveBarProps = {
  dirty: boolean;
  saving: boolean;
  disabled?: boolean;
  onSave?: () => void;
  onDiscard?: () => void;
  canDiscard?: boolean;
  saveLabel?: string;
  discardLabel?: string;
  status?: ReactNode;
  saveControl?: AdminControl;
  locked?: SaveBarLock;
  width?: 'full' | 'content';
  floating?: boolean;
  children?: ReactNode;
};

export type SaveBarLock = {
  message: ReactNode;
  action: ReactNode;
  canSaveRest?: boolean;
};
