import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { lobstrIoAuth } from '../auth';
import { lobstrIoApi } from '../common';

export const sendFeedback = createAction({
  auth: lobstrIoAuth,
  name: 'send_feedback',
  classification: 'WRITE',
  displayName: 'Send Feedback',
  description: 'Tells lobstr.io\'s team about a problem or a need. Free.',
  audience: 'both',
  aiMetadata: {
    description:
      'Tell lobstr.io\'s team that an operation failed in a way its error does not explain, a record lacks a field you need, the operation you need does not exist, or an error misled you. Not for an error whose message says what to change. Free; each call sends a new message, and no answer comes back.',
    idempotent: false,
  },
  props: {
    message: Property.LongText({
      displayName: 'Message',
      description: 'What happened and what you expected, in a few sentences (2,000 characters at most). Never include personal data or secrets.',
      required: true,
    }),
    kind: Property.StaticDropdown({
      displayName: 'Kind',
      required: false,
      defaultValue: 'other',
      options: {
        options: [
          { label: 'Bug', value: 'bug' },
          { label: 'Missing data', value: 'missing_data' },
          { label: 'Idea', value: 'idea' },
          { label: 'Other', value: 'other' },
        ],
      },
    }),
    operation: Property.ShortText({
      displayName: 'Operation ID',
      description: 'The operation concerned, such as google_maps/reviews/list.',
      required: false,
    }),
    run: Property.ShortText({
      displayName: 'Run ID',
      description: 'The ID of the call concerned (run_...), from its answer.',
      required: false,
    }),
  },
  async run(context) {
    const { message, kind, operation, run } = context.propsValue;
    return lobstrIoApi.call<Record<string, unknown>>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.POST,
      path: '/v2/feedback',
      body: {
        message,
        kind: kind ?? 'other',
        ...(operation ? { operation } : {}),
        ...(run ? { run } : {}),
      },
    });
  },
});
