import { useShellHandle } from '@/lib/shell-handle';

import { useChatPanel } from './chat-panel-open';
import { useChatOn } from './use-chat-on';
import { windowSizeHooks } from './window-size-hooks';

export function useDockShown(): boolean {
  const chatOn = useChatOn();
  const fullPage = useShellHandle().chat === 'full';
  const open = useChatPanel((state) => state.open);
  const phone = windowSizeHooks.useIsPhone();
  return chatOn && open && !fullPage && !phone;
}
