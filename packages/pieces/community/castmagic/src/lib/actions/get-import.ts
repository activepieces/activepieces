import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { castmagicAuth } from '../auth';
import { castmagicApi } from '../common/client';
import { castmagicRows } from '../common/rows';

export const getImportAction = createAction({
  auth: castmagicAuth,
  name: 'get_import',
  displayName: 'Get Import',
  description: 'Check how far an import is, and get its recording once it is done',
  audience: 'both',
  classification: 'READ',
  aiMetadata: {
    description:
      'Reads one import started by Import Media from URL: its status (queued, processing, completed, error or canceled), progress, error text and, once the recording exists, its Recording ID. Safe to repeat.',
    idempotent: true,
  },
  props: {
    importId: Property.ShortText({
      displayName: 'Import ID',
      description: 'Map the Import ID from an Import Media from URL step.',
      required: true,
    }),
  },
  async run({ auth, propsValue }) {
    const body = await castmagicApi.call({
      apiKey: auth.secret_text,
      method: HttpMethod.GET,
      path: `/imports/${encodeURIComponent(propsValue.importId.trim())}`,
    });
    return castmagicRows.importJob(body);
  },
});
