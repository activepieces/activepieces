import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { emailitAuth } from '../auth';
import { EmailitApiError, emailitClient } from '../common/client';
import { emailitSchemas } from '../common/output-schemas';
import { emailitValues } from '../common/values';

export const createDomainAction = createAction({
  auth: emailitAuth,
  name: 'create_domain',
  displayName: 'Create Domain',
  description: 'Add a sending or inbound domain to your Emailit workspace and return required DNS records.',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Registers a sending or inbound domain in Emailit via POST /v2/domains and returns the required SPF, DKIM, Return-Path, tracking, and DMARC DNS records. If the domain already exists (409), fetches and returns that existing domain. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.domain,
  propertyGroups: [
    { key: 'domain', display: 'section', label: 'Domain Settings', icon: 'sliders', props: ['name', 'outgoing', 'incoming', 'track_loads', 'track_clicks', 'dmarc_reports'] },
  ],
  props: {
    name: Property.ShortText({ displayName: 'Domain Name', placeholder: 'mail.acme.com', required: true }),
    outgoing: Property.Checkbox({ displayName: 'Enable Outgoing Email', required: false, defaultValue: true }),
    incoming: Property.Checkbox({ displayName: 'Enable Inbound Email', required: false, defaultValue: true }),
    track_loads: Property.Checkbox({ displayName: 'Track Opens by Default', required: false, defaultValue: false }),
    track_clicks: Property.Checkbox({ displayName: 'Track Clicks by Default', required: false, defaultValue: false }),
    dmarc_reports: Property.Checkbox({ displayName: 'Enable DMARC Reports', required: false, defaultValue: false }),
  },
  async run({ auth, propsValue }) {
    const name = emailitValues.requiredText({ value: propsValue.name, label: 'Domain Name' });
    const body = emailitValues.compact({
      name,
      outgoing: typeof propsValue.outgoing === 'boolean' ? propsValue.outgoing : undefined,
      incoming: typeof propsValue.incoming === 'boolean' ? propsValue.incoming : undefined,
      track_loads: typeof propsValue.track_loads === 'boolean' ? propsValue.track_loads : undefined,
      track_clicks: typeof propsValue.track_clicks === 'boolean' ? propsValue.track_clicks : undefined,
      dmarc_reports: typeof propsValue.dmarc_reports === 'boolean' ? propsValue.dmarc_reports : undefined,
    });
    try {
      return await emailitClient.request({ auth, method: HttpMethod.POST, path: '/domains', body });
    } catch (error) {
      if (error instanceof EmailitApiError && error.status === 409 && emailitClient.isRecord(error.responseBody)) {
        const existing = error.responseBody['existing'];
        const existingId = emailitClient.isRecord(existing) && typeof existing['id'] === 'string' ? existing['id'] : '';
        if (existingId) {
          return emailitClient.request({
            auth,
            method: HttpMethod.GET,
            path: `/domains/${emailitClient.seg({ value: existingId, label: 'Domain ID' })}`,
          });
        }
      }
      throw error;
    }
  },
});

export const deleteDomainAction = createAction({
  auth: emailitAuth,
  name: 'delete_domain',
  displayName: 'Delete Domain',
  description: 'Remove a sending domain from your Emailit workspace by domain ID or name.',
  audience: 'both',
  classification: 'DESTRUCTIVE',
  aiMetadata: {
    description:
      'Deletes a domain from your Emailit workspace via DELETE /v2/domains/{id}. If the domain no longer exists (404), returns alreadyRemoved: true so retries stay idempotent. Needs a Full Access key.',
    idempotent: true,
  },
  outputSchema: emailitSchemas.removed,
  propertyGroups: [
    { key: 'domain', display: 'section', label: 'Domain', icon: 'sliders', props: ['domain'] },
  ],
  props: {
    domain: Property.ShortText({ displayName: 'Domain ID or Name', placeholder: 'dom_2xGk7Lr3XcB8pQ1w', required: true }),
  },
  async run({ auth, propsValue }) {
    const raw = emailitValues.requiredText({ value: propsValue.domain, label: 'Domain ID or Name' });
    const segment = emailitClient.seg({ value: raw, label: 'Domain ID or Name' });
    try {
      const body = await emailitClient.request({ auth, method: HttpMethod.DELETE, path: `/domains/${segment}` });
      return emailitClient.isRecord(body)
        ? { ...body, deleted: true, alreadyRemoved: false }
        : { id: raw, deleted: true, alreadyRemoved: false };
    } catch (error) {
      if (emailitClient.statusOf(error) === 404) {
        return { id: raw, deleted: false, alreadyRemoved: true };
      }
      throw error;
    }
  },
});
