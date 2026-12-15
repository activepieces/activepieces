import { HttpMethod } from '@activepieces/pieces-common';
import { Property } from '@activepieces/pieces-framework';
import { billionverifyAuth } from '../auth';
import { billionverifyApi, FileJobList } from './client';

export const MAX_BULK_EMAILS = 50;

export const RESULT_STATUS_OPTIONS = [
  { label: 'Valid', value: 'valid' },
  { label: 'Invalid', value: 'invalid' },
  { label: 'Catch-all', value: 'catchall' },
  { label: 'Role-based', value: 'role' },
  { label: 'Unknown', value: 'unknown' },
  { label: 'Disposable', value: 'disposable' },
  { label: 'Risky', value: 'risky' },
];

export const billionverifyProps = {
  checkSmtp: Property.Checkbox({
    displayName: 'Check SMTP',
    description:
      'Run the SMTP mailbox check. Turn off for a faster check of syntax, domain and MX records only.',
    required: false,
    defaultValue: true,
  }),
  forceRefresh: Property.Checkbox({
    displayName: 'Force Refresh',
    description:
      'Skip cached results and run a fresh check. A credit is always used when this is on.',
    required: false,
    defaultValue: false,
  }),
  includeDomainReputation: Property.Checkbox({
    displayName: 'Include Domain Reputation',
    description:
      'When a cached result is returned, also check whether the mail server IP of the domain is on a blocklist. Adds a little time.',
    required: false,
    defaultValue: false,
  }),
  fileJob: Property.Dropdown({
    auth: billionverifyAuth,
    displayName: 'File Verification Job',
    description:
      'The file verification job. Jobs started with **Verify Email File** appear here, newest first.',
    required: true,
    refreshers: [],
    options: async ({ auth }) => {
      if (!auth) {
        return {
          disabled: true,
          options: [],
          placeholder: 'Connect your BillionVerify account first',
        };
      }
      const list = await billionverifyApi.send<FileJobList>({
        apiKey: auth.secret_text,
        method: HttpMethod.GET,
        path: '/v1/verify/file',
        queryParams: { limit: '100' },
      });
      const jobs = list.items ?? [];
      return {
        disabled: false,
        options: jobs.map((job) => ({
          label: `${job.file_name || job.task_id} (${job.status})`,
          value: job.task_id,
        })),
        placeholder:
          jobs.length === 0 ? 'No file verification jobs yet' : undefined,
      };
    },
  }),
};
