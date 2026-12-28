import {
  createTrigger,
  MarkdownVariant,
  Property,
  TriggerStrategy,
} from '@activepieces/pieces-framework';
import { HttpMethod, httpClient } from '@activepieces/pieces-common';
import { togglTrackAuth } from '../auth';
import { togglApi } from '../common/client';
import { togglCommon } from '../common';
import {
  generateTogglWebhookInstructions,
  TOGGL_WEBHOOK_EVENTS,
} from '../common/webhook-instructions';

export const newTimeEntry = createTrigger({
  auth: togglTrackAuth,
  name: 'new_time_entry',
  classification: 'READ',
  displayName: 'New Time Entry',
  description:
    'Fires when a time entry is created, optionally for one project or task.',
  aiMetadata: {
    description: 'Fires when a time entry is created in the workspace, delivering the entry; optional filters narrow it to one project or task. Needs a webhook created manually in Toggl. Classic only.',
  },
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['workspace_id', 'optional_project_id', 'task_id'],
    },
  ],
  props: {
    workspace_id: togglCommon.workspace_id,
    optional_project_id: togglCommon.projectDropdown({
      required: false,
      description: 'Only fire for entries in this project. Empty: any project.',
    }),
    task_id: togglCommon.taskDropdown({
      projectField: 'optional_project_id',
      description: 'Only fire for entries on this task. Empty: any task.',
    }),
    setupInstructions: Property.MarkDown({
      value: generateTogglWebhookInstructions({
        eventName: TOGGL_WEBHOOK_EVENTS.TIME_ENTRY_CREATED,
      }),
      variant: MarkdownVariant.INFO,
    }),
  },
  sampleData: {
    id: 1234567890,
    workspace_id: 987654,
    project_id: 123987456,
    task_id: 789123456,
    billable: false,
    start: '2025-08-29T11:00:00Z',
    stop: '2025-08-29T11:30:00Z',
    duration: 1800,
    description: 'Weekly team meeting',
    tags: ['meeting', 'internal'],
    at: '2025-08-29T11:30:00+00:00',
    user_id: 6,
    created_with: 'Toggl Track',
  },
  type: TriggerStrategy.WEBHOOK,

  async onEnable(context) {
    if (togglApi.isTwo(context.auth)) {
      throw togglApi.classicOnlyError(WEBHOOK_TRIGGER_NAME);
    }
  },

  async onDisable() {
    return;
  },

  async run(context) {
    const payload = context.payload.body as any;
    
    if (payload?.payload === 'ping' || payload?.validation_code || payload?.validation_code_url) {
      try {
        await httpClient.sendRequest({
          method: HttpMethod.GET,
          url: payload.validation_code_url,
          headers: {
            'Content-Type': 'application/json',
          },
        });
        
      } catch (error) {
        console.error('Failed to auto-validate webhook:', error);
      }
      
      return [
        {
          message: 'Webhook validation successful',
          timestamp: new Date().toISOString(),
          status: 'validated',
        },
      ];
    }

    const entity = isEntity(payload?.payload) ? payload.payload : payload;
    const projectFilter = context.propsValue.optional_project_id;
    const taskFilter = context.propsValue.task_id;

    if (
      projectFilter &&
      String(entity?.project_id ?? '') !== String(projectFilter)
    ) {
      return [];
    }

    if (taskFilter && String(entity?.task_id ?? '') !== String(taskFilter)) {
      return [];
    }

    return [payload];
  },
});

const WEBHOOK_TRIGGER_NAME = 'The New Time Entry trigger';

function isEntity(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
