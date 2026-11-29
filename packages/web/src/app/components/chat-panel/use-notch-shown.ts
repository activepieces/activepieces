import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';

import { useChatWidth } from './chat-window';

/**
 * Whether the chat notch is visible, given that chat is on: the dock is
 * closed and this is not a phone. Used by ChatNotch and by AppShell for the
 * clearance, so they cannot drift apart.
 */
function useNotchShown(): boolean {
  const chatWidth = useChatWidth();
  const phone = windowSizeHooks.useIsPhone();
  return !phone && chatWidth === 'closed';
}

export { useNotchShown };
