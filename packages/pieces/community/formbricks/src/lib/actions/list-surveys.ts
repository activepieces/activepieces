import { createAction, Property } from '@activepieces/pieces-framework';
import { formBricksAuth } from '../common/auth';
import { formbricksApi } from '../common/api';
import { formbricksInputs, SURVEY_STATUS_FILTER_CHOICES } from '../common/inputs';
import { formbricksProps } from '../common/props';
import { formbricksSchemas } from '../common/schemas';

export const listSurveysAction = createAction({
  auth: formBricksAuth,
  name: 'list_surveys',
  classification: 'SEARCH',
  displayName: 'List Surveys',
  description: 'Lists surveys by workspace or status. Scans up to 1,000 surveys.',
  audience: 'human',
  aiMetadata: {
    description: 'List Formbricks surveys in a workspace, optionally filtered by status. Read-only, safe to retry.',
    idempotent: true,
  },
  props: {
    workspaceId: formbricksProps.workspace({
      required: false,
      description: 'Only surveys in this workspace. Empty: every workspace.',
      icon: 'inbox',
    }),
    status: Property.StaticDropdown({
      displayName: 'Status',
      description: 'Only list surveys with this status.',
      required: false,
      icon: 'sliders',
      options: { options: SURVEY_STATUS_FILTER_CHOICES },
    }),
    limit: Property.Number({
      displayName: 'Limit',
      description: 'How many surveys to return, up to 500.',
      required: false,
      defaultValue: 100,
      display: 'stepper',
      min: 1,
      max: 500,
      step: 1,
    }),
  },
  propertyGroups: [
    { key: 'filters', display: 'builder', label: 'Filters', icon: 'filter', props: ['workspaceId', 'status'] },
    { key: 'footer', display: 'footer', props: ['limit'] },
  ],
  outputSchema: formbricksSchemas.listSurveys,
  async run({ auth, propsValue }) {
    return formbricksApi.listSurveys({
      auth,
      workspaceId: formbricksInputs.optionalString(propsValue.workspaceId),
      status: formbricksInputs.optionalString(propsValue.status),
      limit: formbricksInputs.clampInt({ value: propsValue.limit, min: 1, max: 500, fallback: 100 }),
    });
  },
});
