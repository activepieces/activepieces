import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const raiseCorrectiveActionAction = createAction({
  auth: quickSopAuth,
  name: 'raise_corrective_action',
  displayName: 'Raise Corrective Action',
  description: 'Reports a problem and raises a corrective action to fix it (needs a read and write key).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Raise a corrective action for a problem that needs fixing, with optional priority, related SOP, site, owner and days to fix.',
    idempotent: false,
  },
  props: {
    title: Property.ShortText({ displayName: 'Problem', description: 'A short summary of what is wrong.', required: true }),
    detail: Property.LongText({ displayName: 'Details', required: false }),
    severity: Property.StaticDropdown({
      displayName: 'Priority',
      required: false,
      defaultValue: 'medium',
      options: {
        options: [
          { label: 'High (fix within 1 day)', value: 'high' },
          { label: 'Medium (fix within 7 days)', value: 'medium' },
          { label: 'Low (fix within 30 days)', value: 'low' },
        ],
      },
    }),
    sopId: quickSopProps.sopDropdown({ required: false, displayName: 'Related SOP' }),
    site: Property.ShortText({ displayName: 'Site', required: false }),
    ownerId: quickSopProps.personDropdown({ required: false, displayName: 'Owner (Who Will Fix It)' }),
    dueDays: Property.Number({
      displayName: 'Due In (Days)',
      description: 'Leave empty to use the default for the priority.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    return quickSopClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/actions',
      body: {
        title: propsValue.title,
        detail: propsValue.detail,
        severity: propsValue.severity,
        sopId: propsValue.sopId,
        site: propsValue.site,
        ownerId: propsValue.ownerId,
        dueDays: propsValue.dueDays,
      },
    });
  },
});
