import { t } from 'i18next';
import { CloudCheck } from 'lucide-react';
import { useState } from 'react';

import { cn } from '@/lib/utils';

import { SaveStatus } from '../hooks/tables-v2-hooks';

export function TableV2SaveStatusPill({
  status: { isSaving, lastSave },
}: {
  status: SaveStatus;
}) {
  const [lastSaveAtMount] = useState(lastSave?.submittedAt);
  const lastSavedAt =
    lastSave?.status === 'success' ? lastSave.submittedAt : undefined;
  const isJustSaved =
    !isSaving && lastSavedAt !== undefined && lastSavedAt !== lastSaveAtMount;
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex"
      data-testid="table-v2-save-status"
      data-phase={isSaving ? 'SAVING' : isJustSaved ? 'SAVED' : 'IDLE'}
    >
      {isSaving && (
        <span
          className={cn(
            PILL_CLASS_NAME,
            'border-gray-6 bg-gray-3 text-gray-12 delay-150 fill-mode-both',
          )}
        >
          <span
            aria-hidden="true"
            className="size-3 animate-spin rounded-full border-2 border-current/20 border-t-current motion-reduce:animate-none"
          />
          {t('Saving…')}
        </span>
      )}
      {isJustSaved && (
        <span key={lastSavedAt} className="inline-flex animate-fade-away">
          <span
            className={cn(PILL_CLASS_NAME, 'border-transparent text-gray-11')}
          >
            <CloudCheck className="size-3.5" />
            {t('Saved')}
          </span>
        </span>
      )}
    </div>
  );
}

const PILL_CLASS_NAME =
  'inline-flex h-6.5 items-center gap-1.5 rounded-full border pr-2.5 pl-2 text-xs font-medium whitespace-nowrap animate-in fade-in slide-in-from-bottom-[3px] duration-200 ease-(--ease-ap-out) motion-reduce:animate-none';
