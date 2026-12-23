import { HttpMethod } from '@activepieces/pieces-common';
import { createAction } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const getTrainingRecordAction = createAction({
  auth: quickSopAuth,
  name: 'get_training_record',
  displayName: "Get Person's Training Record",
  description: 'Gets the SOPs a person has to read and sign, their skills and their licences.',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      "Read one person's full training record: read-and-sign status per SOP, skills matrix levels and licences.",
    idempotent: true,
  },
  props: { personId: quickSopProps.personDropdown({ required: true, displayName: 'Person' }) },
  async run({ auth, propsValue }) {
    return quickSopClient.request({
      auth,
      method: HttpMethod.GET,
      path: `/v1/people/${encodeURIComponent(propsValue.personId ?? '')}`,
    });
  },
});
