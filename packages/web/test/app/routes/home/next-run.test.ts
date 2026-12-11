import {
  FlowStatus,
  FlowTriggerType,
  PopulatedFlow,
  TriggerSourceScheduleType,
} from '@activepieces/shared';
import { describe, expect, it } from 'vitest';

import { nextRunUtils } from '@/app/routes/home/next-run';

function flowWith({
  status = FlowStatus.ENABLED,
  published = true,
  cron,
  timezone = 'UTC',
  fromTriggerSource = false,
}: {
  status?: FlowStatus;
  published?: boolean;
  cron: string;
  timezone?: string;
  fromTriggerSource?: boolean;
}): PopulatedFlow {
  return {
    id: 'flow-1',
    status,
    publishedVersionId: published ? 'version-1' : null,
    triggerSource: fromTriggerSource
      ? {
          schedule: {
            type: TriggerSourceScheduleType.CRON_EXPRESSION,
            cronExpression: cron,
            timezone,
          },
        }
      : undefined,
    version: {
      trigger: {
        type: FlowTriggerType.PIECE,
        settings: {
          pieceName: '@activepieces/piece-schedule',
          input: fromTriggerSource ? {} : { cron_expression: cron, timezone },
        },
      },
    },
  } as unknown as PopulatedFlow;
}

const NOW = new Date('2026-12-11T10:15:30Z');

describe('nextRunUtils.nextRunAt', () => {
  it('finds the next weekday morning run', () => {
    const next = nextRunUtils.nextRunAt({
      flow: flowWith({ cron: '0 9 * * 1-5' }),
      now: NOW,
    });
    expect(next?.toISOString()).toBe('2026-12-14T09:00:00.000Z');
  });

  it('handles minute steps', () => {
    const next = nextRunUtils.nextRunAt({
      flow: flowWith({ cron: '*/30 * * * *' }),
      now: NOW,
    });
    expect(next?.toISOString()).toBe('2026-12-11T10:30:00.000Z');
  });

  it('reads the trigger source schedule and its time zone', () => {
    const next = nextRunUtils.nextRunAt({
      flow: flowWith({
        cron: '0 12 * * *',
        timezone: 'America/New_York',
        fromTriggerSource: true,
      }),
      now: NOW,
    });
    expect(next?.toISOString()).toBe('2026-12-11T17:00:00.000Z');
  });

  it('uses the offset at the run time across a DST change', () => {
    const next = nextRunUtils.nextRunAt({
      flow: flowWith({
        cron: '0 9 * * *',
        timezone: 'America/New_York',
        fromTriggerSource: true,
      }),
      now: new Date('2026-03-07T15:00:00Z'),
    });
    expect(next?.toISOString()).toBe('2026-03-08T13:00:00.000Z');
  });

  it('returns null for flows that are off or never published', () => {
    expect(
      nextRunUtils.nextRunAt({
        flow: flowWith({ cron: '0 9 * * *', status: FlowStatus.DISABLED }),
        now: NOW,
      }),
    ).toBeNull();
    expect(
      nextRunUtils.nextRunAt({
        flow: flowWith({ cron: '0 9 * * *', published: false }),
        now: NOW,
      }),
    ).toBeNull();
  });

  it('returns null for an invalid expression', () => {
    expect(
      nextRunUtils.nextRunAt({ flow: flowWith({ cron: 'nope' }), now: NOW }),
    ).toBeNull();
  });
});
