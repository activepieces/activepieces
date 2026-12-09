import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { automatumAuth } from '../auth';
import { automatumRequest, PATHS } from '../common';
import { customerDropdown } from '../props';

export const submitMetering = createAction({
  auth: automatumAuth,
  name: 'submit_metering',
  classification: 'WRITE',
  displayName: 'Submit Usage (Metering) Event',
  description: 'Reports usage for a customer to the cloud marketplace.',
  audience: 'both',
  aiMetadata: {
    description:
      'Report billable usage units for one customer and pricing dimension to AWS or Azure Marketplace through Automatum. Without an Idempotency Key each call adds the units again, so pass a stable key (for example your own usage event ID) to make retries safe.',
    idempotent: false,
  },
  props: {
    customerId: customerDropdown,
    marketplace: Property.StaticDropdown({
      displayName: 'Marketplace',
      description: 'Where the customer bought the product.',
      required: true,
      defaultValue: 'aws',
      options: {
        options: [
          { label: 'AWS Marketplace', value: 'aws' },
          { label: 'Azure Marketplace', value: 'azure' },
        ],
      },
    }),
    dimension: Property.ShortText({
      displayName: 'Dimension',
      description: 'The pricing dimension key from your marketplace listing, for example `api_calls`.',
      required: true,
    }),
    units: Property.Number({
      displayName: 'Units',
      description: 'AWS needs a whole number. Azure accepts decimals.',
      required: true,
    }),
    incrementId: Property.ShortText({
      displayName: 'Idempotency Key',
      description:
        'Optional. A unique ID for this usage, for example your own event ID. If the same key is sent again, Automatum does not count the units twice.',
      required: false,
    }),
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
      description: 'AWS only. Use it when the customer has more than one active agreement.',
      required: false,
    }),
  },
  async run({ auth, propsValue: p }) {
    if (p.units < 0) throw new Error('Units must be 0 or more.');
    if (p.marketplace === 'aws' && !Number.isInteger(p.units)) {
      throw new Error('AWS Marketplace needs a whole number of units.');
    }
    const reportingDate = p.reportingDate ? new Date(p.reportingDate).toISOString() : new Date().toISOString();
    return automatumRequest(auth.props, HttpMethod.POST, PATHS.metering, {
      vendor: p.marketplace,
      ...(p.listingId ? { listingId: p.listingId } : {}),
      ...(p.incrementId ? { incrementId: p.incrementId } : {}),
      details: {
        customer: { id: p.customerId },
        reportingDate,
        usages: [{ apiKey: p.dimension, units: p.units }],
        ...(p.licenseArn ? { licenseArn: p.licenseArn } : {}),
      },
    });
  },
});
