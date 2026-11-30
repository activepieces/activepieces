import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { breachspiderAuth } from '../auth';
import { breachspiderOutputSchemas } from '../common/output-schemas';
import {
  apiKeyOf,
  breachspiderRequest,
  isRecord,
  optionalText,
} from '../common/client';
import { MAX_DEVICES } from './check-devices';

export const checkChangesAction = createAction({
  auth: breachspiderAuth,
  name: 'check_changes',
  displayName: 'Check for Changes',
  description:
    'Re-check devices you checked before, using the result hash of the earlier check. Says which devices have new or changed findings; much cheaper than a full check.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Re-checks devices by the result_hash (and optional status_hash) of an earlier Check Device / Check Devices result. Returns changed (bool) per device, the asset ids that changed, and status changes (known-exploited, lifecycle, firmware) when status_hash was sent. Run a full check for changed devices.',
    idempotent: true,
  },
  outputSchema: breachspiderOutputSchemas.changes,
  props: {
    devices: Property.Array({
      displayName: 'Devices',
      required: true,
      description: `Up to ${MAX_DEVICES} devices, each with the result hash from its earlier check.`,
      properties: {
        asset_id: Property.ShortText({
          displayName: 'Asset ID',
          required: true,
        }),
        vendor: Property.ShortText({ displayName: 'Vendor', required: true }),
        product: Property.ShortText({ displayName: 'Product', required: true }),
        version: Property.ShortText({ displayName: 'Version', required: true }),
        result_hash: Property.ShortText({
          displayName: 'Result Hash',
          required: true,
        }),
        status_hash: Property.ShortText({
          displayName: 'Status Hash',
          required: false,
        }),
      },
    }),
  },
  async run({ auth, propsValue }) {
    const rows = (
      Array.isArray(propsValue.devices) ? propsValue.devices : []
    ).filter(isRecord);
    if (rows.length === 0 || rows.length > MAX_DEVICES) {
      throw new Error(
        `Send between 1 and ${MAX_DEVICES} devices (got ${rows.length}).`
      );
    }
    const assets = rows.map((row, i) => {
      const asset: Record<string, string> = {};
      for (const key of [
        'asset_id',
        'vendor',
        'product',
        'version',
        'result_hash',
      ] as const) {
        const value = optionalText(row[key]);
        if (!value) {
          throw new Error(`Device ${i + 1} needs ${key.replace('_', ' ')}.`);
        }
        asset[key] = value;
      }
      const statusHash = optionalText(row['status_hash']);
      if (statusHash) {
        asset['status_hash'] = statusHash;
      }
      return asset;
    });
    return breachspiderRequest<Record<string, unknown>>({
      apiKey: apiKeyOf(auth),
      method: HttpMethod.POST,
      path: '/v1/assets/correlate-cves/check',
      operation: 'change check',
      body: { assets },
    });
  },
});
