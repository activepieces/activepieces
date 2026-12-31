import { createAction, Property } from '@activepieces/pieces-framework';
import { formBricksAuth } from '../common/auth';
import { formbricksApi } from '../common/api';
import { formbricksInputs } from '../common/inputs';
import { formbricksProps } from '../common/props';
import { formbricksSchemas } from '../common/schemas';

export const listResponsesAction = createAction({
  auth: formBricksAuth,
  name: 'list_responses',
  classification: 'SEARCH',
  displayName: 'List Responses',
  description: 'Lists survey responses, newest first, with optional filters.',
  audience: 'human',
  aiMetadata: {
    description: 'List Formbricks responses for a survey picked from a dropdown, with date filters. Read-only, safe to retry.',
    idempotent: true,
  },
  props: {
    workspaceId: formbricksProps.workspace({ required: false, description: 'Narrows the Survey list to one workspace.' }),
    surveyId: formbricksProps.survey({ required: false, description: 'Only responses to this survey. Empty: all surveys.' }),
    startDate: Property.DateTime({ displayName: 'From', description: 'Created on or after this date.', required: false, width: 'half' }),
    endDate: Property.DateTime({ displayName: 'To', description: 'Created up to this time. A date alone means 00:00 UTC, so that day is left out.', required: false, width: 'half' }),
    limit: Property.Number({ displayName: 'Limit', description: 'Responses per page, up to 250. Empty: 50.', required: false, defaultValue: 50, width: 'half' }),
    skip: Property.Number({ displayName: 'Skip', description: 'Responses to skip. Add the limit to get the next page.', required: false, defaultValue: 0, width: 'half' }),
  },
  propertyGroups: [
    { key: 'survey', display: 'section', label: 'Which responses', icon: 'filter', props: ['workspaceId', 'surveyId'] },
    { key: 'dates', display: 'section', label: 'Created between', icon: 'calendar', props: ['startDate', 'endDate'] },
    { key: 'paging', display: 'section', label: 'Paging', icon: 'sliders', props: ['limit', 'skip'] },
  ],
  outputSchema: formbricksSchemas.listResponses,
  async run({ auth, propsValue }) {
    return formbricksApi.listResponses({
      auth,
      surveyId: formbricksInputs.optionalString(propsValue.surveyId),
      startDate: formbricksInputs.optionalDate({ value: propsValue.startDate, label: 'From' }),
      endDate: formbricksInputs.optionalDate({ value: propsValue.endDate, label: 'To' }),
      limit: formbricksInputs.clampInt({ value: propsValue.limit, min: 1, max: 250, fallback: 50 }),
      skip: formbricksInputs.clampInt({ value: propsValue.skip, min: 0, max: Number.MAX_SAFE_INTEGER, fallback: 0 }),
    });
  },
});
