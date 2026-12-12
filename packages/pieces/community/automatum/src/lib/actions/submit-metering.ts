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
      'Report billable usage units for one customer and pricing dimension to AWS or Azure Marketplace through Automatum. Azure needs the plan ID. Without an Idempotency Key (plus a fixed Usage Time) each call adds the units again, so pass both to make retries safe.',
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
    planId: Property.ShortText({
      displayName: 'Azure Plan ID',
      description: 'Azure only, and required for Azure: the plan ID of the offer the customer bought.',
      required: false,
    }),
    units: Property.Number({
      displayName: 'Units',
      description: 'AWS needs a whole number. Azure accepts decimals.',
      required: true,
    }),
    incrementId: Property.ShortText({
      displayName: 'Idempotency Key',
      description:
        'Optional. A unique ID for this usage, for example your own event ID. If the same key is sent again, Automatum does not count the units twice. Needs Usage Time.',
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
    const marketplace = p.marketplace ?? 'aws';
    if (typeof p.units !== 'number' || !Number.isFinite(p.units) || p.units < 0) {
      throw new Error('Units must be a number of 0 or more.');
    }
    if (marketplace === 'aws' && !Number.isInteger(p.units)) {
      throw new Error('AWS Marketplace needs a whole number of units.');
    }
    const planId = p.planId?.trim();
    if (marketplace === 'azure' && !planId) {
      throw new Error('Azure Marketplace needs the Azure Plan ID.');
    }
    // The API keys usage by UTC hour, so a retry with the same key must keep the same time.
    if (p.incrementId && !p.reportingDate) {
      throw new Error('Set Usage Time when you use an Idempotency Key, so retries land in the same hour.');
    }
    const usageTime = p.reportingDate ? new Date(p.reportingDate) : new Date();
    if (Number.isNaN(usageTime.getTime())) {
      throw new Error('Usage Time is not a valid date and time.');
    }
    const reportingDate = usageTime.toISOString();
    return automatumRequest(auth, HttpMethod.POST, PATHS.metering, {
      vendor: marketplace,
      ...(p.listingId ? { listingId: p.listingId } : {}),
      ...(p.incrementId ? { incrementId: p.incrementId } : {}),
      details: {
        customer: { id: p.customerId },
        reportingDate,
        usages: [{ apiKey: p.dimension, units: p.units, ...(marketplace === 'azure' ? { planId } : {}) }],
        ...(marketplace === 'aws' && p.licenseArn ? { licenseArn: p.licenseArn } : {}),
      },
    });
  },
});
