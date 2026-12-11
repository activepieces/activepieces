import { t } from 'i18next';
import { ChevronDown } from 'lucide-react';

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { focusRing } from '@/features/chat/lib/focus-ring';
import { cn } from '@/lib/utils';

import { useAssistantPanel } from './assistant-panel-store';

export function AssistantModeMenu() {
  const mode = useAssistantPanel((s) => s.mode);
  const setMode = useAssistantPanel((s) => s.setMode);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex h-8 shrink-0 items-center gap-1 rounded-md px-2 text-xs text-gray-11 transition-colors duration-(--dur-micro) ease-[ease] hover:bg-gray-3 hover:text-gray-12',
            focusRing,
          )}
        >
          {mode === 'do' ? t('Do it') : t('Ask first')}
          <ChevronDown className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuRadioGroup
          value={mode}
          onValueChange={(value) => setMode(value === 'do' ? 'do' : 'ask')}
        >
          <DropdownMenuRadioItem value="ask" className="items-start">
            <span className="flex flex-col">
              <span>{t('Ask first')}</span>
              <span className="text-xs text-gray-11">
                {t('Shows every change and waits for you')}
              </span>
            </span>
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="do" className="items-start">
            <span className="flex flex-col">
              <span>{t('Do it')}</span>
              <span className="text-xs text-gray-11">
                {t(
                  'Makes changes you can undo right away. Still asks before sending, deleting or publishing.',
                )}
              </span>
            </span>
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
