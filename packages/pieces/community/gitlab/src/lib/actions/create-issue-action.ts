import { createAction, Property } from '@activepieces/pieces-framework';
import { gitlabAuth } from '../auth';
import { gitlabCommon } from '../common';
import { gitlabRequest, projectPath } from '../common/client';
import { optionalText, requireText } from '../common/props';
import { issueOutputSchema } from '../output-schemas';

export const createIssueAction = createAction({
  auth: gitlabAuth,
  name: 'create_issue',
  classification: 'WRITE',
  description: 'Creates an issue in a GitLab project.',
  audience: 'human',
  aiMetadata: {
    description:
      'Creates a new issue in a GitLab project chosen from a dropdown, with a title and optional description. Not idempotent: each call creates a separate issue even with identical inputs.',
    idempotent: false,
  },
  displayName: 'Create Issue',
  props: {
    projectId: gitlabCommon.projectId(),
    title: Property.ShortText({
      displayName: 'Title',
      placeholder: 'Login page returns a 500 error',
      required: true,
    }),
    description: Property.LongText({
      displayName: 'Description',
      description: 'Markdown is supported.',
      placeholder: 'Steps to reproduce, expected and actual result',
      required: false,
    }),
  },
  outputSchema: issueOutputSchema,
  async run({ propsValue, auth }) {
    return gitlabRequest({
      auth,
      method: 'POST',
      path: `${projectPath(String(propsValue.projectId))}/issues`,
      body: {
        title: requireText({ value: propsValue.title, label: 'Title' }),
        description: optionalText(propsValue.description),
      },
    });
  },
});
