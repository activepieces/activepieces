import { describe, expect, it } from 'vitest';

import { chatLayoutUtils } from '@/features/workspace/lib/chat-layout';

const base: Parameters<typeof chatLayoutUtils.widthFor>[0] = {
  fullPage: false,
  open: true,
  mode: 'right',
  phone: false,
  floating: false,
};

describe('chatLayoutUtils.widthFor', () => {
  it('is full on the chat page even when the dock is closed', () => {
    expect(
      chatLayoutUtils.widthFor({ ...base, fullPage: true, open: false }),
    ).toBe('full');
  });

  it('docks on the saved side off phones', () => {
    expect(chatLayoutUtils.widthFor(base)).toBe('right');
    expect(chatLayoutUtils.widthFor({ ...base, mode: 'left' })).toBe('left');
  });

  it('uses the bottom sheet on phones', () => {
    expect(chatLayoutUtils.widthFor({ ...base, phone: true })).toBe('sheet');
    expect(
      chatLayoutUtils.widthFor({ ...base, phone: true, floating: true }),
    ).toBe('sheet');
    expect(
      chatLayoutUtils.widthFor({ ...base, open: false, phone: true }),
    ).toBe('closed');
  });

  it('is closed when not open', () => {
    expect(chatLayoutUtils.widthFor({ ...base, open: false })).toBe('closed');
  });
});

describe('chatLayoutUtils.dockWidthFor', () => {
  it('keeps a width between 320 and 640', () => {
    expect(chatLayoutUtils.dockWidthFor(400)).toBe(400);
  });

  it('clamps to 320 and 640', () => {
    expect(chatLayoutUtils.dockWidthFor(900)).toBe(640);
    expect(chatLayoutUtils.dockWidthFor(100)).toBe(320);
  });
});

describe('floating chat placement', () => {
  const bounds = { width: 1000, height: 700 };

  it('keeps a floating chat 16px inside a page card that got smaller', () => {
    expect(
      chatLayoutUtils.clampFloatRect({
        rect: { x: 900, y: 500, w: 400, h: 690 },
        bounds,
      }),
    ).toEqual({ x: 584, y: 16, w: 400, h: 668 });
  });

  it('keeps the card at its corner when the page card resizes', () => {
    const rect = { x: 600, y: 240, w: 380, h: 440 };
    const anchor = chatLayoutUtils.anchorFor({ rect, bounds });
    expect(anchor).toEqual({ corner: 'bottom-right', dx: 20, dy: 20 });
    expect(
      chatLayoutUtils.floatRectFor({
        anchor,
        size: { w: 380, h: 440 },
        bounds: { width: 1400, height: 900 },
      }),
    ).toEqual({ x: 1000, y: 440, w: 380, h: 440 });
  });

  it('snaps an edge that lands near the inset line', () => {
    expect(
      chatLayoutUtils.magnetize({
        rect: { x: 30, y: 200, w: 380, h: 440 },
        bounds,
      }),
    ).toEqual({ x: 16, y: 200, w: 380, h: 440 });
  });
});

describe('chatLayoutUtils.dockIntent', () => {
  const far = { left: 300, right: 300 };
  const none = { left: 0, right: 0 };

  it('shows the dock preview only after a firm push', () => {
    const intent = (left: number) =>
      chatLayoutUtils.dockIntent({
        current: null,
        overshoot: { ...none, left },
        distance: far,
      });
    expect(intent(31)).toBeNull();
    expect(intent(32)).toBe('left');
  });

  it('keeps the preview until the push eases off and the pointer leaves the edge', () => {
    const intent = (left: number, distance: number) =>
      chatLayoutUtils.dockIntent({
        current: 'left',
        overshoot: { ...none, left },
        distance: { ...far, left: distance },
      });
    expect(intent(12, 300)).toBe('left');
    expect(intent(0, 48)).toBe('left');
    expect(intent(11, 49)).toBeNull();
  });

  it('shows the preview when the pointer reaches the page edge', () => {
    expect(
      chatLayoutUtils.dockIntent({
        current: null,
        overshoot: none,
        distance: { left: 300, right: 24 },
      }),
    ).toBe('right');
  });
});

describe('chatLayoutUtils.toastPlacementFor', () => {
  it('keeps toasts in the default corner without a chat panel', () => {
    expect(chatLayoutUtils.toastPlacementFor({
        chatWidth: null,
        floatCorner: null,
      })).toEqual({
      position: 'bottom-right',
      offset: undefined,
    });
  });

  it('moves toasts away from a chat docked on the right', () => {
    expect(
      chatLayoutUtils.toastPlacementFor({
        chatWidth: 'right',
        floatCorner: null,
      }).position,
    ).toBe('bottom-left');
  });

  it('puts toasts on the side away from a floating card', () => {
    const position = (floatCorner: 'top-left' | 'bottom-right') =>
      chatLayoutUtils.toastPlacementFor({ chatWidth: 'floating', floatCorner })
        .position;
    expect(position('top-left')).toBe('bottom-right');
    expect(position('bottom-right')).toBe('bottom-left');
  });

  it('keeps toasts off the composer of a full-page chat', () => {
    expect(chatLayoutUtils.toastPlacementFor({
        chatWidth: 'full',
        floatCorner: null,
      })).toEqual({
      position: 'top-center',
      offset: { top: 120 },
    });
  });
});

describe('chatLayoutUtils.overlaysPage', () => {
  it('overlays when the page beside a minimum-width dock would fall under the comfort width', () => {
    expect(chatLayoutUtils.overlaysPage({ cardWidth: 838 })).toBe(true);
  });

  it('sits beside the page when a comfortable page still fits', () => {
    expect(chatLayoutUtils.overlaysPage({ cardWidth: 1218 })).toBe(false);
  });

  it('sits beside the page exactly at the comfort width', () => {
    expect(chatLayoutUtils.overlaysPage({ cardWidth: 1080 })).toBe(false);
  });
});
