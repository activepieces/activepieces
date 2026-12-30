import { Property, createAction } from '@activepieces/pieces-framework';
import { HttpMethod, getAccessTokenOrThrow } from '@activepieces/pieces-common';
import { callClickUpApi, clickupCommon } from '../../common';
import { clickupAuth } from '../../auth';
import { checklistOutputSchema } from '../../output-schemas';

export const clickupUpdateChecklistItem = createAction({
  auth: clickupAuth,
  name: 'clickup_update_checklist_item',
  classification: 'WRITE',
  description: 'Edit, resolve, or nest a ClickUp checklist item',
  audience: 'ai',
  aiMetadata: {
    description:
      'Update a single ClickUp checklist item: rename it, mark it resolved/unresolved, reassign or unassign it, nest it under another item as a parent, or move it back to the top level. Requires the checklist ID and the checklist item ID. This sets the item to the supplied end state, so repeating the same update is idempotent.',
    idempotent: true,
  },
  displayName: 'Update Checklist Item',
  outputSchema: checklistOutputSchema,
  props: {
    checklist_id: Property.ShortText({
      description: 'The ID of the parent checklist (from Create Checklist)',
      displayName: 'Checklist ID',
      required: true,
    }),
    checklist_item_id: Property.ShortText({
      description: 'The ID of the checklist item to update',
      displayName: 'Checklist Item ID',
      required: true,
    }),
    name: Property.ShortText({
      description: 'The new text of the checklist item',
      displayName: 'Item Name',
      required: false,
    }),
    resolved: clickupCommon.optionalBoolean({
      displayName: 'Resolved',
      description:
        'Whether the checklist item is resolved (checked). Leave empty or pick Leave unchanged to keep the current setting.',
    }),
    assignee: Property.Number({
      description: 'The user ID to assign this checklist item to',
      displayName: 'Assignee',
      required: false,
    }),
    remove_assignee: Property.Checkbox({
      displayName: 'Remove Assignee',
      description: 'Unassign the item. Assignee is then ignored.',
      required: false,
      defaultValue: false,
    }),
    parent: Property.ShortText({
      description:
        'The ID of another checklist item to nest this one under as a child',
      displayName: 'Parent Item ID',
      required: false,
    }),
    move_to_top_level: Property.Checkbox({
      displayName: 'Move to Top Level',
      description:
        'Take the item out of its parent item. Parent Item ID is then ignored.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(configValue) {
    const {
      checklist_id,
      checklist_item_id,
      name,
      assignee,
      remove_assignee,
      parent,
      move_to_top_level,
    } = configValue.propsValue;
    const resolved = clickupCommon.optionalBooleanValue(
      configValue.propsValue.resolved
    );

    const body: Record<string, unknown> = {};
    if (name !== undefined && name !== null && name !== '') {
      body['name'] = name;
    }
    if (resolved !== undefined) {
      body['resolved'] = resolved;
    }
    if (remove_assignee) {
      body['assignee'] = null;
    } else if (assignee !== undefined && assignee !== null) {
      body['assignee'] = assignee;
    }
    if (move_to_top_level) {
      body['parent'] = null;
    } else if (parent !== undefined && parent !== null && parent !== '') {
      body['parent'] = parent;
    }

    const response = await callClickUpApi(
      HttpMethod.PUT,
      `checklist/${checklist_id}/checklist_item/${checklist_item_id}`,
      getAccessTokenOrThrow(configValue.auth),
      body
    );

    return response.body;
  },
});
