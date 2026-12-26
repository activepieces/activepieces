import { createAction, Property } from '@activepieces/pieces-framework';
import { tarventAuth } from '../auth';
import { tarventCommon } from '../common';
import { tarventTransport } from '../common/transport';
import { tarventOutputSchemas } from '../output-schemas';

export const createSuppressionFilter = createAction({
  auth: tarventAuth,
  name: 'tarvent_create_suppression_filter',
  classification: 'WRITE',
  displayName: 'Add Email to Suppression List',
  description: 'Stops all email to an address.',
  audience: 'both',
  aiMetadata: {
    description:
      'Adds one email address to the Tarvent account-level suppression list (with an optional reason up to 255 characters) so no campaign or transactional email is sent to it from any audience. Reversible with Remove From Suppression List. Returns the filter ID. Not idempotent: each call creates another suppression filter record.',
    idempotent: false,
  },
  outputSchema: tarventOutputSchemas.suppressionFilter,
  propertyGroups: [
    { key: 'suppression', display: 'section', label: 'Suppression', icon: 'filter', props: ['email', 'reason'] },
  ],
  props: {
    email: Property.ShortText({
      displayName: 'Email',
      description: 'This address will get no more email.',
      required: true,
    }),
    reason: Property.LongText({
      displayName: 'Reason',
      description: 'Up to 255 characters.',
      required: false,
    }),
  },
  async run(context) {
    const email = tarventCommon.requireText({ value: context.propsValue.email, label: 'Email' });
    const reason = tarventCommon.trimmed(context.propsValue.reason);
    tarventCommon.checkLength({ value: email, label: 'Email', max: 320 });
    tarventCommon.checkLength({ value: reason, label: 'Reason', max: 255 });
    const { localPart, domain } = tarventCommon.splitEmail(email);
    return tarventTransport.field<Record<string, unknown>>({
      auth: context.auth.props,
      query: 'mutation CreateSuppressionFilter($input: CreateSuppressionFilterInput!) { createAccountSuppressionFilter(input: $input) { id localPart domain reason createdUtc } }',
      variables: { input: { localPart, domain, reason: reason ?? '' } },
      name: 'createAccountSuppressionFilter',
    });
  },
});

