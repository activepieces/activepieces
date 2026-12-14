import { Viewport } from '@xyflow/react';

import { RUN_STEPS_PANEL } from '../../run-details/run-steps-utils';

function revealViewport({
  step,
  cardsLeft,
  viewport,
  view,
  zoomOutToFit,
}: {
  step: { left: number; top: number; width: number; height: number };
  cardsLeft: number;
  viewport: Viewport;
  view: { left: number; width: number; height: number };
  zoomOutToFit: boolean;
}): Viewport | null {
  const viewWidth = view.width - view.left;
  const fitZoom =
    (viewWidth - 2 * SIDE_MARGIN) / (step.left + step.width - cardsLeft);
  const zoom = zoomOutToFit
    ? Math.min(viewport.zoom, Math.max(MIN_ZOOM_TO_FIT, fitZoom))
    : viewport.zoom;
  const x = viewport.x + step.left * (viewport.zoom - zoom);
  const y = viewport.y + step.top * (viewport.zoom - zoom);
  const stepLeft = step.left * zoom + x - view.left;
  const stepWidth = step.width * zoom;
  const contentLeft = cardsLeft * zoom + x - view.left;
  const contentWidth = stepLeft + stepWidth - contentLeft;
  const fitsWithCards = contentWidth <= viewWidth - 2 * SIDE_MARGIN + 1;
  const deltaX = fitsWithCards
    ? distanceIntoView({
        start: contentLeft,
        size: contentWidth,
        viewSize: viewWidth,
        margin: SIDE_MARGIN,
      })
    : distanceIntoView({
        start: stepLeft,
        size: stepWidth,
        viewSize: viewWidth,
        margin: SIDE_MARGIN,
      });
  const deltaY = distanceIntoView({
    start: step.top * zoom + y,
    size: step.height * zoom,
    viewSize: view.height,
    margin: VERTICAL_MARGIN,
  });
  if (deltaX === 0 && deltaY === 0 && zoom === viewport.zoom) {
    return null;
  }
  return { x: x + deltaX, y: y + deltaY, zoom };
}

function distanceIntoView({
  start,
  size,
  viewSize,
  margin,
}: {
  start: number;
  size: number;
  viewSize: number;
  margin: number;
}): number {
  if (start < margin) {
    return margin - start;
  }
  const end = start + size;
  if (end > viewSize - margin) {
    return Math.max(viewSize - margin - end, margin - start);
  }
  return 0;
}

const SIDE_MARGIN = 32;
const MIN_ZOOM_TO_FIT = 0.6;
const VERTICAL_MARGIN = 100;

function stepsPanelInset({
  hasRun,
  isPanelOpen,
}: {
  hasRun: boolean;
  isPanelOpen: boolean;
}): number {
  return hasRun && isPanelOpen
    ? RUN_STEPS_PANEL.left + RUN_STEPS_PANEL.width
    : 0;
}

export const revealViewportUtils = { revealViewport, stepsPanelInset };
