import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { quickSopAuth } from '../auth';
import { Page, quickSopClient } from '../common/client';
import { quickSopProps } from '../common/props';

export const findCheckSheetsAction = createAction({
  auth: quickSopAuth,
  name: 'find_check_sheets',
  displayName: 'Find Check Sheets',
  description: 'Lists completed check sheets, newest first.',
  audience: 'both',
  classification: 'SEARCH',
  aiMetadata: {
    description: 'List completed check sheets (checklists), optionally only failed or passed ones, since a date.',
    idempotent: true,
  },
  props: {
    result: Property.StaticDropdown({
      displayName: 'Result',
      required: false,
      options: {
        options: [
          { label: 'Failed', value: 'fail' },
          { label: 'Passed', value: 'pass' },
        ],
      },
    }),
    since: Property.DateTime({ displayName: 'Since', required: false }),
    limit: quickSopProps.limit(),
  },
  async run({ auth, propsValue }) {
    const page = await quickSopClient.request<Page<CheckSheet>>({
      auth,
      method: HttpMethod.GET,
      path: '/v1/check-sheets',
      query: { result: propsValue.result, since: propsValue.since, limit: propsValue.limit },
    });
    return page.data.map((c) => ({ ...c, failedItems: c.failedItems.join('; ') }));
  },
});

type CheckSheet = Record<string, unknown> & { failedItems: string[] };
