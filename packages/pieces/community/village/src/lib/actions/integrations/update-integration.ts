import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { villageAuth } from '../../common/auth';
import { villageApi } from '../../common/client';
import { villageSchemas } from '../../common/schemas';

export const updateIntegration = createAction({
  auth: villageAuth,
  name: 'update_integration',
  classification: 'WRITE',
  displayName: 'Update Gmail Integration',
  description:
    'Change sending limits, timezone, status or default for a Gmail integration.',
  audience: 'both',
  aiMetadata: {
    description:
      'Update settings on an existing connected Gmail integration by numeric ID: email send rate limits, minimum delay, timezone, connection status, or default-sender flag. Idempotent: only the supplied fields change and re-applying the same values is a no-op. Use List Gmail Integrations to find the ID first.',
    idempotent: true,
  },
  outputSchema: villageSchemas.integrationResult,
  propertyGroups: [
    {
      key: 'integration',
      display: 'section',
      label: 'Integration',
      icon: 'inbox',
      props: ['info', 'id'],
    },
    {
      key: 'limits',
      display: 'section',
      label: 'Sending Limits',
      icon: 'sliders',
      props: [
        'email_sending_per_day',
        'email_sending_per_hour',
        'email_sending_min_delay_seconds',
      ],
    },
    {
      key: 'settings',
      display: 'section',
      label: 'Schedule and Status',
      icon: 'calendar',
      props: ['timezone', 'status', 'email_sending_default'],
    },
  ],
  props: {
    info: Property.MarkDown({
      value: 'Fields left empty keep their current value.',
      variant: MarkdownVariant.INFO,
    }),
    id: Property.Number({
      displayName: 'Integration ID',
      description: 'Copy it from List Gmail Integrations output.',
      required: true,
    }),
    email_sending_per_day: Property.Number({
      displayName: 'Emails Per Day',
      description: 'Daily sending limit, 1 to 500.',
      required: false,
      display: 'stepper',
      min: 1,
      max: 500,
      step: 1,
    }),
    email_sending_per_hour: Property.Number({
      displayName: 'Emails Per Hour',
      description: 'Hourly sending limit, 1 to 100.',
      required: false,
      display: 'stepper',
      min: 1,
      max: 100,
      step: 1,
    }),
    email_sending_min_delay_seconds: Property.Number({
      displayName: 'Minimum Delay',
      description: 'Seconds between emails, 60 to 3600.',
      required: false,
      display: 'stepper',
      min: 60,
      max: 3600,
      step: 1,
    }),
    timezone: Property.ShortText({
      displayName: 'Timezone',
      description: 'Used to schedule sending.',
      placeholder: 'America/New_York',
      required: false,
      width: 'half',
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Connection status to set.',
      required: false,
      width: 'half',
      options: {
        options: [
          { label: 'Connected', value: 'connected' },
          { label: 'Disconnected', value: 'disconnected' },
          { label: 'Failed', value: 'failed' },
        ],
      },
    }),
    email_sending_default: Property.Checkbox({
      displayName: 'Set as Default',
      description: 'Use this account for sending by default.',
      required: false,
    }),
  },
  async run(context) {
    const {
      id,
      email_sending_per_day,
      email_sending_per_hour,
      email_sending_min_delay_seconds,
      timezone,
      status,
      email_sending_default,
    } = context.propsValue;

    const assertRange = (value: number, min: number, max: number, field: string): void => {
      if (!Number.isInteger(value) || value < min || value > max) {
        throw new Error(`${field} must be an integer between ${min} and ${max} (got ${value})`);
      }
    };

    const body: Record<string, unknown> = {};
    if (email_sending_per_day !== undefined && email_sending_per_day !== null) {
      assertRange(email_sending_per_day, 1, 500, 'Emails Per Day');
      body['email_sending_per_day'] = email_sending_per_day;
    }
    if (email_sending_per_hour !== undefined && email_sending_per_hour !== null) {
      assertRange(email_sending_per_hour, 1, 100, 'Emails Per Hour');
      body['email_sending_per_hour'] = email_sending_per_hour;
    }
    if (
      email_sending_min_delay_seconds !== undefined &&
      email_sending_min_delay_seconds !== null
    ) {
      assertRange(email_sending_min_delay_seconds, 60, 3600, 'Minimum Delay');
      body['email_sending_min_delay_seconds'] = email_sending_min_delay_seconds;
    }
    if (timezone !== undefined && timezone !== null && timezone !== '') {
      body['timezone'] = timezone;
    }
    if (status !== undefined && status !== null) {
      body['status'] = status;
    }
    if (email_sending_default !== undefined && email_sending_default !== null) {
      body['email_sending_default'] = email_sending_default;
    }

    if (Object.keys(body).length === 0) {
      throw new Error(
        'Fill in at least one field to update: Emails Per Day, Emails Per Hour, Minimum Delay, Timezone, Status or Set as Default.',
      );
    }

    const response = await villageApi.call({
      token: context.auth.secret_text,
      method: HttpMethod.PATCH,
      path: `/v2/integrations/${id}`,
      body,
    });
    return response;
  },
});
