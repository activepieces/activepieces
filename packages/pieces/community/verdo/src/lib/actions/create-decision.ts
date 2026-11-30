import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { verdoAuth } from '../auth';
import { verdoRequest } from '../common/client';

export const createDecision = createAction({
  auth: verdoAuth,
  name: 'create_decision',
  displayName: 'Create Decision',
  description: 'Start a new team decision in Verdo.',
  props: {
    title: Property.ShortText({
      displayName: 'Title',
      description: 'The question being decided (1–140 characters).',
      required: true,
    }),
    options: Property.Array({
      displayName: 'Options',
      description: 'The choices people vote on (2–10 items).',
      required: true,
    }),
    method: Property.StaticDropdown({
      displayName: 'Voting Method',
      required: false,
      defaultValue: 'single_choice',
      options: {
        disabled: false,
        options: [
          { label: 'Single choice', value: 'single_choice' },
          { label: 'Ranked choice', value: 'ranked_choice' },
          { label: 'Approval', value: 'approval' },
          { label: 'Dot voting', value: 'dot' },
        ],
      },
    }),
    authority_mode: Property.StaticDropdown({
      displayName: 'Authority Mode',
      description: 'How the decision closes.',
      required: false,
      defaultValue: 'majority',
      options: {
        disabled: false,
        options: [
          { label: 'Majority', value: 'majority' },
          { label: 'Consensus', value: 'consensus' },
        ],
      },
    }),
    deadline_hours: Property.Number({
      displayName: 'Deadline (hours)',
      description: 'Hours until the decision closes (1–720). Default: 24.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description: 'Labels for routing rules (up to 20).',
      required: false,
    }),
    source_agent: Property.ShortText({
      displayName: 'Source Agent',
      description: 'Name of the agent or system creating this decision.',
      required: false,
    }),
    idempotency_key: Property.ShortText({
      displayName: 'Idempotency Key',
      description: 'Unique key to prevent duplicate decisions.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      title: propsValue.title,
      options: (propsValue.options as string[]).map((o) => ({ label: o })),
    };
    if (propsValue.method) body.method = propsValue.method;
    if (propsValue.authority_mode) body.authority_mode = propsValue.authority_mode;
    if (propsValue.deadline_hours) body.deadline_hours = propsValue.deadline_hours;
    if (propsValue.tags && (propsValue.tags as string[]).length > 0) body.tags = propsValue.tags;
    if (propsValue.source_agent) body.source_agent = propsValue.source_agent;
    if (propsValue.idempotency_key) body.idempotency_key = propsValue.idempotency_key;

    return verdoRequest({
      auth: auth as string,
      method: HttpMethod.POST,
      path: '/zapier/decisions',
      body,
    });
  },
});
