import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { youtrackAuth } from '../auth';
import { issueDropdown, ISSUE_FIELDS, flattenIssue, yesNoDropdown, yesNoFlag, emptyKeepsValueNote, customFieldsHelp } from '../common';
import { youtrackClient } from '../common/client';
import { customFieldsHelper } from '../common/custom-fields';
import { updateIssueActionOutputSchema } from '../output-schemas';

export const updateIssueAction = createAction({
  auth: youtrackAuth,
  name: 'update_issue',
  classification: 'WRITE',
  outputSchema: updateIssueActionOutputSchema,
  displayName: 'Update Issue',
  description: 'Updates an existing issue - summary, description, or custom fields.',
  audience: 'both',
  aiMetadata: {
    description:
      'Update an existing issue identified by its ID, changing summary, description and/or custom fields; only the fields you provide are modified. Pass Custom Fields as a map of field name to value, e.g. {"State":"In Progress","Assignee":"jane.doe"}, with null to clear a field; List Project Custom Fields shows names and allowed values. Set Clear Description to "yes" to blank the description. For free-text workflow commands use Apply Command instead. Idempotent: re-applying the same values leaves the issue in the same state.',
    idempotent: true,
  },
  propertyGroups: [
    { key: 'target', display: 'section', label: 'Issue to update', icon: 'inbox', props: ['issue'] },
    { key: 'changes', display: 'section', label: 'Changes', icon: 'text', props: ['note', 'summary', 'description', 'clearDescription'] },
    { key: 'fields', display: 'section', label: 'More fields', icon: 'sliders', props: ['customFieldsHelp', 'customFieldsJson'] },
  ],
  props: {
    issue: issueDropdown,
    note: emptyKeepsValueNote,
    summary: Property.ShortText({ displayName: 'Summary', required: false }),
    description: Property.LongText({ displayName: 'Description', description: 'Replaces the whole text. Markdown is rendered.', required: false }),
    clearDescription: yesNoDropdown({
      displayName: 'Clear Description',
      description: 'Yes removes the text. Leave Description empty when you use it.',
    }),
    customFieldsHelp,
    customFieldsJson: Property.Json({
      displayName: 'Custom Fields',
      description: 'Enter null to clear a field. A list of fields with $type also works.',
      required: false,
    }),
  },
  async run(context) {
    const auth = context.auth;
    const issue = youtrackClient.segment({ value: context.propsValue.issue, label: 'Issue' });
    const clearDescription = yesNoFlag(context.propsValue.clearDescription) === true;
    const description = context.propsValue.description;
    if (clearDescription && description !== undefined && description !== '') {
      throw new Error('Set either Description or Clear Description, not both.');
    }
    const body: Record<string, unknown> = {};
    if (context.propsValue.summary !== undefined && context.propsValue.summary !== '') body['summary'] = context.propsValue.summary;
    if (description !== undefined && description !== '') body['description'] = description;
    if (clearDescription) body['description'] = '';
    const customFields = await customFieldsHelper.resolveCustomFields({
      value: context.propsValue.customFieldsJson,
      loadFields: () => customFieldsHelper.fieldsFromIssue({ auth, issue: context.propsValue.issue }),
    });
    if (customFields) body['customFields'] = customFields;
    const response = await youtrackClient.request<unknown>({
      auth,
      method: HttpMethod.POST,
      path: `/issues/${issue}`,
      query: { fields: ISSUE_FIELDS },
      body,
      operation: 'update the issue',
    });
    return flattenIssue(youtrackClient.recordOf(response));
  },
});
