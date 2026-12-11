import { t } from 'i18next';
import { Sparkles } from 'lucide-react';

import { Shortcut } from '@/components/custom/shortcut';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { useAssistantPanel } from '@/features/assistant/assistant-panel-store';
import { useAssistantAvailable } from '@/features/assistant/use-assistant-available';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';

export function ChatMenuItem() {
  const available = useAssistantAvailable();
  const phone = windowSizeHooks.useIsPhone();
  if (!available) {
    return null;
  }
  return (
    <DropdownMenuItem
      onSelect={() => useAssistantPanel.getState().setOpen(true)}
    >
      <Sparkles className="size-4" />
      <span>{t('Ask Assistant')}</span>
      {!phone && (
        <Shortcut
          variant="compact"
          shortcutKey="J"
          withCtrl
          className="ml-auto"
        />
      )}
    </DropdownMenuItem>
  );
}
