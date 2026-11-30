import {
  OutputSchema,
  OutputSchemaField,
} from '@activepieces/pieces-framework';

const findingFields: OutputSchemaField[] = [
  { key: 'cve_id', label: 'CVE ID' },
  {
    key: 'applicability',
    label: 'Applicability',
    description:
      'CONFIRMED_AFFECTED, POSSIBLY_AFFECTED, NEEDS_REVIEW, PRODUCT_WIDE or LIKELY_NOT_AFFECTED',
  },
  { key: 'reason', label: 'Reason' },
  { key: 'severity', label: 'Severity' },
  { key: 'cvss_score', label: 'CVSS Score', format: 'number' },
  { key: 'epss_score', label: 'EPSS Score', format: 'number' },
  {
    key: 'known_exploited',
    label: 'Known Exploited (CISA KEV)',
    format: 'boolean',
  },
  { key: 'fix_action', label: 'Fix' },
  { key: 'fix_source', label: 'Fix Source' },
  { key: 'fix_document', label: 'Fix Document' },
  { key: 'breachspider_url', label: 'BreachSpider Page', format: 'url' },
];

const deviceFields: OutputSchemaField[] = [
  { key: 'asset_id', label: 'Asset ID' },
  {
    key: 'assessment',
    label: 'Assessment',
    description: 'affected, needs_review or no_confirmed_cves',
  },
  { key: 'assessment_note', label: 'Assessment Note' },
  { key: 'resolution_status', label: 'Resolution Status' },
  { key: 'matched_vendor', label: 'Matched Vendor' },
  { key: 'matched_product', label: 'Matched Product' },
  { key: 'confidence', label: 'Match Confidence' },
  { key: 'confirmed_cves', label: 'Confirmed CVEs', format: 'number' },
  {
    key: 'known_exploited_cves',
    label: 'Known Exploited CVEs',
    format: 'number',
  },
  { key: 'total_cves', label: 'Total CVEs Listed', format: 'number' },
  { key: 'cves', label: 'CVEs', listItems: findingFields, labelKey: 'cve_id' },
  {
    key: 'result_hash',
    label: 'Result Hash',
    description: 'Keep it to re-check the device with Check for Changes.',
  },
  { key: 'status_hash', label: 'Status Hash' },
];

export const breachspiderOutputSchemas: Record<
  'device' | 'devices' | 'changes' | 'cve',
  OutputSchema
> = {
  device: { fields: deviceFields },
  devices: {
    fields: [
      { key: 'devices_checked', label: 'Devices Checked', format: 'number' },
      { key: 'affected', label: 'Affected', format: 'number' },
      { key: 'needs_review', label: 'Needs Review', format: 'number' },
      {
        key: 'no_confirmed_cves',
        label: 'No Confirmed CVEs',
        format: 'number',
      },
      {
        key: 'results',
        label: 'Results',
        listItems: deviceFields,
        labelKey: 'asset_id',
      },
    ],
  },
  changes: {
    fields: [
      { key: 'changed', label: 'Changed Asset IDs' },
      { key: 'status_changed', label: 'Status Changed Asset IDs' },
      {
        key: 'results',
        label: 'Results',
        labelKey: 'asset_id',
        listItems: [
          { key: 'asset_id', label: 'Asset ID' },
          { key: 'changed', label: 'Changed', format: 'boolean' },
          { key: 'current_hash', label: 'Current Result Hash' },
          { key: 'reason', label: 'Reason' },
          { key: 'status_changed', label: 'Status Changed', format: 'boolean' },
        ],
      },
    ],
  },
  cve: {
    fields: [
      { key: 'cve_id', label: 'CVE ID' },
      { key: 'title', label: 'Title' },
      { key: 'description', label: 'Description' },
      { key: 'scoring', label: 'Scoring' },
      { key: 'exploitation', label: 'Exploitation' },
      { key: 'affected', label: 'Affected Vendors and Products' },
      { key: 'patch', label: 'Patch' },
      { key: 'references', label: 'References' },
    ],
  },
};
