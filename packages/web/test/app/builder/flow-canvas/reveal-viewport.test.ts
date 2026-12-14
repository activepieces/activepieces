// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { revealViewportUtils } from '@/app/builder/flow-canvas/utils/reveal-viewport';

describe('revealViewportUtils.revealViewport', () => {
  it('moves a step out from under the steps panel', () => {
    const next = reveal({ cardsLeft: 0, zoom: 1, zoomOutToFit: false });

    expect(next).toEqual({ x: PANEL + MARGIN, y: 100, zoom: 1 });
  });

  it('keeps the top of the flow in place when it zooms out', () => {
    const next = reveal({ cardsLeft: -600, zoom: 1, zoomOutToFit: true });

    expect(next.y).toBe(100);
  });

  it('never zooms in, even below the zoom-out floor', () => {
    const next = reveal({ cardsLeft: -200, zoom: 0.5, zoomOutToFit: true });

    expect(next.zoom).toBe(0.5);
  });

  it('zooms out just enough for the loop cards to clear the panel', () => {
    const next = reveal({ cardsLeft: -600, zoom: 1, zoomOutToFit: true });

    expect(next.zoom).toBeCloseTo((VIEW_WIDTH - PANEL - 2 * MARGIN) / 860);
    expect(-600 * next.zoom + next.x).toBeCloseTo(PANEL + MARGIN);
  });

  it('stops at the floor and keeps the step in view when the cards are too wide', () => {
    const next = reveal({ cardsLeft: -2000, zoom: 1, zoomOutToFit: true });

    expect(next.zoom).toBe(0.6);
    expect(next.x).toBeCloseTo(PANEL + MARGIN);
  });
});

describe('revealViewportUtils.stepsPanelInset', () => {
  it('insets only while the panel is shown on a wide enough canvas', () => {
    expect(
      revealViewportUtils.stepsPanelInset({
        isPanelShown: true,
        canvasWidth: VIEW_WIDTH,
      }),
    ).toBe(PANEL);
    expect(
      revealViewportUtils.stepsPanelInset({
        isPanelShown: false,
        canvasWidth: VIEW_WIDTH,
      }),
    ).toBe(0);
    expect(
      revealViewportUtils.stepsPanelInset({
        isPanelShown: true,
        canvasWidth: 500,
      }),
    ).toBe(0);
  });
});

describe('revealViewportUtils.columnLeft', () => {
  it('centres the column in the canvas without a panel', () => {
    expect(
      revealViewportUtils.columnLeft({
        canvasWidth: 800,
        inset: 0,
        stepWidth: 232,
        zoom: 1,
      }),
    ).toBe(284);
  });

  it('keeps the loop cards beside the column clear of the panel', () => {
    const left = revealViewportUtils.columnLeft({
      canvasWidth: 800,
      inset: PANEL,
      stepWidth: 232,
      zoom: 1,
    });

    expect(left - 182 - 6).toBe(PANEL + MARGIN);
  });
});

const PANEL = 280;
const MARGIN = 32;
const VIEW_WIDTH = 1000;

function reveal({
  cardsLeft,
  zoom,
  zoomOutToFit,
}: {
  cardsLeft: number;
  zoom: number;
  zoomOutToFit: boolean;
}) {
  const next = revealViewportUtils.revealViewport({
    step: { left: 0, top: 0, width: 260, height: 70 },
    cardsLeft,
    contentTop: 0,
    viewport: { x: 100, y: 100, zoom },
    view: { left: PANEL, width: VIEW_WIDTH, height: 800 },
    zoomOutToFit,
  });
  if (!next) {
    throw new Error('expected the viewport to move');
  }
  return next;
}
