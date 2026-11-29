/**
 * @vitest-environment jsdom
 */
import { describe, expect, it } from 'vitest';

import {
  canShowMinimap,
  MINIMAP_MIN_CANVAS_WIDTH,
} from '@/app/builder/flow-canvas/widgets/use-can-show-minimap';

describe('canShowMinimap', () => {
  it('hides below the minimum width while the notch is shown', () => {
    expect(
      canShowMinimap({
        notchShown: true,
        width: MINIMAP_MIN_CANVAS_WIDTH - 1,
      }),
    ).toBe(false);
    expect(
      canShowMinimap({ notchShown: true, width: MINIMAP_MIN_CANVAS_WIDTH }),
    ).toBe(true);
  });
  it('shows at any width without the notch', () => {
    expect(canShowMinimap({ notchShown: false, width: 300 })).toBe(true);
  });
  it('shows before the canvas is measured', () => {
    expect(canShowMinimap({ notchShown: true, width: 0 })).toBe(true);
  });
});
