import { Property, createAction } from '@activepieces/pieces-framework';
import {
  AuthenticationType,
  HttpMethod,
  HttpRequest,
  httpClient,
} from '@activepieces/pieces-common';
import { xeroAuth } from '../..';
import { props } from '../common/props';
import { xeroOutputSchemas } from '../output-schemas';

export const xeroCreateProject = createAction({
  auth: xeroAuth,
  name: 'xero_create_project',
  classification: 'WRITE',
  displayName: 'Create Project',
  description: 'Creates a new project for a contact.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new Xero Projects project for a contact, with a name and optional deadline (UTC ISO-8601) and estimate amount. Pick this for time/cost tracking on the Xero Projects product, distinct from accounting invoices. Not idempotent: each call creates another project.',
    idempotent: false,
  },
  outputSchema: xeroOutputSchemas.project,
  props: {
    tenant_id: props.tenant_id,
    contact_id: props.contact_dropdown(true),
    name: Property.ShortText({
      displayName: 'Project Name',
      required: true,
    }),
    deadline_utc: Property.ShortText({
      displayName: 'Deadline',
      description: 'UTC date and time in ISO 8601.',
      placeholder: '2026-01-31T17:00:00Z',
      required: false,
    }),
    estimate_amount: Property.Number({
      displayName: 'Estimate Amount',
      description: 'Estimated project value.',
      required: false,
    }),
  },
  propertyGroups: [
    {
      key: 'project',
      display: 'section',
      label: 'Project',
      icon: 'file',
      props: ['tenant_id', 'contact_id', 'name', 'deadline_utc', 'estimate_amount'],
    },
  ],
  async run(context) {
    const { tenant_id, contact_id, name, deadline_utc, estimate_amount } =
      context.propsValue;

    const url = 'https://api.xero.com/projects.xro/2.0/Projects';

    const body: Record<string, unknown> = {
      contactId: contact_id,
      name,
      ...(deadline_utc ? { deadlineUtc: deadline_utc } : {}),
      ...(typeof estimate_amount === 'number' ? { estimateAmount: estimate_amount } : {}),
    };

    const request: HttpRequest = {
      method: HttpMethod.POST,
      url,
      body,
      authentication: {
        type: AuthenticationType.BEARER_TOKEN,
        token: (context.auth as any).access_token,
      },
      headers: {
        'Xero-Tenant-Id': tenant_id,
        'Content-Type': 'application/json',
      },
    };

    const result = await httpClient.sendRequest(request);
    if (result.status === 200 || result.status === 201) {
      return result.body;
    }
    return result;
  },
});


