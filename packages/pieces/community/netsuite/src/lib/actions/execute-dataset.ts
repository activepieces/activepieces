import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { netsuiteAuth } from '../auth';
import { NetSuiteClient, netsuiteErrors } from '../common/client';

export const executeDataset = createAction({
  name: 'executeDataset',
  classification: 'SEARCH',
  auth: netsuiteAuth,
  displayName: 'Execute Dataset',
  description: 'Runs a saved dataset and returns every result row.',
  audience: 'both',
  aiMetadata: {
    description:
      'Runs a saved NetSuite dataset (workbook query) by its dataset ID and returns all result rows, auto-paginating across them. Use when a predefined dataset already captures the query you need, rather than writing raw SuiteQL. The dataset ID is selected from the datasets available on the connected account. This is a read-only execution and is safe to repeat.',
    idempotent: true,
  },
  props: {
    datasetId: Property.Dropdown({
      auth: netsuiteAuth,
      displayName: 'Dataset',
      description: 'Datasets saved in NetSuite Analytics.',
      required: true,
      refreshers: [],
      options: async ({ auth }) => {
        if (!auth) {
          return {
            disabled: true,
            placeholder: 'Please connect your account first',
            options: [],
          };
        }

        const client = new NetSuiteClient(auth.props);

        try {
          const items = await client.makePaginatedRequest<{
            id: string;
            name: string;
          }>({
            method: HttpMethod.GET,
            url: `${client.baseUrl}/services/rest/query/v1/dataset`,
          });

          if (items.length === 0) {
            return {
              disabled: false,
              options: [],
              placeholder:
                'No datasets found. Create one in NetSuite Analytics first.',
            };
          }

          return {
            disabled: false,
            options: items.map((item) => ({
              label: item.name,
              value: item.id,
            })),
          };
        } catch (error) {
          return {
            disabled: true,
            options: [],
            placeholder: netsuiteErrors.datasetsMessage({ error }),
          };
        }
      },
    }),
  },
  async run(context) {
    const client = new NetSuiteClient(context.auth.props);
    const { datasetId } = context.propsValue;

    return client.makePaginatedRequest({
      method: HttpMethod.GET,
      url: `${client.baseUrl}/services/rest/query/v1/dataset/${datasetId}/result`,
    });
  },
});
