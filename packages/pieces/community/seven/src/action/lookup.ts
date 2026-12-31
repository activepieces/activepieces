import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { sevenAuth } from '../lib/auth';
import { callSevenApi } from '../common';

export const lookup = createAction({
  auth: sevenAuth,
  name: 'lookup',
  classification: 'READ',
  displayName: 'Lookup Phone Numbers',
  description: 'Checks numbers for caller name, carrier, porting, format or RCS support.',
  audience: 'both',
  aiMetadata: {
    description: 'Looks up information about one or more phone numbers via the seven gateway. The lookup type selects what is returned — CNAM (caller name), HLR (network/status), MNP (number portability), RCS capability, or number format validation. Use to validate or enrich phone numbers before messaging. Read-only and idempotent.',
    idempotent: true,
  },
  props: {
    type: Property.StaticDropdown<string, true>({
      options: {
        options: [
          {label: 'Caller Name (CNAM)', value: 'cnam'},
          {label: 'Network Status (HLR)', value: 'hlr'},
          {label: 'Number Format', value: 'format'},
          {label: 'Number Portability (MNP)', value: 'mnp'},
          {label: 'RCS Capabilities', value: 'rcs'}
        ]
      },
      displayName: 'Lookup Type',
      description: 'What to find out about each number.',
      required: true
    }),
    numbers: Property.Array({
      description: 'Numbers in international format. HLR takes up to 10 at a time.',
      displayName: 'Numbers',
      required: true
    }),
  },
  async run(context) {
    const { numbers, type } = context.propsValue;

    const response= await callSevenApi({
      queryParams: {
        number: numbers.join(','),
      },
      method: HttpMethod.GET
    }, `lookup/${type}`, context.auth.secret_text);

    return response.body;

  }
});
