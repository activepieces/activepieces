import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { settleTeamsAuth } from '../auth';
import { settleRequest } from '../common/client';

export const requestSignOff = createAction({
  auth: settleTeamsAuth,
  name: 'request_sign_off',
  displayName: 'Request Sign-Off',
  description:
    'Send a sign-off request to external stakeholders by email. Each person gets a private vote link.',
  props: {
    question: Property.ShortText({
      displayName: 'Question',
      description: 'What needs sign-off (1–140 characters).',
      required: true,
    }),
    options: Property.Array({
      displayName: 'Options',
      description: 'The choices stakeholders pick from (2–6 items, up to 80 characters each).',
      required: true,
    }),
    stakeholder_emails: Property.Array({
      displayName: 'Stakeholder Emails',
      description: 'Email addresses of the people who need to sign off (1–30).',
      required: true,
    }),
    rule: Property.StaticDropdown({
      displayName: 'Decision Rule',
      required: false,
      defaultValue: 'majority',
      options: {
        disabled: false,
        options: [
          { label: 'Majority', value: 'majority' },
          { label: 'Unanimity', value: 'unanimity' },
          { label: 'Creator decides', value: 'creator_decides' },
        ],
      },
    }),
    deadline_hours: Property.Number({
      displayName: 'Deadline (hours)',
      description: 'Hours until the request closes (1–720). Default: 24.',
      required: false,
    }),
    tags: Property.Array({
      displayName: 'Tags',
      description:
        'Labels that trigger routing rules. A matching rule assigns an approver who can approve or reject before stakeholders vote.',
      required: false,
    }),
    idempotency_key: Property.ShortText({
      displayName: 'Idempotency Key',
      description: 'Unique key to prevent duplicate requests.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const body: Record<string, unknown> = {
      question: propsValue.question,
      options: propsValue.options,
      stakeholder_emails: propsValue.stakeholder_emails,
    };
    if (propsValue.rule) body.rule = propsValue.rule;
    if (propsValue.deadline_hours) body.deadline_hours = propsValue.deadline_hours;
    if (propsValue.tags && (propsValue.tags as string[]).length > 0) body.tags = propsValue.tags;
    if (propsValue.idempotency_key) body.idempotency_key = propsValue.idempotency_key;

    return settleRequest({
      auth: auth as string,
      method: HttpMethod.POST,
      path: '/v1/decisions',
      body,
    });
  },
});
