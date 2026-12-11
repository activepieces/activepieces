import { t } from 'i18next';
import { PanelRightClose, Sparkles } from 'lucide-react';

import { Button } from '@/components/ui/button';

import { useAssistantPanel } from './assistant-panel-store';

export function AssistantPanel() {
  const setOpen = useAssistantPanel((s) => s.setOpen);
  return (
    <section
      aria-label={t('Assistant')}
      className="flex h-full min-h-0 flex-col bg-panel"
    >
      <header className="flex h-14 shrink-0 items-center gap-2 border-b border-gray-6 pr-3 pl-4">
        <Sparkles aria-hidden className="size-4 shrink-0 text-gray-12" />
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium text-gray-12">
          {t('Assistant')}
        </h2>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t('Hide Assistant')}
          onClick={() => setOpen(false)}
        >
          <PanelRightClose />
        </Button>
      </header>
      <div className="min-h-0 flex-1" />
    </section>
  );
}
