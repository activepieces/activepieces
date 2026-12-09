import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { automatumAuth } from '../auth';
import { automatumRequest, PATHS } from '../common';
import { customerDropdown } from '../props';

export const submitMetering = createAction({
  auth: automatumAuth,
  name: 'submit_metering',
  displayName: 'Submit Usage (Metering) Event',
  description: 'Reports usage for a customer to the cloud marketplace.',
  classification: 'WRITE',
  props: {
    customerId: customerDropdown,
    dimension: Property.ShortText({
      displayName: 'Dimension',
      description: 'The pricing dimension key from your marketplace listing, for example `api_calls`.',
      required: true,
    }),
    units: Property.Number({ displayName: 'Units', required: true }),
    reportingDate: Property.DateTime({
      displayName: 'Usage Time',
      description: 'When the usage happened. Defaults to now. Must be less than 24 hours ago.',
      required: false,
    }),
    listingId: Property.ShortText({
      displayName: 'Listing ID',
      description: 'Use it when the customer has more than one listing.',
      required: false,
    }),
    licenseArn: Property.ShortText({
      displayName: 'License ARN',
      description: 'Use it when the customer has more than one active agreement.',
      required: false,
    }),
  },
  async run({ auth, propsValue: p }) {
    const reportingDate = p.reportingDate ? new Date(p.reportingDate).toISOString() : new Date().toISOString();
    return automatumRequest(auth.props, HttpMethod.POST, PATHS.metering, {
      ...(p.listingId ? { listingId: p.listingId } : {}),
      details: {
        customer: { id: p.customerId },
        reportingDate,
        usages: [{ apiKey: p.dimension, units: Math.trunc(p.units) }],
        ...(p.licenseArn ? { licenseArn: p.licenseArn } : {}),
      },
    });
  },
});
