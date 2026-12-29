import { createAction } from '@activepieces/pieces-framework';
import { fleetAuth } from '../auth';
import { FleetCredentials, fleetClient } from '../common/client';
import { fleetProps } from '../common/props';
import { fleetHosts, FleetHost } from './list-hosts';

export const getHostAction = createAction({
  auth: fleetAuth,
  name: 'get_host',
  classification: 'READ',
  displayName: 'Get Host',
  description: 'Gets the details of one host by its ID, serial number, UUID or hostname.',
  audience: 'both',
  aiMetadata: {
    description:
      'Get one Fleet host with its core details, MDM status, labels and policy results. Accepts a serial number, UUID or hostname, or id:<n> for a Fleet host ID: the lists return a numeric id, so pass it as id:42. A plain number is looked up as a hostname or serial. Use List or Search Hosts first when you only have a partial name. Read-only and safe to retry.',
    idempotent: true,
  },
  props: {
    host: fleetProps.host(),
    exclude_software: fleetProps.yesNo({
      displayName: 'Exclude Software',
      description: 'Skip the installed software list, which can be very large.',
      defaultValue: 'yes',
      advanced: true,
    }),
  },
  outputSchema: {
    fields: [
      ...fleetHosts.hostFields(),
      { key: 'mdm_enrollment_status', label: 'MDM Enrollment Status' },
      { key: 'mdm_name', label: 'MDM Name' },
      { key: 'disk_encryption_enabled', label: 'Disk Encryption Enabled', format: 'boolean' },
      {
        key: 'labels',
        label: 'Labels',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Label ID', format: 'number' },
          { key: 'name', label: 'Name' },
        ],
      },
      {
        key: 'policies',
        label: 'Policies',
        labelKey: 'name',
        listItems: [
          { key: 'id', label: 'Policy ID', format: 'number' },
          { key: 'name', label: 'Name' },
          { key: 'response', label: 'Result' },
          { key: 'critical', label: 'Critical', format: 'boolean' },
        ],
      },
      { key: 'software', label: 'Software', description: 'Only present when Exclude Software is No.' },
    ],
  },
  async run(context) {
    return getHost({
      auth: context.auth.props,
      host: context.propsValue.host,
      excludeSoftware: context.propsValue.exclude_software !== 'no',
    });
  },
});

export const fleetHostDetails = { getHost, mapHostDetails };

async function getHost({ auth, host, excludeSoftware }: { auth: FleetCredentials; host: unknown; excludeSoftware: boolean }): Promise<HostDetails> {
  const raw = await fleetClient.fetchHost({ auth, host, queryParams: { exclude_software: excludeSoftware ? 'true' : 'false' } });
  return mapHostDetails({ raw, excludeSoftware });
}

function mapHostDetails({ raw, excludeSoftware }: { raw: Record<string, unknown>; excludeSoftware: boolean }): HostDetails {
  const mdm = fleetClient.isRecord(raw['mdm']) ? raw['mdm'] : {};
  const labels = Array.isArray(raw['labels']) ? raw['labels'].filter(fleetClient.isRecord) : [];
  const policies = Array.isArray(raw['policies']) ? raw['policies'].filter(fleetClient.isRecord) : [];
  return {
    ...fleetHosts.mapHost(raw),
    mdm_enrollment_status: fleetClient.readString(mdm['enrollment_status']),
    mdm_name: fleetClient.readString(mdm['name']),
    disk_encryption_enabled: fleetClient.readBoolean(raw['disk_encryption_enabled']),
    labels: labels.map((label) => ({ id: fleetClient.readNumber(label['id']), name: fleetClient.readString(label['name']) })),
    policies: policies.map((policy) => ({
      id: fleetClient.readNumber(policy['id']),
      name: fleetClient.readString(policy['name']),
      response: fleetClient.readString(policy['response']),
      critical: fleetClient.readBoolean(policy['critical']) ?? false,
    })),
    ...(excludeSoftware ? {} : { software: Array.isArray(raw['software']) ? raw['software'] : [] }),
  };
}

export type HostDetails = FleetHost & {
  mdm_enrollment_status: string | null;
  mdm_name: string | null;
  disk_encryption_enabled: boolean | null;
  labels: { id: number | null; name: string | null }[];
  policies: { id: number | null; name: string | null; response: string | null; critical: boolean }[];
  software?: unknown[];
};
