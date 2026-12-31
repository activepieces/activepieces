import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { youtrackAuth } from '../auth';
import { projectDropdown, ISSUE_FIELDS, flattenIssue, resolveProject, customFieldsHelp } from '../common';
import { youtrackClient } from '../common/client';
import { customFieldsHelper } from '../common/custom-fields';
import { createIssueActionOutputSchema } from '../output-schemas';

export const createIssueAction = createAction({
  auth: youtrackAuth,
  name: 'create_issue',
  classification: 'WRITE',
  outputSchema: createIssueActionOutputSchema,
  displayName: 'Create Issue',
  description: 'Creates a new issue in a YouTrack project.',
  audience: 'both',
  aiMetadata: {
    description:
      'Create a new issue in a YouTrack project, given the project (ID like "0-5" or short name like "APT") and a summary; optionally a Markdown description and custom fields. Pass Custom Fields as a simple map of field name to value, e.g. {"Priority":"Critical","Assignee":"jane.doe","Estimation":"2h","Due Date":"2026-12-01"}; call List Project Custom Fields first to learn the field names and allowed values, and Find Users for logins. Without project admin rights the field types are read from one existing issue; if a field is missing, pass it as an entry with $type. Not idempotent: each call creates a distinct issue.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'target', display: 'section', label: 'Create in', icon: 'inbox', props: ['project'] },
    { key: 'issue', display: 'section', label: 'Issue', icon: 'text', props: ['summary', 'description'] },
    { key: 'fields', display: 'section', label: 'More fields', icon: 'sliders', props: ['customFieldsHelp', 'customFieldsJson'] },
  ],
  props: {
    project: projectDropdown,
    summary: Property.ShortText({
      displayName: 'Summary',
      description: 'One line that says what the issue is about.',
      placeholder: 'Login page crashes',
      required: true,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'Markdown is rendered.',
      required: false,
    }),
    customFieldsHelp,
    customFieldsJson: Property.Json({
      displayName: 'Custom Fields',
      description: 'Use the field names from your project.',
      required: false,
    }),
  },
  async run(context) {
    const auth = context.auth;
    const projectValue = youtrackClient.optionalText(context.propsValue.project) ?? '';
    const projectId = youtrackClient.isDatabaseId(projectValue)
      ? projectValue
      : (await resolveProject({ auth, value: projectValue })).id;
    const body: Record<string, unknown> = {
      project: { id: projectId },
      summary: context.propsValue.summary,
    };
    if (context.propsValue.description) body['description'] = context.propsValue.description;
    const customFields = await customFieldsHelper.resolveCustomFields({
      value: context.propsValue.customFieldsJson,
      loadFields: async () => (await customFieldsHelper.fieldsForProject({ auth, projectId, withValues: false })).fields,
    });
    if (customFields) body['customFields'] = customFields;
    const response = await youtrackClient.request<unknown>({
      auth,
      method: HttpMethod.POST,
      path: '/issues',
      query: { fields: ISSUE_FIELDS },
      body,
      operation: 'create the issue',
    });
    return flattenIssue(youtrackClient.recordOf(response));
  },
});
