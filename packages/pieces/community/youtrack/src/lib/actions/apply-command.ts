import { createAction, Property } from '@activepieces/pieces-framework';
import { HttpMethod } from '@activepieces/pieces-common';
import { youtrackAuth } from '../auth';
import { issueDropdown, resolveIssue } from '../common';
import { youtrackClient } from '../common/client';
import { applyCommandActionOutputSchema } from '../output-schemas';

export const applyCommandAction = createAction({
  auth: youtrackAuth,
  name: 'apply_command',
  classification: 'WRITE',
  outputSchema: applyCommandActionOutputSchema,
  displayName: 'Apply Command',
  description: 'Applies a YouTrack command to an issue (e.g. change state, assign, set sprint).',
  audience: 'both',
  aiMetadata: {
    description:
      'Apply a free-text YouTrack command to an issue (e.g. "State Fixed", "assignee jane.doe", "Priority Critical") to change its state, assignment, fields, or sprint in one step, optionally with a comment and silent (no-notification) mode. Use for workflow transitions expressed as commands; for structured field values prefer Update Issue. Mutating; idempotency depends on the command — setting a state or field is idempotent, while appending a comment is not.',
    idempotent: false,
  },
  propertyGroups: [
    { key: 'target', display: 'section', label: 'Apply to', icon: 'inbox', props: ['issue'] },
    { key: 'command', display: 'section', label: 'Command', icon: 'code', props: ['command', 'comment'] },
  ],
  props: {
    issue: issueDropdown,
    command: Property.ShortText({
      displayName: 'Command',
      description: 'The same commands you type in YouTrack.',
      placeholder: 'State Fixed',
      required: true,
    }),
    comment: Property.LongText({ displayName: 'Comment', description: 'Added to the issue together with the command.', required: false }),
    silent: Property.Checkbox({
      displayName: 'Apply Silently',
      description: 'Nobody is notified about this change.',
      required: false,
      defaultValue: false,
      advanced: true,
    }),
  },
  async run(context) {
    const issueValue = youtrackClient.optionalText(context.propsValue.issue);
    if (issueValue === undefined) {
      throw new Error('Issue is required.');
    }
    const issueId = youtrackClient.isDatabaseId(issueValue)
      ? issueValue
      : (await resolveIssue({ auth: context.auth, value: issueValue })).id;
    const body: Record<string, unknown> = {
      query: context.propsValue.command,
      issues: [{ id: issueId }],
    };
    if (context.propsValue.comment) body['comment'] = context.propsValue.comment;
    if (context.propsValue.silent) body['silent'] = true;
    await youtrackClient.request<unknown>({
      auth: context.auth,
      method: HttpMethod.POST,
      path: '/commands',
      body,
      operation: 'apply the command',
    });
    return { success: true, command: context.propsValue.command };
  },
});
