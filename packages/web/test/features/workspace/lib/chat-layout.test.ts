// @vitest-environment jsdom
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

  it('floats over the page when floating is on', () => {
    expect(chatLayoutUtils.widthFor({ ...base, floating: true })).toBe(
      'floating',
    );
    expect(
      chatLayoutUtils.widthFor({ ...base, floating: true, open: false }),
    ).toBe('closed');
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

  it('keeps the anchored corner still when a resize hits a limit', () => {
    expect(
      chatLayoutUtils.clampFloatRect({
        rect: { x: -50, y: 100, w: 700, h: 500 },
        bounds,
        keep: 'bottom-right',
      }),
    ).toEqual({ x: 90, y: 100, w: 560, h: 500 });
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
});

describe('chatLayoutUtils.canFloat', () => {
  it.each([
    [454, true],
    [453, false],
  ])('floats only when the page card is %ipx tall or more', (height, fits) => {
    window.innerWidth = 1440;
    document.body.innerHTML = `<div id="card"><div id="${chatLayoutUtils.PANEL_ID}"></div></div>`;
    const card = document.getElementById('card');
    if (card)
      card.getBoundingClientRect = () => new DOMRect(0, 0, 1000, height);
    expect(chatLayoutUtils.canFloat()).toBe(fits);
    document.body.innerHTML = '';
  });
});

describe('chatLayoutUtils.dockedBox', () => {
  it('lands left of the sidebar that folds when the chat docks', () => {
    expect(
      chatLayoutUtils.dockedBox({
        box: { left: 249, top: 13, width: 1000, height: 800 },
        railOpen: true,
        tight: false,
      }),
    ).toEqual({ left: 49, top: 13, right: 1249, bottom: 813 });
  });

  it('uses the docked inset when the builder card is tight', () => {
    expect(
      chatLayoutUtils.dockedBox({
        box: { left: 55, top: 7, width: 1000, height: 880 },
        railOpen: false,
        tight: true,
      }),
    ).toEqual({ left: 49, top: 7, right: 1053, bottom: 881 });
  });
});

describe('chatLayoutUtils.toastPlacementFor', () => {
  it('keeps toasts in the default corner without a chat panel', () => {
    expect(chatLayoutUtils.toastPlacementFor(null)).toEqual({
      position: 'bottom-right',
      offset: undefined,
    });
  });

  it('moves toasts away from a chat docked on the right', () => {
    expect(chatLayoutUtils.toastPlacementFor('right').position).toBe(
      'bottom-left',
    );
  });

  it('keeps toasts off the composer of a full-page chat', () => {
    expect(chatLayoutUtils.toastPlacementFor('full')).toEqual({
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
