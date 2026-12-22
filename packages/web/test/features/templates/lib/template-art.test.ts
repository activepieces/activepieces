import {
  FlowAction,
  FlowActionType,
  FlowTrigger,
  FlowTriggerType,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { templateArt } from '@/features/templates/lib/template-art';

describe('templateArt.route', () => {
  it('stops at each app in flow order, at most four', () => {
    const trigger = flow([
      pieceStep({ name: 'step_1', piece: 'gmail' }),
      codeStep({ name: 'step_2' }),
      pieceStep({ name: 'step_3', piece: 'notion' }),
      pieceStep({ name: 'step_4', piece: 'airtable' }),
      pieceStep({ name: 'step_5', piece: 'discord' }),
    ]);
    const logos = new Map([
      ['@activepieces/piece-slack', 'slack.svg'],
      ['@activepieces/piece-gmail', 'gmail.svg'],
      ['@activepieces/piece-notion', 'notion.svg'],
      ['@activepieces/piece-airtable', 'airtable.svg'],
      ['@activepieces/piece-discord', 'discord.svg'],
    ]);

    expect(shown(templateArt.route({ trigger, logos }))).toEqual([
      { label: 'slack trigger', logoUrl: 'slack.svg' },
      { label: 'gmail step_1', logoUrl: 'gmail.svg' },
      { label: 'notion step_3', logoUrl: 'notion.svg' },
      { label: 'airtable step_4', logoUrl: 'airtable.svg' },
    ]);
  });

  it('shows an app once, at its first step', () => {
    const trigger = flow([
      pieceStep({ name: 'step_1', piece: 'gmail' }),
      pieceStep({ name: 'step_2', piece: 'slack' }),
      pieceStep({ name: 'step_3', piece: 'notion' }),
      pieceStep({ name: 'step_4', piece: 'gmail' }),
    ]);

    expect(
      templateArt
        .route({ trigger, logos: new Map() })
        .map(({ label }) => label),
    ).toEqual(['slack trigger', 'gmail step_1', 'notion step_3']);
  });

  it('shows one stop without a logo when the flow uses no apps', () => {
    expect(
      shown(
        templateArt.route({ trigger: flowWithoutApps(), logos: new Map() }),
      ),
    ).toEqual([{ label: 'Select Trigger', logoUrl: undefined }]);
  });

  it('keeps the place of an app whose logo is unknown', () => {
    const trigger = flow([
      pieceStep({ name: 'step_1', piece: 'gmail' }),
      pieceStep({ name: 'step_2', piece: 'notion' }),
    ]);
    const logos = new Map([
      ['@activepieces/piece-slack', 'slack.svg'],
      ['@activepieces/piece-notion', 'notion.svg'],
    ]);

    expect(shown(templateArt.route({ trigger, logos }))).toEqual([
      { label: 'slack trigger', logoUrl: 'slack.svg' },
      { label: 'gmail step_1', logoUrl: undefined },
      { label: 'notion step_2', logoUrl: 'notion.svg' },
    ]);
  });
});

describe('templateArt.flightPath', () => {
  const stops = templateArt.route({
    trigger: flow([
      pieceStep({ name: 'step_1', piece: 'gmail' }),
      pieceStep({ name: 'step_2', piece: 'notion' }),
    ]),
    logos: new Map(),
  });

  it('runs through every stop, from the first to the last', () => {
    const path = templateArt.flightPath({ stops, width: 300, lift: 1 });

    expect(anchors(path).map(({ x }) => x)).toEqual([50, 150, 250]);
  });

  it('is level at rest and alternates high and low when lifted', () => {
    const heights = (lift: number) =>
      anchors(templateArt.flightPath({ stops, width: 300, lift })).map(
        ({ y }) => y,
      );
    const [first, second, third] = heights(1);

    expect(new Set(heights(0)).size).toBe(1);
    expect(second).toBeGreaterThan(first);
    expect(third).toBe(first);
  });
});

function anchors(path: string): { x: number; y: number }[] {
  return path
    .split(/[MC]/)
    .filter(Boolean)
    .map((segment) => {
      const [y, x] = segment.trim().split(' ').map(Number).reverse();
      return { x, y };
    });
}

function shown(stops: ReturnType<typeof templateArt.route>) {
  return stops.map(({ label, logoUrl }) => ({ label, logoUrl }));
}

function flow(steps: FlowAction[]): FlowTrigger {
  return {
    name: 'trigger',
    valid: true,
    displayName: 'slack trigger',
    type: FlowTriggerType.PIECE,
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    settings: {
      pieceName: '@activepieces/piece-slack',
      pieceVersion: '0.1.0',
      triggerName: 'new_message',
      input: {},
      propertySettings: {},
    },
    nextAction: chain(steps),
  };
}

function flowWithoutApps(): FlowTrigger {
  return {
    name: 'trigger',
    valid: false,
    displayName: 'Select Trigger',
    type: FlowTriggerType.EMPTY,
    settings: {},
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    nextAction: chain([codeStep({ name: 'step_1' })]),
  };
}

function chain(steps: FlowAction[]): FlowAction | undefined {
  return steps.reduceRight<FlowAction | undefined>(
    (nextAction, step) => ({ ...step, nextAction }),
    undefined,
  );
}

function pieceStep({
  name,
  piece,
}: {
  name: string;
  piece: string;
}): FlowAction {
  return {
    name,
    valid: true,
    displayName: `${piece} ${name}`,
    skip: false,
    type: FlowActionType.PIECE,
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    settings: {
      pieceName: `@activepieces/piece-${piece}`,
      pieceVersion: '0.1.0',
      actionName: 'run',
      input: {},
      propertySettings: {},
      errorHandlingOptions: undefined,
    },
  };
}

function codeStep({ name }: { name: string }): FlowAction {
  return {
    name,
    valid: true,
    displayName: 'Code',
    skip: false,
    type: FlowActionType.CODE,
    lastUpdatedDate: '2026-01-01T00:00:00.000Z',
    settings: {
      sourceCode: { code: '', packageJson: '{}' },
      input: {},
      errorHandlingOptions: undefined,
    },
  };
}
