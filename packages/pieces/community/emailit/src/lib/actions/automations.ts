import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitProps } from '../common/props';
import { emailitValues } from '../common/values';

function unwrapData(body: unknown): unknown {
  return emailitClient.isRecord(body) && emailitClient.isRecord(body['data']) ? body['data'] : body;
}

export const listAutomationsAction = createAction({
  auth: emailitAuth,
  name: 'list_automations',
  displayName: 'List Automations',
  description: 'List Emailit workspace automations with optional status and name filters.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description:
      'Returns one paginated page of Emailit automations via GET /v2/automations, optionally filtered by status or name. Use the returned automation ID with Trigger Automation or Exit Contact from Automation. Safe to repeat and needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.automationList,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Filters', icon: 'filter', props: ['name', 'status', 'limit', 'page'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Name Contains', required: false }),
    status: Property.StaticDropdown<'any' | 'active' | 'draft' | 'paused' | 'stopped'>({
      displayName: 'Status',
      required: false,
      defaultValue: 'any',
      options: {
        disabled: false,
        options: [
          { label: 'Any', value: 'any' },
          { label: 'Active', value: 'active' },
          { label: 'Draft', value: 'draft' },
          { label: 'Paused', value: 'paused' },
          { label: 'Stopped', value: 'stopped' },
        ],
      },
    }),
    limit: emailitProps.limit(),
    page: emailitProps.page(),
  },
  async run({ auth, propsValue }) {
    const page = emailitClient.page(propsValue.page);
    const limit = emailitClient.clampLimit(propsValue.limit);
    const body = await emailitClient.request({
      auth,
      method: HttpMethod.GET,
      path: '/automations',
      query: {
        'filter[name]': emailitValues.optionalText(propsValue.name),
        'filter[status]': propsValue.status && propsValue.status !== 'any' ? propsValue.status : undefined,
        per_page: limit,
        page,
      },
    });
    const { items, hasMore, totalRecords } = emailitClient.listPage(body);
    return { items, count: items.length, page, hasMore, totalRecords };
  },
});

export const triggerAutomationAction = createAction({
  auth: emailitAuth,
  name: 'trigger_automation',
  displayName: 'Trigger Automation',
  description: 'Manually trigger an active Emailit automation with an optional JSON payload.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Manually triggers an Emailit automation via POST /v2/automations/{id}/trigger with an optional JSON payload (for example email, contact_id, and custom variables). Not idempotent: each call starts a new automation run. Needs a Full Access key.',
    idempotent: false,
  },
  outputSchema: emailitSchemas.automationTriggered,
  propertyGroups: [
    { key: 'automation', display: 'section', label: 'Automation', icon: 'sliders', props: ['automation_id', 'payload'] },
  ],
  props: {
    automation_id: Property.ShortText({
      displayName: 'Automation ID',
      description: 'The automation ID (aut_...) from List Automations.',
      placeholder: 'aut_2xGk7Lr3XcB8pQ1w',
      required: true,
    }),
    payload: Property.Json({
      displayName: 'Payload',
      description: 'Optional JSON payload passed to the automation run (e.g. {"email":"ada@example.com"}).',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const rawId = emailitValues.requiredText({ value: propsValue.automation_id, label: 'Automation ID' });
    const segment = emailitClient.seg({ value: rawId, label: 'Automation ID' });
    const payload = emailitValues.objectInput({ value: propsValue.payload, label: 'Payload' });
    const response = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/automations/${segment}/trigger`,
      body: payload ? { payload } : {},
      redactBody: true,
    });
    return emailitClient.isRecord(response)
      ? { automation_id: rawId, ...response }
      : { automation_id: rawId, message: 'Triggered' };
  },
});

export const exitAutomationAction = createAction({
  auth: emailitAuth,
  name: 'exit_automation',
  displayName: 'Exit Contact from Automation',
  description: 'Cancel all active runs of an Emailit automation for a contact (and optionally prevent re-entry).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Exits a contact (identified by email or contact_id) from all active runs of an Emailit automation via POST /v2/automations/{id}/exit. Optionally sets unsubscribe: true so the contact will not enter this automation again. Safe to repeat. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.automationExited,
  propertyGroups: [
    { key: 'exit', display: 'section', label: 'Automation & Contact', icon: 'user', props: ['automation_id', 'email', 'contact_id', 'reason', 'unsubscribe'] },
  ],
  props: {
    automation_id: Property.ShortText({ displayName: 'Automation ID', placeholder: 'aut_2xGk7Lr3XcB8pQ1w', required: true }),
    email: Property.ShortText({ displayName: 'Contact Email', description: 'Provide Email or Contact ID.', placeholder: 'ada@example.com', required: false }),
    contact_id: Property.ShortText({ displayName: 'Contact ID', description: 'Provide Contact ID (con_...) or Email.', required: false }),
    reason: Property.ShortText({ displayName: 'Reason', description: 'Optional note (up to 200 chars).', required: false }),
    unsubscribe: Property.Checkbox({
      displayName: 'Prevent Future Re-Entry',
      description: 'When enabled, prevents this contact from entering this automation again until resubscribed.',
      required: false,
      defaultValue: false,
    }),
  },
  async run({ auth, propsValue }) {
    const segment = emailitClient.seg({ value: propsValue.automation_id, label: 'Automation ID' });
    const email = emailitValues.optionalText(propsValue.email);
    const contactId = emailitValues.optionalText(propsValue.contact_id);
    if (!email && !contactId) {
      throw new Error('Provide either Contact Email or Contact ID.');
    }
    const body = emailitValues.compact({
      email,
      contact_id: contactId,
      reason: emailitValues.optionalText(propsValue.reason),
      unsubscribe: propsValue.unsubscribe === true ? true : undefined,
    });
    const response = await emailitClient.request({
      auth,
      method: HttpMethod.POST,
      path: `/automations/${segment}/exit`,
      body,
      redactBody: true,
    });
    return unwrapData(response);
  },
});
