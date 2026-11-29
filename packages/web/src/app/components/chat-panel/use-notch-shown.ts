import { createContext, useContext } from 'react';

import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';

import { useChatWidth } from './chat-window';

/** Whether the chat notch is visible, given that chat is on: chat closed, not a phone. */
function useIsNotchVisible(): boolean {
  const chatWidth = useChatWidth();
  const phone = windowSizeHooks.useIsPhone();
  return !phone && chatWidth === 'closed';
}

/** Set by AppShell. Pages that are not beside the notch reset it to false. */
const NotchShownContext = createContext(false);

function useNotchShown(): boolean {
  return useContext(NotchShownContext);
}

export { NotchShownContext, useIsNotchVisible, useNotchShown };
