import { TriggerStrategy } from '@activepieces/pieces-framework';
import {
  createTrigger,
  MarkdownVariant,
  Property,
} from '@activepieces/pieces-framework';
import { timezoneOptions } from '../common';

export const everyHourTrigger = createTrigger({
  name: 'every_hour',
  classification: 'READ',
  displayName: 'Every Hour',
  description: 'Triggers the current flow every hour',
  aiMetadata: {
    description:
      'Fires at the top of every hour, in either of two modes: all seven days, or Monday-Friday only when weekends are excluded; each event represents an hourly tick, not an external change. Pick this for hourly recurrence; use Every X Minutes for a finer interval, Every Day for a single daily run at a chosen hour, or Cron Expression for anything more specific. The weekday-only cut is evaluated in the chosen timezone (default UTC), so Monday-Friday follows the calendar of that zone.',
  },
  type: TriggerStrategy.POLLING,
  sampleData: {},
  propertyGroups: [
    {
      key: 'schedule',
      display: 'section',
      label: 'Schedule',
      icon: 'calendar',
      props: ['timezone', 'run_on_weekends'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'Runs at the start of every hour, in the chosen time zone.',
      variant: MarkdownVariant.INFO,
    }),
    timezone: Property.StaticDropdown<string>({
      displayName: 'Timezone',
      options: {
        options: timezoneOptions,
      },
      required: false,
      defaultValue: 'UTC',
    }),
    run_on_weekends: Property.Checkbox({
      displayName: 'Run on Weekends',
      description: 'Off: Monday to Friday only, in the chosen time zone.',
      required: true,
      defaultValue: false,
    }),
  },
  onEnable: async (ctx) => {
    const cronExpression = ctx.propsValue.run_on_weekends
      ? `0 * * * *`
      : `0 * * * 1-5`;
    ctx.setSchedule({
      cronExpression: cronExpression,
      timezone: ctx.propsValue.timezone ?? 'UTC',
    });
  },
  run(ctx) {
    const cronExpression = ctx.propsValue.run_on_weekends
      ? `0 * * * *`
      : `0 * * * 1-5`;
    return Promise.resolve([
      {
        cron_expression: cronExpression,
        timezone: ctx.propsValue.timezone ?? 'UTC',
      },
    ]);
  },
  onDisable: async () => {
    console.log('onDisable');
  },
});
