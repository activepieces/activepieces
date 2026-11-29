import type { CSSProperties } from 'react';

export const NOTCH = 48;
export const NOTCH_BOX = 100;
export const NOTCH_FILLET = Math.min(22, NOTCH * 0.37);
// Gap between the notch and UI placed to its right.
const NOTCH_GAP = 12;
// The notch is drawn from the left edge of the page card (the canvas starts
// 1px inside, past the card border).
const CARD_BORDER = 1;

export const NOTCH_CLEARANCE_VAR = '--notch-clearance';

export type ClearanceStyle = CSSProperties & Record<`--${string}`, string>;

export function clearanceValue({
  chatOn,
  chatWidth,
}: {
  chatOn: boolean;
  chatWidth: string;
}): string | undefined {
  const notchVisible = chatOn && chatWidth === 'closed';
  if (!notchVisible) {
    return undefined;
  }
  return `${NOTCH + NOTCH_FILLET + NOTCH_GAP - CARD_BORDER}px`;
}
