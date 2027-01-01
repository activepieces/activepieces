import { HttpMethod } from '@activepieces/pieces-common';
import { createAction, Property } from '@activepieces/pieces-framework';
import { workableAuth } from '../auth';
import { encodeId } from '../common/client';
import { workableOps } from '../common/operations';
import { accountSubdomainMainProp } from '../common/props';
import { workableSchemas } from '../common/schemas';
import { workableValues } from '../common/values';

export const getStages = createAction({
  auth: workableAuth,
  name: 'getStages',
  classification: 'SEARCH',
  displayName: 'Get Stages',
  description: 'Lists the pipeline stages of a job, or of the account when no job is given.',
  audience: 'both',
  aiMetadata: {
    description:
      'List Workable recruitment pipeline stages with slug, name and kind. Give a job shortcode for that job\'s pipeline, or leave it empty for the account-wide stages. Use to find valid stage slugs before moving or creating a candidate. Read-only.',
    idempotent: true,
  },
  outputSchema: workableSchemas.stages,
  propertyGroups: [
    { key: 'filters', display: 'section', label: 'Stages to list', icon: 'filter', props: ['shortcode', 'account_subdomain'] },
  ],
  props: {
    shortcode: Property.ShortText({
      displayName: 'Job Shortcode',
      description: 'Empty: account-wide stages. Find it with List Jobs.',
      placeholder: 'GROOV005',
      required: false,
    }),
    account_subdomain: accountSubdomainMainProp,
  },
  async run(context) {
    const client = workableOps.client({ auth: context.auth, subdomain: context.propsValue.account_subdomain });
    const shortcode = workableValues.optionalText(context.propsValue.shortcode);
    const path = shortcode === undefined ? '/stages' : `/jobs/${encodeId({ value: shortcode, label: 'Job Shortcode' })}/stages`;
    const body = await client.request({ method: HttpMethod.GET, path });
    const stages = workableValues.records(workableValues.rec(body)['stages']);
    return { stages, count: stages.length };
  },
});
