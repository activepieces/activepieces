import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';

import { useChatWidth } from './chat-window';

function useNotchShown(): boolean {
  const chatOn = useChatOn();
  const chatWidth = useChatWidth();
  const phone = windowSizeHooks.useIsPhone();
  const waiting = useChatPanel((s) => s.gateOpen);
  return chatOn && !phone && chatWidth === 'closed' && waiting;
}

export { useNotchShown };
