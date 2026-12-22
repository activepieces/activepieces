import {
  FlowActionType,
  FlowTrigger,
  FlowTriggerType,
  flowStructureUtil,
} from '@activepieces/shared';

function route({ trigger, logos }: RouteParams): TemplateArtStop[] {
  const steps = trigger ? flowStructureUtil.getAllSteps(trigger) : [];
  const pieceSteps = steps.flatMap((step) =>
    step.type === FlowActionType.PIECE || step.type === FlowTriggerType.PIECE
      ? [{ step, pieceName: step.settings.pieceName }]
      : [],
  );
  const firstPerPiece = pieceSteps
    .filter(
      ({ pieceName }, index) =>
        pieceSteps.findIndex((other) => other.pieceName === pieceName) ===
        index,
    )
    .slice(0, MAX_STOPS);
  const fallback = steps.slice(0, 1).map((step) => ({ step, pieceName: '' }));
  const chosen = firstPerPiece.length > 0 ? firstPerPiece : fallback;
  return chosen.map(({ step, pieceName }, index) => ({
    key: step.name,
    label: step.displayName,
    logoUrl: logos.get(pieceName),
    x:
      chosen.length > 1
        ? EDGE + ((1 - EDGE * 2) * index) / (chosen.length - 1)
        : 0.5,
    restY: REST_Y,
    liftedY: index % 2 === 0 ? HIGH_Y : LOW_Y,
  }));
}

function flightPath({ stops, width, lift }: FlightPathParams): string {
  const points = stops.map((stop) => ({
    x: Math.round(stop.x * width),
    y: stop.restY + (stop.liftedY - stop.restY) * lift,
  }));
  return points
    .map(({ x, y }, index) => {
      if (index === 0) return `M${x} ${y}`;
      const previous = points[index - 1];
      const middle = (previous.x + x) / 2;
      return `C${middle} ${previous.y} ${middle} ${y} ${x} ${y}`;
    })
    .join(' ');
}

const EDGE = 1 / 6;
const REST_Y = 39;
const HIGH_Y = 54;
const LOW_Y = 82;

const MAX_STOPS = 4;

export const templateArt = { route, flightPath };

export type TemplateArtStop = {
  key: string;
  label: string;
  logoUrl: string | undefined;
  x: number;
  restY: number;
  liftedY: number;
};

type RouteParams = {
  trigger: FlowTrigger | undefined;
  logos: ReadonlyMap<string, string>;
};

type FlightPathParams = {
  stops: TemplateArtStop[];
  width: number;
  lift: number;
};
