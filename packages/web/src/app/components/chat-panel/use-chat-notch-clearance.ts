import { useChatOn } from '@/features/workspace/lib/use-chat-on';

import {
  ClearanceStyle,
  NOTCH_CLEARANCE_VAR,
  clearanceValue,
} from './chat-notch-clearance';
import { useChatWidth } from './chat-window';

/**
 * Style for the canvas container so bottom-left canvas UI sits right of the
 * chat notch. Undefined while the notch is not shown (chat off, embedded,
 * chat open), so children keep their default inset.
 */
export function useChatNotchClearance(): ClearanceStyle | undefined {
  const chatOn = useChatOn();
  const chatWidth = useChatWidth();
  const value = clearanceValue({ chatOn, chatWidth });
  return value === undefined ? undefined : { [NOTCH_CLEARANCE_VAR]: value };
}
