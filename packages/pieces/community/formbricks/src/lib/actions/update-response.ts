import { createAction, MarkdownVariant, Property } from '@activepieces/pieces-framework';
import { formBricksAuth } from '../common/auth';
import { formbricksApi } from '../common/api';
import { formbricksInputs } from '../common/inputs';
import { formbricksSchemas } from '../common/schemas';

export const updateResponseAction = createAction({
  auth: formBricksAuth,
  name: 'update_response',
  classification: 'WRITE',
  displayName: 'Update Response',
  description: 'Changes answers on a response or marks it finished.',
  audience: 'both',
  aiMetadata: {
    description:
      'Update a Formbricks response by response ID: set answers (object keyed by question ID) and/or the finished flag. Only the fields you pass change. Repeating the same update is safe.',
    idempotent: true,
  },
  props: {
    changes_info: Property.MarkDown({ value: 'Fields left empty keep their current value.', variant: MarkdownVariant.INFO }),
    responseId: Property.ShortText({ displayName: 'Response ID', description: 'From a Formbricks trigger or List Responses.', required: true }),
    data: Property.Json({
      displayName: 'Answers',
      description: 'Answers keyed by question ID. Run Get Survey to see the IDs.',
      required: false,
    }),
    finished: Property.StaticDropdown({
      displayName: 'Finished',
      description: 'Yes marks it complete, No reopens it.',
      required: false,
      options: { options: [{ label: 'Yes', value: 'true' }, { label: 'No', value: 'false' }] },
    }),
  },
  propertyGroups: [
    { key: 'response', display: 'section', label: 'Response to update', icon: 'inbox', props: ['responseId'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'sliders', props: ['changes_info', 'data', 'finished'] },
  ],
  outputSchema: formbricksSchemas.response,
  async run({ auth, propsValue }) {
    const finished = formbricksInputs.optionalString(propsValue.finished);
    return formbricksApi.updateResponse({
      auth,
      responseId: formbricksInputs.requiredString({ value: propsValue.responseId, label: 'Response ID' }),
      data: formbricksInputs.answers({ value: propsValue.data, required: false }),
      finished: finished === undefined ? undefined : finished === 'true',
    });
  },
});
