import { useEmbedding } from '@/components/providers/embed-provider';
import { useChatPanel } from '@/features/workspace/lib/chat-panel-open';
import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';
import { useShellHandle } from '@/lib/shell-handle';

import { useChatWidth } from './chat-window';

function useNoSidebar(): boolean {
  const { shell } = useShellHandle();
  const { embedState } = useEmbedding();
  return (
    shell === 'builder' ||
    (shell !== 'platform' && (embedState.isEmbedded || embedState.hideSideNav))
  );
}

// With the sidebar, the notch only appears while chat waits for an answer.
// Without it (builder, run view, table editor) it is the only way into chat,
// so it stays visible. Phones reach chat from the page menu instead.
function useNotchShown(): boolean {
  const chatOn = useChatOn();
  const chatWidth = useChatWidth();
  const phone = windowSizeHooks.useIsPhone();
  const waiting = useChatPanel((s) => s.gateOpen);
  const noSidebar = useNoSidebar();
  return chatOn && !phone && chatWidth === 'closed' && (waiting || noSidebar);
}

export { useNotchShown, useNoSidebar };
