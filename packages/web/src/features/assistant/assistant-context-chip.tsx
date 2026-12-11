import { t } from 'i18next';
import { Eye, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { useLocation } from 'react-router-dom';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { noteStripMotion } from '@/features/chat/components/note-strip';
import { adminPageDismissal } from '@/features/chat/lib/admin-page-dismissal';
import { adminPageUtils } from '@/features/chat/lib/admin-pages';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { cn } from '@/lib/utils';

import {
  assistantContextUtils,
  useCurrentAssistantContext,
} from './assistant-context';

export function AssistantContextChip() {
  const reduced = useReducedMotion();
  const context = useCurrentAssistantContext();
  const { pathname } = useLocation();
  const adminPage = adminPageUtils.match(pathname);
  const adminHidden = adminPageDismissal.useIsDismissed(adminPage?.key);
  const label = context
    ? assistantContextUtils.chipParts(context).join(' · ')
    : adminPage?.readable && !adminHidden
    ? t('Admin · {page}', { page: adminPage.name })
    : null;
  if (!label) return null;
  const remove = () => {
    if (context) {
      assistantContextUtils.dismiss();
    } else if (adminPage) {
      adminPageDismissal.dismiss(adminPage.key);
    }
  };
  const text = t('Sees: {what}', { what: label });
  return (
    <motion.div
      key="assistant-context"
      data-assistant-context-chip=""
      className="flex h-6 min-w-0 items-center gap-1.5 rounded-md bg-gray-3 pr-1.5 pl-2"
      onClick={(event) => event.stopPropagation()}
      {...noteStripMotion(reduced)}
    >
      <Eye aria-hidden className="size-3 shrink-0 text-gray-11" />
      <TextWithTooltip tooltipMessage={text}>
        <span className="max-w-64 min-w-0 truncate text-xs leading-4 text-gray-12">
          {text}
        </span>
      </TextWithTooltip>
      <button
        type="button"
        aria-label={t('Stop sharing this page')}
        onClick={remove}
        className={cn(
          'flex size-4 shrink-0 items-center justify-center rounded-sm text-gray-9 transition-colors duration-(--dur-micro) ease-[ease] hover:text-gray-12',
          focusRing,
        )}
      >
        <X className="size-3" />
      </button>
    </motion.div>
  );
}
