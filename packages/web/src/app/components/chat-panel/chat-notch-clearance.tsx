import type { CSSProperties, ReactNode, Ref } from 'react';

import { useChatOn } from '@/features/workspace/lib/use-chat-on';
import { windowSizeHooks } from '@/features/workspace/lib/window-size-hooks';

import { useChatWidth } from './chat-window';
import type { ChatWidth } from '@/features/workspace/lib/chat-layout';

function notchClearance({
  chatOn,
  chatWidth,
  phone,
}: {
  chatOn: boolean;
  chatWidth: ChatWidth;
  phone: boolean;
}): string | undefined {
  // Same condition as ChatNotch: rendered (chat on, not a phone) and visible
  // (chat closed). Otherwise consumers keep their own default inset.
  const notchVisible = chatOn && !phone && chatWidth === 'closed';
  return notchVisible
    ? `${Math.round(NOTCH + NOTCH_FILLET + NOTCH_GAP)}px`
    : undefined;
}

/**
 * Container that sets `--notch-clearance` while the chat notch shows,
 * so bottom-left UI (canvas controls, table footer, save bar) sits right of it. Lives here, not in the page, so
 * chat changes only re-render this wrapper.
 */
function NotchClearanceContainer({
  ref,
  className,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  className?: string;
  children: ReactNode;
}) {
  const chatOn = useChatOn();
  const chatWidth = useChatWidth();
  const phone = windowSizeHooks.useIsPhone();
  const value = notchClearance({ chatOn, chatWidth, phone });
  const style: (CSSProperties & Record<`--${string}`, string>) | undefined =
    value === undefined ? undefined : { [CLEARANCE_VAR]: value };
  return (
    <div ref={ref} style={style} className={className}>
      {children}
    </div>
  );
}

export { notchClearance, NotchClearanceContainer };

export const NOTCH = 48;
export const NOTCH_BOX = 100;
const MAX_FILLET = 22;
const FILLET_SHARE = 0.37;
export const NOTCH_FILLET = Math.min(MAX_FILLET, NOTCH * FILLET_SHARE);
// Gap between the notch and UI placed to its right. The notch is drawn flush
// with the left edge of the page, so there is no extra inset to add.
const NOTCH_GAP = 12;

const CLEARANCE_VAR = '--notch-clearance';
