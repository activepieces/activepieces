import { createTrigger, MarkdownVariant, Property, TriggerStrategy } from '@activepieces/pieces-framework';
import { formIdDropdown } from '../common/props';
import { filloutFormsAuth } from '../auth';
import { makeRequest } from '../common';
import { HttpMethod } from '@activepieces/pieces-common';
import { isNil } from '@activepieces/pieces-framework';
import { newFormResponseTriggerOutputSchema } from '../output-schemas';

const TRIGGER_KEY = 'new-form-response-trigger';

export const newFormResponse = createTrigger({
  auth: filloutFormsAuth,
  name: 'new-form-response',
  classification: 'READ',
  displayName: 'New Form Response',
  description:
    'Triggers when a Fillout form gets a new response.',
  aiMetadata: {
    description: 'Fires when a new submission is received for the selected Fillout form, delivering the submitted answers, calculations, and metadata. Use to start a workflow whenever someone completes the form.',
  },
  outputSchema: newFormResponseTriggerOutputSchema,
  propertyGroups: [
    { key: 'form', display: 'section', label: 'Watch', icon: 'file', props: ['formId', 'webhook_info'] },
  ],
  props: {
    formId: formIdDropdown,
    webhook_info: Property.MarkDown({
      value: 'A webhook is added to this form in Fillout when you publish the flow, and removed when you turn it off.',
      variant: MarkdownVariant.INFO,
    }),
  },

  type: TriggerStrategy.WEBHOOK,
  async onEnable(context) {
    const { formId } = context.propsValue;
    const apiKey = context.auth.secret_text;

    const response = await makeRequest<{ id: number }>({
      apiKey,
      method: HttpMethod.POST,
      path: '/webhook/create',
      body: {
        formId,
        url: context.webhookUrl,
      },
    });

    await context.store.put<number>(TRIGGER_KEY, response.id);
  },
  async onDisable(context) {
    const apiKey = context.auth.secret_text;

    const webhookId = await context.store.get<number>(TRIGGER_KEY);
    if (!isNil(webhookId)) {
      await makeRequest({
        apiKey,
        method: HttpMethod.POST,
        path: '/webhook/delete',
        body: { webhookId },
      });
    }
  },
  async test(context) {
    const { formId } = context.propsValue;
    const apiKey = context.auth.secret_text;

    const submissions = await makeRequest<{ responses: Record<string, unknown>[] }>({
      apiKey,
      method: HttpMethod.GET,
      path: `/forms/${formId}/submissions`,
      queryParams: {
        limit: '10',
        sort: 'desc',
      },
    });

    return submissions.responses;
  },
  async run(context) {
    const body = context.payload.body;
    const payload: unknown = typeof body === 'string' ? JSON.parse(body) : body;
    const submission =
      typeof payload === 'object' && payload !== null ? Reflect.get(payload, 'submission') : undefined;
    return [submission];
  },
  sampleData: {
    questions: [
      {
        id: '5AtgG35AAZVcrSVfRubvp1',
        name: 'What is your name?',
        type: 'ShortAnswer',
        value: 'John Doe',
      },
      {
        id: 'gRBWVbE2fut2oiAMprdZpY',
        name: 'What is your email?',
        type: 'Email',
        value: 'john@example.com',
      },
      {
        id: 'hP4bHA1CgvyD2LKhBnnGHy',
        name: 'Pick your favorite color',
        type: 'MultipleChoice',
        value: 'Blue',
      },
    ],
    calculations: [
      {
        id: 'abcdef',
        name: 'Price',
        type: 'number',
        value: '12.50',
      },
    ],
    urlParameters: [
      {
        id: 'email',
        name: 'email',
        value: 'john@example.com',
      },
    ],
    submissionId: 'abc123',
    submissionTime: '2024-05-16T23:20:05.324Z',
  },
});
