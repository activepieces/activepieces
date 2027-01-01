import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { foreplayCoAuth } from '../auth';
import { foreplayClient } from '../common/client';
import { foreplayMappers } from '../common/mappers';
import { foreplayOutputSchemas } from '../common/output-schemas';
import { foreplayProps } from '../common/props';

const findBoards = createAction({
  auth: foreplayCoAuth,
  name: 'findBoards',
  classification: 'SEARCH',
  displayName: 'Find Boards',
  description: 'List the boards in your Foreplay account. Costs 1 credit per call.',
  audience: 'human',
  aiMetadata: {
    description: 'List the boards of the Foreplay account; with no limit it returns every board. Returns raw board objects (id, name, description). Costs 1 credit per call.',
    idempotent: true,
  },
  outputSchema: foreplayOutputSchemas.rawBoards,
  props: {
    credit_info: Property.MarkDown({ value: 'Foreplay charges 1 credit per call.', variant: MarkdownVariant.INFO }),
    limit: Property.Number({ displayName: 'Limit', description: 'Boards to return. Empty: all boards.', required: false, width: 'half' }),
    offset: Property.Number({ displayName: 'Offset', description: 'Boards to skip. Needs a Limit.', required: false, width: 'half' }),
  },
  propertyGroups: [
    { key: 'results', display: 'section', label: 'Results', icon: 'sliders', props: ['credit_info', 'limit', 'offset'] },
  ],
  async run({ auth, propsValue }) {
    const limit = foreplayProps.parseInteger({ value: propsValue.limit, label: 'Limit', min: 1, max: 10_000 });
    const offset = foreplayProps.parseInteger({ value: propsValue.offset, label: 'Offset', min: 0, max: Number.MAX_SAFE_INTEGER });
    const response = await foreplayClient.request({
      auth,
      path: '/api/boards',
      query: limit === undefined ? {} : { limit, offset },
    });
    return foreplayMappers.listOf(response.body);
  },
});

export { findBoards };
