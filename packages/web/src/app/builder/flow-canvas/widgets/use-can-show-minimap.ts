import { useStore } from '@xyflow/react';

import { useNotchShown } from '@/app/components/chat-panel/use-notch-shown';

/**
 * With the notch shown, a canvas narrower than this has no room for the
 * minimap toggle beside the controls bar, so the minimap hides with it.
 * A width of 0 means "not measured yet" and counts as room.
 */
function canShowMinimap({
  notchShown,
  width,
}: {
  notchShown: boolean;
  width: number;
}): boolean {
  return !notchShown || width === 0 || width >= MINIMAP_MIN_CANVAS_WIDTH;
}

function useCanShowMinimap(): boolean {
  const notchShown = useNotchShown();
  const width = useStore((state) => state.width);
  return canShowMinimap({ notchShown, width });
}

const MINIMAP_MIN_CANVAS_WIDTH = 500;

export { canShowMinimap, useCanShowMinimap, MINIMAP_MIN_CANVAS_WIDTH };
