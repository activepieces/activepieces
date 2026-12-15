import { t } from 'i18next';
import { Shield, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';

import { TextWithTooltip } from '@/components/custom/text-with-tooltip';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { cn } from '@/lib/utils';

import { PageChip } from '../lib/page-context';

import { noteStripMotion } from './note-strip';

export function PageContextChip({
  chip,
  onRemove,
}: {
  chip: PageChip;
  onRemove: () => void;
}) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      className="flex h-6 min-w-0 items-center gap-1.5 rounded-md bg-gray-3 pr-1.5 pl-2"
      onClick={(event) => event.stopPropagation()}
      {...noteStripMotion(reduced)}
    >
      {chip.admin && (
        <Shield aria-hidden className="size-3 shrink-0 text-gray-11" />
      )}
      {chip.section && (
        <>
          <span className="shrink-0 text-xs leading-4 text-gray-11">
            {chip.section}
          </span>
          <span aria-hidden className="shrink-0 text-xs leading-4 text-gray-8">
            /
          </span>
        </>
      )}
      <TextWithTooltip tooltipMessage={chip.name}>
        <span className="max-w-40 min-w-0 truncate text-xs leading-4 font-medium text-gray-12">
          {chip.name}
        </span>
      </TextWithTooltip>
      <button
        type="button"
        aria-label={t('Remove page')}
        onClick={onRemove}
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
