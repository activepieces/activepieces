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

export const newTask = createTrigger({
  auth: togglTrackAuth,
  name: 'new_task',
  classification: 'READ',
  displayName: 'New Task',
  description: 'Fires when a new task is created, optionally in one project.',
  aiMetadata: {
    description: 'Fires when a task is created in the workspace, delivering the task; an optional filter narrows it to one project. Needs a webhook created manually in Toggl. Classic only.',
  },
  propertyGroups: [
    {
      key: 'filters',
      display: 'section',
      label: 'Filters',
      icon: 'filter',
      props: ['workspace_id', 'optional_project_id'],
    },
  ],
  props: {
    workspace_id: togglCommon.workspace_id,
    optional_project_id: togglCommon.projectDropdown({
      required: false,
      description: 'Only fire for tasks in this project. Empty: any project.',
    }),
    setupInstructions: Property.MarkDown({
      value: generateTogglWebhookInstructions({
        eventName: TOGGL_WEBHOOK_EVENTS.TASK_CREATED,
      }),
      variant: MarkdownVariant.INFO,
    }),
  },
  sampleData: {
    id: 789123456,
    name: 'Design homepage mockup',
    project_id: 123456789,
    workspace_id: 987654,
    user_id: 6,
    estimated_seconds: 7200,
    active: true,
    at: '2025-08-29T10:15:30+00:00',
    tracked_seconds: 0,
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

    if (
      projectFilter &&
      String(entity?.project_id ?? '') !== String(projectFilter)
    ) {
      return [];
    }

    return [payload];
  },
});

function isEntity(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const WEBHOOK_TRIGGER_NAME = 'The New Task trigger';
