import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { dripAuth } from '../auth';
import { dripApi } from '../common/client';
import { dripProps } from '../common/props';
import { subscriberFieldProps, subscriberInput } from '../common/subscriber-input';
import { dripOutputSchemas } from '../output-schemas';

export const startWorkflowAction = createAction({
  auth: dripAuth,
  name: 'start_workflow',
  displayName: 'Start Workflow for Subscriber',
  description: 'Starts a subscriber on an active workflow. The workflow may send emails.',
  classification: 'WRITE',
  audience: 'both',
  aiMetadata: {
    description:
      'Starts a contact (by email or subscriber ID) on an active Drip workflow by Workflow ID (from List Workflows), creating or updating the subscriber with any fields given; the workflow may then send emails or apply tags. Drip ignores the request when the workflow is not active. Not idempotent: each call can start the subscriber on the workflow again.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'workflow', display: 'section', label: 'Workflow', icon: 'send', props: ['startWarning', 'workflowId', 'subscriber'] },
    { key: 'contact', display: 'section', label: 'Contact Details', icon: 'type', props: ['contactInfo', 'firstName', 'lastName', 'address1', 'address2', 'city', 'state', 'zip', 'country', 'phone', 'timeZone', 'userId'] },
    { key: 'extra', display: 'section', label: 'Tags and Custom Fields', icon: 'tag', props: ['customFields', 'tags'] },
  ],
  props: {
    accountId: dripProps.accountId(),
    startWarning: Property.MarkDown({
      value: 'The workflow must be active, or the person is not started.',
      variant: MarkdownVariant.WARNING,
    }),
    workflowId: Property.ShortText({ displayName: 'Workflow ID', description: 'Numeric ID from List Workflows or the Drip URL.', placeholder: '123456', required: true }),
    subscriber: dripProps.subscriber({ description: 'Email of the person, or the Drip subscriber ID of an existing one.' }),
    contactInfo: Property.MarkDown({
      value: 'Fields left empty keep their current value in Drip.',
      variant: MarkdownVariant.INFO,
    }),
    ...subscriberFieldProps,
    customFields: dripProps.customFields(),
    tags: dripProps.tags(),
  },
  outputSchema: dripOutputSchemas.workflowStart,
  async run({ auth, propsValue }) {
    const token = auth.secret_text;
    const workflowId = dripApi.parseNumericId({ value: propsValue.workflowId, label: 'Workflow ID' });
    const record = { ...subscriberInput.fields(propsValue), ...dripApi.identify({ value: propsValue.subscriber, label: 'Subscriber Email or ID' }) };
    const accountId = await dripApi.resolveAccountId({ token, accountId: propsValue.accountId });
    const body = await dripApi.request<unknown>({
      token,
      method: HttpMethod.POST,
      path: `${dripApi.accountPath(accountId)}/workflows/${workflowId}/subscribers`,
      operation: 'start workflow',
      body: { subscribers: [record] },
    });
    const subscribers = dripApi.recordList({ body, key: 'subscribers' });
    return { workflowId, subscriber: subscribers[0] ?? null };
  },
});
