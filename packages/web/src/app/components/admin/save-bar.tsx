import { t } from 'i18next';
import { ReactNode, RefObject, useEffect, useRef } from 'react';
import { createPath } from 'react-router-dom';

import {
  LeaveWithoutSavingDialog,
  useWarnBeforeLosingChanges,
} from '@/components/custom/leave-without-saving';
import { Button } from '@/components/ui/button';
import { AdminControl, adminControl } from '@/lib/admin-control';
import { statusColors } from '@/lib/status-colors';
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
  error,
  leaveGuard,
  saveControl,
  locked,
  width = 'full',
  children,
}: SaveBarProps) {
  const showSave = !locked || locked.canSaveRest === true;
  const { blocker } = leaveGuard;
  return (
    <div
      data-slot="save-bar"
      className={cn(adminSurface.saveBar, 'sticky bottom-0 z-20 mt-auto')}
    >
      <div
        className={cn(
          'flex w-full flex-wrap items-center justify-end gap-2 px-4 py-3 md:px-6',
          width === 'content' && adminLayout.contentWidth,
          width === 'wide' && adminLayout.wideWidth,
        )}
      >
        <div className="flex min-w-0 flex-1 items-center">
          <div role="status" className="flex min-w-0 items-center">
            {!error && (
              <SaveBarState saving={saving} dirty={dirty} locked={locked} />
            )}
          </div>
          {error && <SaveBarError reason={error} />}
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
      </div>
      <LeaveWithoutSavingDialog
        open={blocker.state === 'blocked'}
        saving={saving}
        description={t(
          "Your changes aren't saved. If you leave, they'll be lost.",
        )}
        onKeepEditing={() => blocker.reset?.()}
        onDiscard={() => blocker.proceed?.()}
      />
    </div>
  );
}

export function useSaveBarGuard({
  dirty,
  saving,
  standDown,
}: {
  dirty: boolean;
  saving: boolean;
  standDown?: RefObject<boolean>;
}) {
  const ownStandDown = useRef(false);
  const blocker = useWarnBeforeLosingChanges({
    hasChanges: dirty || saving,
    standDown: standDown ?? ownStandDown,
  });
  const blockerRef = useRef(blocker);
  blockerRef.current = blocker;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const left = () => !mounted.current;
  return {
    blocker,
    left,
    leaveIfWaiting: () => {
      if (left()) {
        return;
      }
      const latest = blockerRef.current;
      if (latest.state === 'blocked') {
        latest.proceed();
      }
    },
    reload: () => {
      if (left()) {
        return;
      }
      const latest = blockerRef.current;
      if (latest.state === 'blocked') {
        window.location.assign(createPath(latest.location));
        return;
      }
      window.location.reload();
    },
  };
}

function SaveBarError({ reason }: { reason: string }) {
  return (
    <p
      role="alert"
      title={reason}
      className="flex min-w-0 items-start gap-2 text-sm"
    >
      <span
        aria-hidden
        className={cn(
          'mt-1.5 size-2 shrink-0 rounded-full',
          statusColors.of(SaveBarStatus.FAILED).dot,
        )}
      />
      <span className="line-clamp-2 text-pretty">
        <span className="font-medium text-danger-11">
          {t("Couldn't save changes.")}
        </span>{' '}
        <span className="text-gray-11">{reason}</span>
      </span>
    </p>
  );
}

function SaveBarState({
  saving,
  dirty,
  locked,
}: Pick<SaveBarProps, 'saving' | 'dirty' | 'locked'>) {
  if (saving) {
    return (
      <StatusDot status={SaveBarStatus.SAVING} pulse className="text-gray-11">
        {t('Saving...')}
      </StatusDot>
    );
  }
  if (locked) {
    return (
      <StatusDot status={SaveBarStatus.LOCKED} className="text-gray-11">
        {locked.message}
      </StatusDot>
    );
  }
  if (!dirty) {
    return null;
  }
  return (
    <StatusDot status={SaveBarStatus.UNSAVED} className="text-gray-11">
      {t('You have unsaved changes')}
    </StatusDot>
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
  error?: string;
  leaveGuard: SaveBarGuard;
  saveControl?: AdminControl;
  locked?: SaveBarLock;
  width?: 'full' | 'content' | 'wide';
  children?: ReactNode;
};

type SaveBarGuard = ReturnType<typeof useSaveBarGuard>;

export type SaveBarLock = {
  message: ReactNode;
  action: ReactNode;
  canSaveRest?: boolean;
};
