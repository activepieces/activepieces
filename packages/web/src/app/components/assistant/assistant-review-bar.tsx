import { t } from 'i18next';
import { Sparkles } from 'lucide-react';
import { createPortal } from 'react-dom';

import { Button } from '@/components/ui/button';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';

import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';

export function AssistantReviewBar({
  label,
  keepLabel,
  onKeep,
  onDiscard,
}: {
  label: string;
  keepLabel: string;
  onKeep: () => void;
  onDiscard: () => void;
}) {
  const open = useAssistantPanel((s) => s.open);
  const width = useAssistantPanel((s) => s.width);
  const phone = windowSizeHooks.useIsPhone();
  const offset = open && !phone ? width : 0;
  return createPortal(
    <div
      role="region"
      aria-label={t('Review changes')}
      data-assistant-review-bar=""
      className="fixed bottom-6 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2 rounded-xl border border-gray-6 bg-panel py-2 pr-2 pl-4 shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2"
      style={{ left: `calc((100vw - ${offset}px) / 2)` }}
    >
      <Sparkles aria-hidden className="size-4 shrink-0 text-gray-11" />
      <span className="min-w-0 truncate text-sm text-gray-12">{label}</span>
      <Button size="sm" variant="outline" onClick={onDiscard}>
        {t('Discard')}
      </Button>
      <Button size="sm" onClick={onKeep}>
        {keepLabel}
      </Button>
    </div>,
    document.body,
  );
}
