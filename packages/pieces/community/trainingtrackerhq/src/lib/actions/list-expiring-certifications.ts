import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { trainingtrackerhqAuth } from '../auth';
import { TthqExpiringCertification, tthqRequest } from '../common/client';

export const listExpiringCertificationsAction = createAction({
  auth: trainingtrackerhqAuth,
  name: 'list_expiring_certifications',
  classification: 'READ',
  displayName: 'List Expiring Certifications',
  description: 'List approved employee training records expiring within a lead-time window.',
  audience: 'both',
  aiMetadata: {
    description:
      'Retrieves approved employee training records expiring within the specified lead-time window (days) and optionally already-expired records.',
    idempotent: true,
  },
  props: {
    days: Property.Number({
      displayName: 'Lead Time (Days)',
      description: 'How many days ahead to check for expiring certifications (1 to 365).',
      required: false,
      defaultValue: 30,
    }),
    includeExpired: Property.Checkbox({
      displayName: 'Include Already Expired',
      description: 'Also return approved certifications that have already expired.',
      required: false,
      defaultValue: false,
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'Maximum number of records to return (1 to 100).',
      required: false,
      defaultValue: 50,
    }),
  },
  async run(context) {
    const res = await tthqRequest<{ data: TthqExpiringCertification[] }>({
      apiKey: context.auth.secret_text,
      method: HttpMethod.GET,
      path: '/records/expiring',
      queryParams: {
        days: String(context.propsValue.days ?? 30),
        includeExpired: context.propsValue.includeExpired ? 'true' : 'false',
        limit: String(context.propsValue.limit ?? 50),
      },
    });
    return res.data;
  },
});
