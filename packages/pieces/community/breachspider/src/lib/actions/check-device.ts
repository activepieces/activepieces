import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { breachspiderAuth } from '../auth';
import { breachspiderOutputSchemas } from '../common/output-schemas';
import {
  apiKeyOf,
  breachspiderRequest,
  optionalText,
  requireText,
} from '../common/client';
import { summarizeDevice } from '../common/device-result';

export const checkDeviceAction = createAction({
  auth: breachspiderAuth,
  name: 'check_device',
  displayName: 'Check Device',
  description:
    'Find the CVEs that affect one device or software at its exact version, with the source of each finding and the vendor fix.',
  classification: 'READ',
  audience: 'both',
  aiMetadata: {
    description:
      'Checks one industrial (ICS/OT) or IT device by vendor, product and firmware/software version as an inventory writes them (no CPE needed). Returns assessment (affected, needs_review or no_confirmed_cves; never call needs_review clean), the matched product, and each CVE with applicability, reason, CVSS, EPSS, CISA KEV flag, fix and vendor advisory links. Never send host names, IP or MAC addresses or serial numbers.',
    idempotent: true,
  },
  outputSchema: breachspiderOutputSchemas.device,
  props: {
    vendor: Property.ShortText({
      displayName: 'Vendor',
      required: true,
      description: 'For example `Siemens`, `Moxa`, `Rockwell Automation`.',
    }),
    product: Property.ShortText({
      displayName: 'Product',
      required: true,
      description:
        'Model or product as your inventory writes it, or an order number (for example `SIMATIC S7-1500 CPU 1516-3 PN/DP`).',
    }),
    version: Property.ShortText({
      displayName: 'Version',
      required: true,
      description: 'Firmware or software version, for example `2.9.4`.',
    }),
    asset_id: Property.ShortText({
      displayName: 'Asset ID',
      required: false,
      description:
        'A neutral label for the device (for example `PLC-01`). Do not use host names, IP addresses or serial numbers.',
    }),
    confirmed_only: Property.Checkbox({
      displayName: 'Confirmed Only',
      required: false,
      defaultValue: false,
      description: 'Return only the CVEs confirmed for this exact version.',
    }),
    known_exploited_only: Property.Checkbox({
      displayName: 'Known Exploited Only',
      required: false,
      defaultValue: false,
      description:
        'Return only CVEs in the CISA Known Exploited Vulnerabilities catalog.',
    }),
  },
  async run({ auth, propsValue }) {
    const data = await breachspiderRequest<{ results: unknown[] }>({
      apiKey: apiKeyOf(auth),
      method: HttpMethod.POST,
      path: '/v1/assets/correlate-cves',
      operation: 'device check',
      body: {
        assets: [
          {
            asset_id: optionalText(propsValue.asset_id) ?? 'DEVICE-1',
            vendor: requireText({ value: propsValue.vendor, label: 'Vendor' }),
            product: requireText({
              value: propsValue.product,
              label: 'Product',
            }),
            version: requireText({
              value: propsValue.version,
              label: 'Version',
            }),
          },
        ],
        options: {
          confirmed_only: propsValue.confirmed_only === true,
          known_exploited_only: propsValue.known_exploited_only === true,
          include_capec: false,
        },
      },
    });
    return summarizeDevice(data.results[0]);
  },
});
