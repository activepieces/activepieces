// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { revealViewportUtils } from '@/app/builder/flow-canvas/utils/reveal-viewport';

describe('revealViewportUtils.revealViewport', () => {
  it('moves a step out from under the steps panel', () => {
    const next = reveal({ cardsLeft: 0, zoom: 1, zoomOutToFit: false });

    expect(next).toEqual({ x: PANEL + MARGIN, y: 100, zoom: 1 });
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
  it('insets only while a run shows the open panel', () => {
    expect(
      revealViewportUtils.stepsPanelInset({ hasRun: true, isPanelOpen: true }),
    ).toBe(PANEL);
    expect(
      revealViewportUtils.stepsPanelInset({ hasRun: false, isPanelOpen: true }),
    ).toBe(0);
    expect(
      revealViewportUtils.stepsPanelInset({ hasRun: true, isPanelOpen: false }),
    ).toBe(0);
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
    viewport: { x: 100, y: 100, zoom },
    view: { left: PANEL, width: VIEW_WIDTH, height: 800 },
    zoomOutToFit,
  });
  if (!next) {
    throw new Error('expected the viewport to move');
  }
  return next;
}
