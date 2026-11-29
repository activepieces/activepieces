import type { CSSProperties } from 'react';

import type { ChatWidth } from '@/features/workspace/lib/chat-layout';

/**
 * Style for the shell container holding the chat notch and the page. It sets
 * `--notch-clearance` only while the notch is shown (same condition as
 * ChatNotch), so bottom-left page content can pad past it with
 * `pl-(--notch-clearance,<original inset>)`.
 */
function notchClearanceStyle({
  chatOn,
  chatWidth,
  phone,
}: {
  chatOn: boolean;
  chatWidth: ChatWidth;
  phone: boolean;
}): (CSSProperties & Record<`--${string}`, string>) | undefined {
  const notchShown = chatOn && !phone && chatWidth === 'closed';
  return notchShown
    ? { [CLEARANCE_VAR]: `${NOTCH + NOTCH_GAP}px` }
    : undefined;
}

const CLEARANCE_VAR = '--notch-clearance';
const NOTCH = 48;
const NOTCH_BOX = 100;
const MAX_FILLET = 22;
const FILLET_SHARE = 0.37;
const NOTCH_FILLET = Math.min(MAX_FILLET, NOTCH * FILLET_SHARE);
// Gap between the notch's vertical edge and content placed to its right: the
// same 8px that content keeps from the bottom edge (bottom-2). The notch is
// drawn flush with the left edge of the page, so there is no extra inset.
const NOTCH_GAP = 8;

export { notchClearanceStyle, NOTCH, NOTCH_BOX, NOTCH_FILLET };
