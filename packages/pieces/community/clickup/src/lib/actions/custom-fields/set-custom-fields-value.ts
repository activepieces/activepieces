import { Property, createAction } from "@activepieces/pieces-framework";
import { HttpMethod, getAccessTokenOrThrow } from "@activepieces/pieces-common";
import { callClickUpApi, clickupCommon } from '../../common';
import { clickupCustomFields } from '../../common/custom-fields';
import { clickUpRateLimit } from '../../common/rate-limit';
import { clickupRunLookups } from '../../common/run-lookups';
import { clickupAuth } from '../../auth';

export const setClickupCustomFieldValue = createAction({
  auth: clickupAuth,
  name: 'set_custom_fields_value',
  classification: 'WRITE',
  displayName: 'Set Custom Field Value',
  description: 'Set the value of one custom field on a task.',
  audience: 'both',
  aiMetadata: { description: 'Set the value of a specific custom field on a ClickUp task, given the task ID and field ID. The value replaces the current one, except for people and linked tasks: those are added to the ones already there, and {"rem":["ID"]} removes one. Repeating with the same value leaves the task in the same state. Use get-accessible-custom-fields first to find the field ID and its expected value format.', idempotent: true },
  propertyGroups: [
    {
      key: 'target',
      display: 'section',
      label: 'Task',
      icon: 'inbox',
      props: ['workspace_id', 'space_id', 'list_id', 'task_id'],
    },
    {
      key: 'value',
      display: 'section',
      label: 'Field Value',
      icon: 'sliders',
      props: ['field_id', 'value', 'include_time'],
    },
  ],
  props: {
    workspace_id: clickupCommon.workspace_id(true),
    space_id: clickupCommon.space_id(true),
    list_id: {
      ...clickupCommon.list_id(false),
      description: 'Needed to pick the task and the field.',
    },
    task_id: clickupCommon.task_id(true),
    field_id: clickupCommon.field_id(true),
    value: Property.LongText({
      displayName: "Value",
      description: 'Dropdowns, labels and people take names or IDs, separated by commas. Checkboxes take true or false, dates 2026-03-10 or Unix milliseconds. People and linked tasks are added to those already there; to remove one, enter {"rem":["ID"]}.',
      placeholder: "e.g. 42",
      required: true
    }),
    include_time: Property.Checkbox({
      displayName: 'Include Time',
      description: 'For date fields: show the time of day, not just the date. Turn on whenever a time is meant. A time without a zone, such as 2026-03-10 15:00, is read in your ClickUp time zone.',
      required: false,
      defaultValue: false,
    }),
  },
  async run(configValue) {
    const { workspace_id, list_id, field_id, task_id, value, include_time } =
      configValue.propsValue;
    const accessToken = getAccessTokenOrThrow(configValue.auth);
    const body = await toFieldBody({
      accessToken,
      workspaceId: workspace_id,
      listId: list_id,
      taskId: task_id,
      fieldId: field_id,
      value,
      includeTime: include_time === true && !clickupCustomFields.isBlankText(value),
    });

    const response = await clickUpRateLimit.retry({
      request: () =>
        callClickUpApi<Record<string, unknown>>(
          HttpMethod.POST,
          `task/${task_id}/field/${field_id}`,
          accessToken,
          body
        ),
    });

    return response.body;
  },
});

async function toFieldBody({
  accessToken,
  workspaceId,
  listId,
  taskId,
  fieldId,
  value,
  includeTime,
}: {
  accessToken: string;
  workspaceId: unknown;
  listId: unknown;
  taskId: unknown;
  fieldId: unknown;
  value: string;
  includeTime: boolean;
}): Promise<Record<string, unknown>> {
  const lookups = clickupRunLookups.create({ accessToken });
  const field = await clickupCustomFields.findField({
    lookups,
    listId,
    taskId,
    fieldId,
  });
  const isDate = field === undefined || field.type === 'date';
  return {
    value: await clickupCustomFields.toClickUpValue({
      lookups,
      workspaceId,
      field,
      value,
      includeTime,
    }),
    ...(includeTime && isDate ? { value_options: { time: true } } : {}),
  };
}
