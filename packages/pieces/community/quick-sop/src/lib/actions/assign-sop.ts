import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const assignSopAction = createAction({
  auth: quickSopAuth,
  name: 'assign_sop',
  displayName: 'Assign SOP',
  description: 'Asks a person, a job role, a site or everyone to read and sign an SOP (needs a read and write key).',
  audience: 'both',
  classification: 'WRITE',
  aiMetadata: {
    description:
      'Assign an SOP for read-and-sign to one person (by person ID), everyone with a job role, everyone at a site, or everyone in the workspace.',
    idempotent: false,
  },
  props: {
    sopId: quickSopProps.sopDropdown({ required: true, displayName: 'SOP' }),
    kind: Property.StaticDropdown({
      displayName: 'Assign To',
      required: true,
      defaultValue: 'member',
      options: {
        options: [
          { label: 'A person (by person ID)', value: 'member' },
          { label: 'Everyone with a job role', value: 'role' },
          { label: 'Everyone at a site', value: 'site' },
          { label: 'Everyone', value: 'everyone' },
        ],
      },
    }),
    value: Property.ShortText({
      displayName: 'Person ID, Job Role or Site',
      description: 'Leave empty when assigning to everyone. Person IDs come from the Quick SOP triggers or the Find actions.',
      required: false,
    }),
    dueDays: Property.Number({
      displayName: 'Due In (Days)',
      description: 'Days they have to sign it. Leave empty for the workspace default.',
      required: false,
    }),
  },
  async run({ auth, propsValue }) {
    const everyone = propsValue.kind === 'everyone';
    if (!everyone && !propsValue.value) {
      throw new Error('Enter the person ID, job role or site to assign to.');
    }
    return quickSopClient.request({
      auth,
      method: HttpMethod.POST,
      path: '/v1/assignments',
      body: {
        sopId: propsValue.sopId,
        targets: [{ kind: propsValue.kind, value: everyone ? null : propsValue.value }],
        dueDays: propsValue.dueDays,
      },
    });
  },
});
