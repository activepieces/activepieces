import { createAction } from '@activepieces/pieces-framework';
import { cmsAuth } from '../auth';
import { totalcmsOperations } from '../common/operations';
import { totalcmsProps } from '../common/props';
import { totalcmsOutputSchemas } from '../output-schemas';

export const findObjectsAction = createAction({
  name: 'find_objects',
  classification: 'SEARCH',
  auth: cmsAuth,
  displayName: 'Find Objects',
  description: 'Searches, filters and sorts the objects of a collection.',
  audience: 'human',
  aiMetadata: {
    description:
      'Searches a Total CMS collection by full-text search, include/exclude filters (e.g. draft:false, price:lte:100) and sort (e.g. -created), returning up to 100 objects per call with total, has_more and next_offset for paging. Returns index fields only; use Get Object for long fields such as blog content. Read-only.',
    idempotent: true,
  },
  props: {
    collection: totalcmsProps.collection(),
    ...totalcmsOperations.findProps({ pagingWidth: 'half' }),
  },
  propertyGroups: [
    { key: 'source', display: 'section', label: 'Collection to Search', icon: 'inbox', props: ['collection'] },
    { key: 'narrow', display: 'section', label: 'Narrow Results', icon: 'filter', props: ['search', 'include', 'exclude'] },
    { key: 'order', display: 'section', label: 'Order and Paging', icon: 'sliders', props: ['sort', 'limit', 'offset'] },
  ],
  outputSchema: totalcmsOutputSchemas.find,
  async run(context) {
    return totalcmsOperations.findObjects({ auth: context.auth, input: context.propsValue });
  },
});
