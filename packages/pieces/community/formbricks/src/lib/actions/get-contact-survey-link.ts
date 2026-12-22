import { createAction, Property } from '@activepieces/pieces-framework';
import { formBricksAuth } from '../common/auth';
import { formbricksApi } from '../common/api';
import { formbricksInputs } from '../common/inputs';
import { formbricksProps } from '../common/props';
import { formbricksSchemas } from '../common/schemas';

export const getContactSurveyLinkAction = createAction({
  auth: formBricksAuth,
  name: 'get_contact_survey_link',
  classification: 'READ',
  displayName: 'Get Personal Survey Link',
  description: 'Creates a survey link tied to one contact.',
  audience: 'human',
  aiMetadata: {
    description: 'Generate a personal link to a survey picked from a dropdown for one contact ID. Creates no record; safe to retry.',
    idempotent: true,
  },
  props: {
    workspaceId: formbricksProps.workspace({ required: false, description: 'Narrows the Survey list to one workspace.' }),
    surveyId: formbricksProps.survey({ required: true, description: 'Must be a link survey, not an in-app one.' }),
    contactId: Property.ShortText({ displayName: 'Contact ID', description: 'Use Find Contact to get the ID from an email.', required: true }),
    expirationDays: Property.Number({
      displayName: 'Expires After',
      description: 'Days the link works, 1 to 365. Empty: never expires.',
      required: false,
      display: 'stepper',
      min: 1,
      max: 365,
      step: 1,
    }),
  },
  propertyGroups: [
    { key: 'survey', display: 'section', label: 'Pick a survey', icon: 'inbox', props: ['workspaceId', 'surveyId'] },
    { key: 'link', display: 'section', label: 'Link', icon: 'user', props: ['contactId', 'expirationDays'] },
  ],
  outputSchema: formbricksSchemas.contactSurveyLink,
  async run({ auth, propsValue }) {
    return formbricksApi.getContactSurveyLink({
      auth,
      surveyId: formbricksInputs.requiredString({ value: propsValue.surveyId, label: 'Survey' }),
      contactId: formbricksInputs.requiredString({ value: propsValue.contactId, label: 'Contact ID' }),
      expirationDays: propsValue.expirationDays ?? undefined,
    });
  },
});
