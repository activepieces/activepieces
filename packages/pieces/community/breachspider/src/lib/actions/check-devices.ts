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
import { DeviceInput, summarizeDevice } from '../common/device-result';

export const MAX_DEVICES = 25;

export const checkDevicesAction = createAction({
  auth: breachspiderAuth,
  name: 'check_devices',
  displayName: 'Check Devices',
  description: `Check up to ${MAX_DEVICES} devices in one call, for example rows from an asset inventory or CMDB export.`,
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description: `Checks up to ${MAX_DEVICES} devices (vendor, product, version, optional asset_id) in one call. Returns one result per device with the same fields as Check Device, plus totals. Results that need review are not clean.`,
    idempotent: true,
  },
  outputSchema: breachspiderOutputSchemas.devices,
  props: {
    devices: Property.Array({
      displayName: 'Devices',
      required: true,
      description: `Up to ${MAX_DEVICES} devices. Asset ID is optional; never use host names, IP addresses or serial numbers.`,
      properties: {
        vendor: Property.ShortText({ displayName: 'Vendor', required: true }),
        product: Property.ShortText({ displayName: 'Product', required: true }),
        version: Property.ShortText({ displayName: 'Version', required: true }),
        asset_id: Property.ShortText({
          displayName: 'Asset ID',
          required: false,
        }),
      },
    }),
    confirmed_only: Property.Checkbox({
      displayName: 'Confirmed Only',
      required: false,
      defaultValue: false,
      description: 'Return only the CVEs confirmed for each exact version.',
    }),
  },
  async run({ auth, propsValue }) {
    const assets = devicesOf(propsValue.devices);
    const data = await breachspiderRequest<{ results: unknown[] }>({
      apiKey: apiKeyOf(auth),
      method: HttpMethod.POST,
      path: '/v1/assets/correlate-cves',
      operation: 'device check',
      body: {
        assets,
        options: {
          confirmed_only: propsValue.confirmed_only === true,
          include_capec: false,
        },
      },
    });
    const results = data.results.map(summarizeDevice);
    return {
      devices_checked: results.length,
      affected: results.filter((r) => r.assessment === 'affected').length,
      needs_review: results.filter((r) => r.assessment === 'needs_review')
        .length,
      no_confirmed_cves: results.filter(
        (r) => r.assessment === 'no_confirmed_cves'
      ).length,
      results,
    };
  },
});

export function devicesOf(value: unknown): DeviceInput[] {
  const rows = (Array.isArray(value) ? value : []).filter(isRecord);
  if (rows.length === 0) {
    throw new Error('Add at least one device.');
  }
  if (rows.length > MAX_DEVICES) {
    throw new Error(
      `At most ${MAX_DEVICES} devices per call (got ${rows.length}). Split the list.`
    );
  }
  return rows.map((row, i) => {
    const vendor = optionalText(row['vendor']);
    const product = optionalText(row['product']);
    const version = optionalText(row['version']);
    if (!vendor || !product || !version) {
      throw new Error(
        `Device ${i + 1} needs a vendor, a product and a version.`
      );
    }
    return {
      asset_id: optionalText(row['asset_id']) ?? `DEVICE-${i + 1}`,
      vendor,
      product,
      version,
    };
  });
}
