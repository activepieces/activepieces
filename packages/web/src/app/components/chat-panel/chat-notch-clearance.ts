import type { CSSProperties } from 'react';

import { NOTCH } from './chat-notch-geometry';

/**
 * Style for the shell container holding the chat notch and the page. It sets
 * the clearance variables only while the notch is shown, so bottom-left page
 * content can pad past it with `pl-(--notch-clearance,<original inset>)`, and
 * scroll lists reaching the corner can pad their end with
 * `pb-(--notch-clearance-bottom,<original padding>)`.
 */
function notchClearanceStyle(
  notchShown: boolean,
): (CSSProperties & Record<`--${string}`, string>) | undefined {
  return notchShown
    ? {
        [CLEARANCE_VAR]: `${NOTCH + NOTCH_GAP - CARD_BORDER}px`,
        [CLEARANCE_BOTTOM_VAR]: `${NOTCH + NOTCH_GAP}px`,
      }
    : undefined;
}

const CLEARANCE_VAR = '--notch-clearance';
const CLEARANCE_BOTTOM_VAR = '--notch-clearance-bottom';
// Gap between the notch's vertical edge and content placed to its right: the
// same 8px that content keeps from the bottom edge (bottom-2).
const NOTCH_GAP = 8;
// The notch is drawn from the outer left edge of the page card, but content
// starts 1px inside the card border.
const CARD_BORDER = 1;

export { notchClearanceStyle, NOTCH_GAP, CARD_BORDER };
