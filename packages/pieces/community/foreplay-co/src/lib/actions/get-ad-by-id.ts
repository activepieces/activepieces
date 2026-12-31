import { createAction, Property } from '@activepieces/pieces-framework';
import { foreplayCoAuth } from '../auth';
import { foreplayAdLookup } from '../common/ad-lookup';
import { foreplayMappers } from '../common/mappers';
import { foreplayOutputSchemas } from '../common/output-schemas';
import { foreplayProps } from '../common/props';

const getAdById = createAction({
  auth: foreplayCoAuth,
  name: 'getAdById',
  classification: 'READ',
  displayName: 'Get Ad by ID',
  description: 'Get one ad by its public ad library ID. Costs 1 credit.',
  audience: 'human',
  aiMetadata: {
    description: 'Fetch one Foreplay ad by its public ad library ID (the ad_id field of ads returned by other Foreplay steps, not the internal id) and return the raw ad object. Costs 1 credit.',
    idempotent: true,
  },
  outputSchema: foreplayOutputSchemas.rawAd,
  props: {
    ad_id: Property.ShortText({ displayName: 'Public Ad ID', description: 'The ad_id of an ad from another Foreplay step, not its id.', placeholder: '1234567890123456', required: true }),
  },
  async run({ auth, propsValue }) {
    const id = foreplayProps.foreplayId({ value: propsValue.ad_id, label: 'Public Ad ID' });
    const response = await foreplayAdLookup.fetchAd({ auth, id });
    const data = foreplayMappers.dataOf(response.body);
    return Array.isArray(data) ? data[0] : data;
  },
});

export { getAdById };
