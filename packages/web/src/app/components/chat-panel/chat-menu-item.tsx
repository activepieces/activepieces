import { t } from 'i18next';

import { Shortcut } from '@/components/custom/shortcut';
import { ChatSparkIcon } from '@/components/icons/chat-spark';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';

import { useChatSheet } from './chat-window';

// Pages without the sidebar get their way into chat from the page's own menu.
export function ChatMenuItem() {
  const chatOn = useChatOn();
  const phone = windowSizeHooks.useIsPhone();
  const sheet = useChatSheet();
  if (!chatOn) {
    return null;
  }
  return (
    <DropdownMenuItem
      onSelect={() =>
        phone ? sheet.show() : useChatPanel.getState().setOpen(true)
      }
    >
      <ChatSparkIcon className="size-4" />
      <span>{t('Chat')}</span>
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
